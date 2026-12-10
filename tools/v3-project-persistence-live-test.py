#!/usr/bin/env python3
"""Run production project save/reopen/ZIP checks with caller-supplied IDF artifacts."""
import argparse
import functools
import hashlib
import http.server
import json
import os
from pathlib import Path
import subprocess
import threading
import time
from urllib.parse import unquote, urlsplit


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--build', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--wrapper', type=Path, default=Path.home()/'.codex/skills/playwright/scripts/playwright_cli.sh')
    args = parser.parse_args()
    root, build = args.root.resolve(), args.build.resolve()
    config = json.loads((build/'flasher_args.json').read_text())
    size = config['flash_settings']['flash_size'].upper()
    if not size.endswith('MB'):
        raise ValueError('Supply an explicit MiB flash size in the controlled build.')
    flash_bytes = int(size[:-2])*1024*1024
    if not 1024*1024 <= flash_bytes <= 32*1024*1024:
        raise ValueError('Unsupported controlled flash size.')
    merged = bytearray(b'\xff')*flash_bytes
    files = {'flasher_args.json': build/'flasher_args.json'}
    hashes = {}
    for offset, relative in config['flash_files'].items():
        path = (build/relative).resolve()
        path.relative_to(build)
        data = path.read_bytes()
        start = int(offset, 0)
        if start < 0 or start+len(data) > flash_bytes:
            raise ValueError('The controlled segment exceeds its flash size.')
        merged[start:start+len(data)] = data
        files[relative] = path
        hashes[relative] = {'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)}

    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def do_GET(self):
            path = unquote(urlsplit(self.path).path)
            if path == '/_project_fixture/merged.bin':
                data = merged
            elif path.startswith('/_project_fixture/build/'):
                source = files.get(path.removeprefix('/_project_fixture/build/'))
                if source is None:
                    self.send_error(404)
                    return
                data = source.read_bytes()
            else:
                return super().do_GET()
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(root)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    session = 'v3-project-persistence-'+str(os.getpid())
    env = dict(os.environ, PLAYWRIGHT_CLI_SESSION=session)
    records = []
    code = (root/'tools/fixtures/v3-project-persistence-browser-check.js').read_text()
    started = time.monotonic()
    receipt = {'schemaVersion': 1, 'compiledArtifacts': hashes, 'checks': [], 'browserClosed': False, 'serverStopped': False}
    source_names = [
        'web/platform/app.js', 'web/platform/runtime.js', 'web/wasm/worker.js', 'web/wasm/esp32sim.wasm',
        'web/platform/v3/workbench.js', 'web/platform/v3/workbench-services.js',
        'web/platform/v3/firmware/build-service.js', 'web/platform/v3/project-storage.js',
        'web/platform/v3/project.js', 'web/platform/v3/project-zip.js', 'web/platform/v3/workspace.js',
    ]
    receipt['sourceCommit'] = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    receipt['sources'] = {name: hashlib.sha256((root/name).read_bytes()).hexdigest() for name in source_names}

    def command(*arguments, timeout=240):
        result = subprocess.run([str(args.wrapper), *arguments], cwd=root, env=env, text=True, capture_output=True, timeout=timeout)
        records.append({'command': arguments[0], 'exitCode': result.returncode, 'output': result.stdout})
        print(result.stdout, flush=True)
        if result.returncode or '### Error' in result.stdout:
            raise RuntimeError('Browser command failed: '+arguments[0])
        return result.stdout

    try:
        command('open', f'http://127.0.0.1:{server.server_port}/web/platform/?workbench=3')
        result = command('run-code', code)
        payload = result.split('### Result\n', 1)[1].split('\n### Ran Playwright code', 1)[0]
        receipt.update(json.loads(payload))
        if not receipt.get('ok'):
            raise RuntimeError('The browser did not return successful checks.')
    finally:
        try:
            command('close', timeout=30)
            status = subprocess.run([str(args.wrapper), 'list', '--all'], cwd=root, env=env, text=True, capture_output=True, timeout=30)
            receipt['browserClosed'] = status.returncode == 0 and session not in status.stdout
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)
            receipt['serverStopped'] = True
            receipt['elapsedSeconds'] = round(time.monotonic()-started, 3)
            receipt['driverSha256'] = hashlib.sha256(code.encode()).hexdigest()
            receipt['changedDuringRun'] = [name for name, digest in receipt['sources'].items()
                                          if hashlib.sha256((root/name).read_bytes()).hexdigest() != digest]
            receipt['commands'] = [{'command': row['command'], 'exitCode': row['exitCode']} for row in records]
            if not receipt.get('ok'):
                failed = next((row for row in reversed(records) if row['command'] != 'close'), None)
                receipt['failure'] = receipt.get('error', {}).get('message') or (failed['output'][-5000:] if failed else 'The browser did not start.')
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(receipt, ensure_ascii=False, indent=2)+'\n')


if __name__ == '__main__':
    main()
