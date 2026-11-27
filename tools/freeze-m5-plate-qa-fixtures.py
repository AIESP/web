"""Retain exact historical QA bytes; only fixture creation needs proposal Git objects.

Consumers verify the fixed bundle SHA and each file; they never call Git or fetch.
Unchanged existing retained files are referenced by path and digest, not copied.
"""
import base64
import gzip
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'docs/platform/evidence/m5-accessory-batch38/portable-qa-fixtures.json.gz'
NORMAL = '910ac80621a9e166c30ff59c5fbef7edd265024d'
BEARING = 'b085f700cfeb0053d704ca34636c30dd4b12c2b3'
APPROVED = 'a9fc859ed188708ca33a33924fd5f6558462b539'
U188 = 'm5stack-unit-rollercan-lite-u188'
PRIOR = [(13, '3bec73344f4957ae842835d4b5d1fe5d677af344'),
         (18, '1333f5ab33676284861d6da5f05dd9f038cb8bf3'),
         (23, '2a6a51d3f149db934aadfa4c1dfa5c442dd9aebe'),
         (28, '3239e2aecbed5554242135c8c30418230cf1634f'),
         (33, 'cb3d5eca94c0ca5ab0f1da0107b99338d11354c7')]
entries = {}
sha = lambda data: hashlib.sha256(data).hexdigest()


def retain(ref, path, preferred=()):
    key = ref + ':' + path
    if key in entries:
        return
    data = subprocess.check_output(['git', 'show', key], cwd=ROOT)
    row = dict(commit=ref, path=path, bytes=len(data), sha256=sha(data))
    # Prefer the previously published b085 negative resources. Preserve their
    # literal bytes; path aliases are not permission to use a newer baseline.
    # Model/recipe/binary snapshots are historical comparison inputs, not aliases
    # to a mutable current model. Reuse only an existing archived negative copy.
    current_alias = [] if Path(path).name in {'model.json', 'model-plan.json', 'geometry.bin'} else [path]
    for candidate in [*preferred, *current_alias]:
        file = ROOT / candidate
        if file.is_file() and file.read_bytes() == data:
            row['retainedPath'] = candidate
            break
    else:
        row['base64'] = base64.b64encode(data).decode('ascii')
    entries[key] = row


for identity in ['m5stack-unit-glass-u158', U188]:
    path = f'web/platform/assets/{identity}/'
    for name in ['model.json', 'model-plan.json', 'geometry.bin']:
        retain(NORMAL, path + name)
    model = json.loads(subprocess.check_output(['git', 'show', NORMAL + ':' + path + 'model.json'], cwd=ROOT))
    for name in model['artifacts']:
        retain(NORMAL, path + name)

prefix = f'docs/platform/evidence/{U188}/bearing-correction/baseline-b085f700/'
path = f'web/platform/assets/{U188}/'
for name in ['model.json', 'model-plan.json', 'geometry.bin']:
    retain(BEARING, path + name, [prefix + name])
model = json.loads(subprocess.check_output(['git', 'show', BEARING + ':' + path + 'model.json'], cwd=ROOT))
for name in model['artifacts']:
    retain(BEARING, path + name, [prefix + name])
retain(BEARING, f'docs/platform/evidence/{U188}/source-audit.json', [prefix + 'source-audit.json'])
for name in ['visual-review.json', 'negative-findings.json', 'cpu-review-summary.json', 'offline-rebuild.json', 'plate-normal-correction.json']:
    retain(BEARING, 'docs/platform/evidence/m5-accessory-batch38/' + name, [prefix + 'packet-' + name])
retain(APPROVED, path + 'model-plan.json')

for packet, ref in PRIOR:
    retain(ref, f'tools/rebuild-m5-accessory-batch{packet}.py')
    candidate_path = f'docs/platform/research/m5-accessory-batch{packet}-candidates.json'
    retain(ref, candidate_path)
    candidates = json.loads(subprocess.check_output(['git', 'show', ref + ':' + candidate_path], cwd=ROOT))['items']
    for item in candidates:
        retain(ref, 'web/platform/assets/' + item['id'] + '/model-plan.json')

payload = dict(schemaVersion='1', scope='Exact normal-negative, buried-bearing, approved geometry and historical impact-scan bytes; provenance commit labels do not require local Git objects for consumption.', entries=entries)
raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
DEST.parent.mkdir(parents=True, exist_ok=True)
DEST.write_bytes(gzip.compress(raw, mtime=0))
print(json.dumps(dict(file=DEST.name, sha256=sha(DEST.read_bytes()), entries=len(entries),
                     embedded=sum('base64' in row for row in entries.values()), bytes=DEST.stat().st_size)))
