#!/usr/bin/env python3
"""Build/replay the 28 declared-controller PH exteriors against each own PCB and exact current before."""
import argparse
import pathlib
import json
import hashlib
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('--source-root', type=pathlib.Path, required=True)
parser.add_argument('--evidence', type=pathlib.Path, required=True)
parser.add_argument('--pcb-root', type=pathlib.Path, required=True)
parser.add_argument('--python', required=True)
parser.add_argument('--mode', choices=['build', 'replay'], default='build')
parser.add_argument('--assembled-root', type=pathlib.Path)
args = parser.parse_args()
workspace = pathlib.Path(__file__).resolve().parent.parent
evidence = args.evidence.resolve()
read = lambda path: json.loads(path.read_text())
sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
rows = []
for case in read(evidence / 'cases.json'):
    product_evidence = evidence / 'products' / case['productId']
    pcb = args.pcb_root.resolve() / case['controllerId'] / 'source.kicad_pcb'
    assert sha(pcb) == case['pcbSha256']
    if args.mode == 'build':
        commands = [
            [args.python, str(workspace / 'tools/seeed-ee-plus-battery-ph-drawing-repair-20261202.py'), '--evidence', str(product_evidence), '--pcb', str(pcb)],
            ['node', str(workspace / 'tools/seeed-ee-plus-battery-ph-drawing-verify-20261202.mjs'), '--source-root', str(args.source_root.resolve()), '--evidence', str(product_evidence), '--output', str(product_evidence / 'node-validation.json')],
        ]
    else:
        command = [args.python, str(workspace / 'tools/seeed-ee-plus-battery-ph-drawing-replay-20261202.py'), '--evidence', str(product_evidence), '--pcb', str(pcb), '--python', args.python, '--output', str(product_evidence / 'strict-replay-and-rebuild.json')]
        if args.assembled_root:
            command += ['--assembled-root', str(args.assembled_root.resolve())]
        commands = [command]
    for command in commands:
        result = subprocess.run(command, capture_output=True, text=True)
        assert result.returncode == 0, (case['productId'], result.stderr)
    plan = read(product_evidence / 'change-plan.json')
    rows.append({
        'productId': case['productId'],
        'declaredControllerId': case['controllerId'],
        'planPath': case['evidencePath'] + '/change-plan.json',
        'planSha256': sha(product_evidence / 'change-plan.json'),
        'files': plan['files'],
        'catalogChanges': plan['catalogChanges'],
        'catalogSourceAppends': plan['catalogSourceAppends'],
        'logicalCrosswalk': plan['logicalCrosswalk'],
    })
    print(case['productId'], args.mode + 'PASS', flush=True)
if args.mode == 'build':
    report = {
        'schemaVersion': 1,
        'status': '28-ownPCB-photo-PH-family-reference-exterior-identity-profile-bounded',
        'beforeCommit': '1f07bafa0cb9d63a1ad23950eaa48846bce3910a',
        'firstBareToolsCommit': '6018a10697017b7590c83c27d0ca3725399323be',
        'products': rows,
        'scope': 'Replace each original J3 solid envelope in its original declared controller/host frame. Family nominal envelope and fine-profile estimates, supplier mismatch retained. Stable battery->j3, no new interface/input/firmware/wholeproduct completion.',
    }
    (evidence / 'aggregate-change-plan.json').write_text(json.dumps(report, indent=2) + '\n')
else:
    assert rows == read(evidence / 'aggregate-change-plan.json')['products']
    report = {
        'schemaVersion': 1,
        'mode': 'strictcompact-assembled' if args.assembled_root else 'strictcompact',
        'productCount': len(rows),
        'aggregatePlanSha256': sha(evidence / 'aggregate-change-plan.json'),
        'allPerCaseFourFilesPlanRegistrationNegativeExact': True,
        'allPerCaseMixedBeforeAfterRejected': True,
        'batchToolSha256': sha(pathlib.Path(__file__)),
        'replayToolSha256': sha(workspace / 'tools/seeed-ee-plus-battery-ph-drawing-replay-20261202.py'),
        'repairToolSha256': sha(workspace / 'tools/seeed-ee-plus-battery-ph-drawing-repair-20261202.py'),
        'products': rows,
    }
    (evidence / 'strict-replay-and-rebuild.json').write_text(json.dumps(report, indent=2) + '\n')
