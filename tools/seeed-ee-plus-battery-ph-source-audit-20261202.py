#!/usr/bin/env python3
"""Audit actual own-controller PCB identities and retained raw photo bytes; no refetch or model mutation."""
import argparse
import pathlib
import json
import gzip
import hashlib
import importlib.util

parser = argparse.ArgumentParser()
parser.add_argument('--evidence', type=pathlib.Path, required=True)
parser.add_argument('--pcb-root', type=pathlib.Path, required=True)
parser.add_argument('--photo-root', type=pathlib.Path, required=True)
parser.add_argument('--output', type=pathlib.Path, required=True)
args = parser.parse_args()
workspace = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('source_pcb', workspace / 'tools/derive-seeed-pcb-plans.py')
pcb_parser = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pcb_parser)
read = lambda path: json.loads(path.read_text())
sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
controllers = {}
rows = []
for case in read(args.evidence / 'cases.json'):
    product_id = case['productId']
    controller_id = case['controllerId']
    product_evidence = args.evidence / 'products' / product_id
    target = read(product_evidence / 'targets.json')
    baseline = product_evidence / 'baseline/web/platform/assets' / product_id
    model = json.loads(gzip.decompress((baseline / 'model.json.gz').read_bytes()))
    original_plan = json.loads(gzip.decompress((baseline / 'model-plan.json.gz').read_bytes()))
    registration = read(product_evidence / 'source-registration.json')
    pcb = args.pcb_root / controller_id / 'source.kicad_pcb'
    assert sha(pcb) == target['pcbSha256']
    tree = pcb_parser.parse(pcb.read_text())
    footprint = next(footprint for footprint in pcb_parser.elems(tree, 'footprint') if any(prop[1] == 'Reference' and prop[2] == 'J3' for prop in pcb_parser.elems(footprint, 'property')))
    properties = {prop[1]: prop[2] for prop in pcb_parser.elems(footprint, 'property')}
    assert properties['MPN'] == 'A2001WF-02A'
    assert properties['Manufacturer'] == 'SIGEYI'
    assert len(pcb_parser.elems(footprint, 'pad')) == 4
    assert pcb_parser.one(footprint, 'layer') == ['F.Cu']
    photos = []
    for source_id in target['photoSourceIds']:
        source = next(source for source in model['provenance']['sources'] if source['id'] == source_id)
        raw_photo = args.photo_root / controller_id / source['file']
        assert sha(raw_photo) == source['sha256']
        photos.append({key: source[key] for key in ['id', 'file', 'url', 'fetchedAt', 'bytes', 'sha256']})
    original_part = next(part for part in original_plan['parts'] if part['name'] == 'component-j3')
    assert registration['hostPartMatrixRows'] == original_part.get('matrixRows', [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]])
    before = registration['beforeAnchor']['positionMm']
    after = registration['afterAnchor']['positionMm']
    residual = max(abs(before[axis] - after[axis]) for axis in range(2))
    assert residual <= 1e-5
    rows.append({'productId': product_id, 'declaredControllerId': controller_id, 'pcbSha256': sha(pcb), 'hostPartMatrixRows': registration['hostPartMatrixRows'], 'oldNewXYMaximumDifferenceMm': residual, 'afterAnchor': registration['afterAnchor'], 'rawPhotoSources': photos})
    if controller_id not in controllers:
        controllers[controller_id] = {
            'pcbSha256': sha(pcb),
            'properties': properties,
            'footprintAt': pcb_parser.one(footprint, 'at'),
            'sourceModelFilename': pathlib.PureWindowsPath(pcb_parser.elems(footprint, 'model')[0][1]).name,
            'pads': [{'id': pad[1], 'at': pcb_parser.one(pad, 'at'), 'size': pcb_parser.one(pad, 'size')} for pad in pcb_parser.elems(footprint, 'pad')],
            'fabLines': [{'start': pcb_parser.one(line, 'start'), 'end': pcb_parser.one(line, 'end')} for line in pcb_parser.elems(footprint, 'fp_line') if ['layer', 'F.Fab'] in line],
            'rawPhotoSources': photos,
        }
report = {'schemaVersion': 1, 'kind': 'retained-primary-ownPCB-and-photo-byte-audit', 'auditToolSha256': sha(pathlib.Path(__file__)), 'pcbParserToolSha256': sha(workspace / 'tools/derive-seeed-pcb-plans.py'), 'controllerCount': len(controllers), 'productCount': len(rows), 'controllers': controllers, 'rows': rows, 'producerVisualReviewScope': 'The producer reviewed these four controller frontphotos, including EE05 full image; this script verifies retained bytes and does not itself inspect pixels', 'limits': 'Declares controller identity, not identical supplier/shipment of every panel kit. EE02/EE04 photo7mm annotation is overall, not precision housing measurement. EE03/EE05 no calibrated perconnector height. Same A2001WF code/local JST3Dref does not establish manufacturer identity. Fine cavity remains estimated.'}
args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(len(rows), 'ownPCB/photo audit PASS')
