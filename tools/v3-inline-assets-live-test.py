#!/usr/bin/env python3
"""Verify small-asset IDB/OPFS persistence in a task-owned headless browser."""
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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--wrapper', type=Path, default=Path.home()/'.codex/skills/playwright/scripts/playwright_cli.sh')
    args = parser.parse_args()
    root = args.root.resolve()

    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_args):
            pass

    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(root)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    session = 'v3-inline-assets-'+str(os.getpid())
    env = dict(os.environ, PLAYWRIGHT_CLI_SESSION=session)
    started = time.monotonic()
    sources = ['web/platform/v3/project-storage.js', 'web/platform/v3/project.js', 'web/platform/v3/project-zip.js', 'tools/fixtures/v3-inline-assets-browser-check.js']
    receipt = {'schemaVersion': 1, 'ok': False, 'browserClosed': False, 'serverStopped': False,
               'sources': {name: hashlib.sha256((root/name).read_bytes()).hexdigest() for name in sources}}

    def command(*arguments, timeout=120):
        result = subprocess.run([str(args.wrapper), *arguments], cwd=root, env=env, text=True, capture_output=True, timeout=timeout)
        if result.returncode or '### Error' in result.stdout:
            raise RuntimeError(result.stdout[-4000:])
        return result.stdout

    code = """async page => {
      const phase = value => page.evaluate(async phase => {
        const {runV3InlineAssetsBrowserCheck} = await import('/tools/fixtures/v3-inline-assets-browser-check.js');
        return runV3InlineAssetsBrowserCheck({phase});
      }, value);
      const written = await phase('write');
      await page.reload();
      const reopened = await phase('reload');
      return {...reopened, written:written.ok};
    }"""
    try:
        command('open', f'http://127.0.0.1:{server.server_port}/tools/fixtures/')
        result = command('run-code', code)
        payload = result.split('### Result\n', 1)[1].split('\n### Ran Playwright code', 1)[0]
        receipt.update(json.loads(payload))
        if not receipt['ok']:
            raise RuntimeError('The browser check did not pass.')
    except Exception as error:
        receipt['failure'] = str(error)
        raise
    finally:
        try:
            command('close', timeout=30)
            status = command('list', '--all', timeout=30)
            receipt['browserClosed'] = session not in status
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)
            receipt['serverStopped'] = True
            receipt['elapsedSeconds'] = round(time.monotonic()-started, 3)
            receipt['changedDuringRun'] = [name for name, digest in receipt['sources'].items()
                                          if hashlib.sha256((root/name).read_bytes()).hexdigest() != digest]
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(receipt, ensure_ascii=False, indent=2)+'\n')
            print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
