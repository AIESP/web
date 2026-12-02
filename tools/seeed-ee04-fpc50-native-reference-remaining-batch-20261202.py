#!/usr/bin/env python3
"""Build/replay12 declared-EE04 FPC50 reference cavities against each exact current before."""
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
parser.add_argument('--cad',type=pathlib.Path,required=True)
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
            [args.python, str(workspace / 'tools/seeed-ee04-fpc50-native-reference-remaining-repair-20261202.py'), '--evidence', str(product_evidence), '--pcb', str(pcb),'--cad',str(args.cad.resolve())],
            ['node', str(workspace / 'tools/seeed-ee04-fpc50-native-reference-remaining-verify-20261202.mjs'), '--source-root', str(args.source_root.resolve()), '--evidence', str(product_evidence), '--output', str(product_evidence / 'node-validation.json')],
        ]
    else:
        command = [args.python, str(workspace / 'tools/seeed-ee04-fpc50-native-reference-remaining-replay-20261202.py'), '--evidence', str(product_evidence), '--pcb', str(pcb),'--cad',str(args.cad.resolve()), '--python', args.python, '--output', str(product_evidence / 'strict-replay-and-rebuild.json')]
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
        'status': '12-declared-EE04-ownPCB-photo-bounded-unlabelled-crossSKU-native-reference',
        'beforeCommit': '022bd76fd03e97bf0270724b07933d9c6af3dd08',
        'firstBareToolsCommit': 'e616c8a7b59c7dd5848d0d0f8ec653af2997b923',
        'products': rows,
        'scope': 'Replace each original J1 FPC50 solid in its own unchanged declared EE04 PCB/host frame. Official E1001 unlabelled CAD cavity reference; exactEE04MPN unknown, owncontroller photo +/-0.5mm exterior constraint and source discrepancies retained. Stable epaper-fpc-50->j1; no fabricated interior50contacts, no new interface/input/firmware/wholeproduct completion.',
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
        'replayToolSha256': sha(workspace / 'tools/seeed-ee04-fpc50-native-reference-remaining-replay-20261202.py'),
        'repairToolSha256': sha(workspace / 'tools/seeed-ee04-fpc50-native-reference-remaining-repair-20261202.py'),
        'products': rows,
    }
    (evidence / 'strict-replay-and-rebuild.json').write_text(json.dumps(report, indent=2) + '\n')
