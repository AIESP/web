#!/usr/bin/env python3
"""Re-run real geometry QA in an isolated source copy with Git denied.

No renderer or model is replaced. The copy has no .git, and a failing Git shim
records attempted calls. Historical fixtures retain all prior negative bytes.
"""
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from m5_qa_fixtures import BUNDLE, BUNDLE_SHA256, FixtureStore, relative_path

ROOT = Path(__file__).resolve().parents[1]
IDS = ['m5stack-unit-glass-u158', 'm5stack-unit-rollercan-lite-u188']
sha = lambda b: hashlib.sha256(b).hexdigest()
store = FixtureStore()
checked = []
# Include decoded embedded text in privacy review; a base64/gzip scan alone
# cannot detect a private home label hidden in a historical Python recipe.
rules = [r'/(?:Users|home)/(?!alice(?:[/\s"\'`\\<>]|$))[^/\s"\'`\\<>]+',
         r'\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b', r'\b[\w-]+\.local\b',
         r'Discord|Telegram|Signal(?: Beta)?\.app|zoom\.us',
         r'User ID:\s*\d+|HostKeyAlias=|\b(?:HostName|ComputerName|Serial Number|Hardware UUID):']
for row in store.entries.values():
    data = store.blob(row['commit'], row['path'])
    if 'base64' in row:
        try:
            text = data.decode('utf-8')
        except UnicodeDecodeError:
            pass
        else:
            if any(re.search(rule, text, re.I) for rule in rules):
                raise ValueError('Decoded historical text needs privacy review: ' + row['path'])
    checked.append(dict(commit=row['commit'], path=row['path'], bytes=len(data), sha256=sha(data)))
for path in ['../escape', '/absolute', 'x/../y', 'x//y', 'x\\y', './x']:
    try:
        relative_path(path)
    except ValueError:
        pass
    else:
        raise AssertionError('Unsafe path accepted')
for commit, path in [('0' * 40, 'not-retained.json'), ('HEAD', 'not-retained.json')]:
    try:
        store.blob(commit, path)
    except ValueError:
        pass
    else:
        raise AssertionError('Unknown historical fixture accepted')

with tempfile.TemporaryDirectory(prefix='m5-qa-no-git-') as scratch:
    target = Path(scratch) / 'source'
    target.mkdir()
    paths = {'tools/' + p.name for p in (ROOT / 'tools').iterdir() if p.is_file()}
    paths |= {'web/platform/' + p.name for p in (ROOT / 'web/platform').glob('*.js')}
    paths |= {'web/platform/vendor', 'docs/platform/evidence/m5-accessory-batch38'}
    paths |= {'web/platform/assets/' + identity for identity in IDS}
    paths |= {'docs/platform/evidence/' + identity for identity in IDS}
    paths |= {row['retainedPath'] for row in store.entries.values() if 'retainedPath' in row}
    for name in sorted(paths, key=len):
        src, dst = ROOT / name, target / name
        if dst.exists():
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns('__pycache__', '.git'))
        else:
            shutil.copyfile(src, dst)
    assert not any(p.name == '.git' for p in target.rglob('.git'))
    historical = target / 'docs/platform/evidence' / IDS[1] / 'bearing-correction/baseline-b085f700'
    original_negatives = {p.relative_to(historical).as_posix(): sha(p.read_bytes()) for p in historical.rglob('*') if p.is_file()}
    current_models = {p.relative_to(target).as_posix(): sha(p.read_bytes()) for identity in IDS for p in (target / 'web/platform/assets' / identity).iterdir() if p.is_file()}
    shim = Path(scratch) / 'deny-git'
    shim.mkdir()
    log = Path(scratch) / 'attempted-git.txt'
    (shim / 'git').write_text('#!/bin/sh\nprintf attempted >> "$M5_QA_GIT_DENIAL_LOG"\nexit 97\n')
    (shim / 'git').chmod(0o755)
    env = dict(os.environ, PATH=str(shim) + os.pathsep + os.environ['PATH'], M5_QA_GIT_DENIAL_LOG=str(log), PYTHONDONTWRITEBYTECODE='1')
    commands = [['python', 'tools/check-m5-plate-solids-batch38.py'],
                ['node', 'tools/verify-m5-plate-frontside-batch38.mjs'],
                ['node', 'tools/test-m5-qa-fixtures.mjs']]
    results = []
    for command in commands:
        executable = [sys.executable, *command[1:]] if command[0] == 'python' else command
        proc = subprocess.run(executable, cwd=target, env=env, text=True, capture_output=True)
        if proc.returncode:
            raise RuntimeError(' '.join(command) + '\n' + proc.stdout + proc.stderr)
        results.append(dict(command=command, exitCode=0, stdout=proc.stdout.strip()))
    assert not log.exists(), 'A consumer tried to call Git'
    assert current_models == {name: sha((target / name).read_bytes()) for name in current_models}
    assert original_negatives == {p.relative_to(historical).as_posix(): sha(p.read_bytes()) for p in historical.rglob('*') if p.is_file()}
    impact = json.loads((target / 'docs/platform/evidence/m5-accessory-batch38/plate-normal-correction-current.json').read_bytes())['earlierPrivateHelperImpactScan']
    assert len(impact) == 5 and sum(len(row['plans']) for row in impact) == 25
    # Python also rejects corrupted retained files and a modified bundle.
    row = next(row for row in store.entries.values() if 'retainedPath' in row)
    retained = target / row['retainedPath']
    retained.write_bytes(b'deliberately changed retained artifact')
    try:
        FixtureStore(target).blob(row['commit'], row['path'])
    except ValueError as error:
        assert 'byte/SHA-256 mismatch' in str(error)
    else:
        raise AssertionError('Modified retained fixture accepted')
    (target / BUNDLE).write_bytes(b'deliberately changed bundle')
    try:
        FixtureStore(target)
    except ValueError as error:
        assert 'bundle SHA-256 mismatch' in str(error)
    else:
        raise AssertionError('Modified bundle accepted')

receipt = dict(schemaVersion='1', fixtureBundleSha256=BUNDLE_SHA256,
               environment=dict(python='.'.join(map(str, sys.version_info[:3])),
                                packages={name: importlib.metadata.version(name) for name in ['numpy', 'shapely', 'opencv-python-headless', 'Pillow', 'scipy', 'trimesh', 'networkx', 'jsonschema', 'referencing']}),
               historicalFiles=len(checked), embeddedTextPrivacy='decoded and checked',
               sourceHasGitDirectory=False, consumerGitCalls=0,
               currentAssetFilesUnchanged=len(current_models), historicalNegativeFilesUnchanged=len(original_negatives),
               previousImpactBuilders=len(impact), previousImpactPlans=25,
               checks=results, invalidFixtureInputsRejected=True,
               scope='CPU exported-solid mathematics and actual Three FrontSide/object identity; no GPU, hardware or new render acceptance. Original source proposal commits are provenance only; consumers need only published files.')
out = ROOT / 'docs/platform/evidence/m5-accessory-batch38/qa-portability-check.json'
out.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(receipt, indent=2))
