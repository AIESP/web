#!/usr/bin/env python3
"""Build one U002 source-bound visual repair from pinned formal material objects."""
import argparse, copy, gzip, hashlib, json, subprocess
from pathlib import Path

ID = 'm5stack-unit-ir-u002'
CORE = '9bfed30348b06daf3aa2806cbad1becd0300f66a'
PREFIX = 'web/platform/assets/' + ID + '/'
sha = lambda b: hashlib.sha256(b).hexdigest()
enc = lambda d: (json.dumps(d, ensure_ascii=False, indent=2) + '\n').encode()


def build(repo):
    def blob(root, rev, path):
        return subprocess.check_output(['git', '-C', str(root), 'show', rev + ':' + path])
    pin = subprocess.check_output(['git', '-C', str(repo), 'rev-parse', CORE + ':materials/m5stack'], text=True).strip()
    config = json.loads(blob(repo, CORE, 'config/material-workspace.json'))
    bodies, rows, manifests = {}, [], []
    for module in ['runtime', 'sources']:
        raw = blob(repo / 'materials/m5stack', pin, module + '/manifest.json')
        assert sha(raw) == next(x['manifestSha256'] for x in config['modules'] if x['id'] == 'm5stack-' + module)
        manifests.append({'path': module + '/manifest.json', 'sha256': sha(raw)})
        for row in json.loads(raw)['files']:
            if not (row['path'].startswith(PREFIX) or row['path'] == 'web/platform/knowledge/' + ID + '.json'):
                continue
            storage = module + '/' + row['storage']['path']
            body = blob(repo / 'materials/m5stack', pin, storage)
            assert sha(body) == row['sha256'] and len(body) == row['bytes']
            bodies[row['path']] = body
            rows.append({'path': row['path'], 'sha256': sha(body), 'bytes': len(body), 'materialStorage': storage})
    old = json.loads(bodies[PREFIX + 'model.json'])
    mp = json.loads(bodies[PREFIX + 'model-plan.json'])
    profile = next(x for x in json.loads(blob(repo, CORE, 'web/platform/catalog/accessory-connections.json'))['definitions'] if x.get('catalogId') == ID)
    item = next(x for x in json.loads(blob(repo, CORE, 'web/platform/catalog/accessories.json'))['items'] if x['id'] == ID)
    assert item['sku'] == 'U002' and item['model']['status'] == 'visual-only'
    for name, digest in old['artifacts'].items():
        assert sha(bodies[PREFIX + name]) == digest
    assert sha(bodies[PREFIX + 'model.json']) == '789f80b3b303eb43d4105a2acae54875edc56d71df557835bd215ef8c02b2bf3'
    assert sha(bodies[PREFIX + 'model-plan.json']) == 'aafbbb04e1fee317818134365e25cbfc2c6dd7f445d1581a336f29f1b62bd745'
    m = copy.deepcopy(old)
    refs = ['cad-0', 'dimensions', 'photo-0', 'photo-3']
    sources = {x['id']: x for x in m['provenance']['sources']}
    evidence = []
    for sid in refs:
        s = sources[sid]
        assert s['status'] == 'fetched'
        raw = bodies[PREFIX + s['archiveName']]
        assert sha(raw) == s['sha256'] and len(raw) == s['bytes']
        evidence.append(copy.deepcopy(s))
    before_socket = copy.deepcopy(next(x for x in old['derivedParts'] if x['id'] == 'grove-main'))
    assert before_socket['geometry']['centerMm'] == [0, -16.0, 4.7]
    assert before_socket['housingVariant'] == 'open-roof' and before_socket['allowConnections'] is False
    pcb = next(x for x in old['derivedParts'] if x['id'] == 'pcb-main')
    assert pcb['kind'] == 'pcb-placeholder' and pcb['geometry']['centerMm'] == [0, 0, 1.6]
    assert m['presentation'].get('screen') is None
    for doc in [m, mp]:
        socket = next(x for x in doc['derivedParts'] if x['id'] == 'grove-main')
        socket['geometry']['centerMm'] = [0, -16.0, 5.4]
        socket['sourceIds'] = list(dict.fromkeys(socket['sourceIds'] + refs))
        socket['notes'] += ' Own U002 end drawing: case top Z8 and socket height5.2 terminate at native lower sill Z2.8; adopted centre Z5.4, instead of Z4.7. Author interpretation/photo uncertainty +/-0.4mm, not manufacturer tolerance. Existing 10.2mm generic width versus nominal10mm drawing remains an explicit family approximation; open roof, hidden depth, pin1 and mating remain unverified.'
    frame = {
        'id': 'grove-carrier', 'type': 'HY2.0-4P', 'parentPart': 'pcb-main',
        'positionMm': [0, -16, 3.8], 'normal': [0, -1, 0], 'tangent': [1, 0, 0],
        'mouthViewSamplesMm': [[x, -16, 3.8 + z] for x in [-3, 0, 3] for z in [-1, 0, 1]],
        'sourceIds': refs, 'allowConnections': False, 'basis': 'image-measurement',
        'notes': 'One U002 Grove mouth, not an added physical socket. Explicit PCB-placeholder-local mm frame; PCB root centre Z1.6 gives assembled mouth [0,-16,5.4]. Socket visual and board stay fixed while covers separate. Positive tangent is model +X, not pin1; right-handed bitangent is +Z. Exact PCB mounting, contact order/stop/insertion and full mechanical mating remain unknown. Never enters physical connector registry.'
    }
    m['connectorAnchors'] = [frame]
    mp['connectorAnchors'] = copy.deepcopy(m['connectorAnchors'])
    calibration = {
        'schemaVersion': 1, 'itemId': ID, 'manufacturer': 'M5Stack', 'sku': 'U002',
        'hardwareRevision': 'Exact production subrevision unknown; original U002 source family, no U002 successor substitution',
        'status': 'DRAFT_SOURCE_BOUND_POSITION_REPAIR_CPU_REVIEW_REQUIRED',
        'physicalInventory': {
            'uniqueUnitElectricalMouthsObserved': 1, 'uniqueUnitElectricalIds': ['grove-main'],
            'opticalComponentIdsNotElectricalPorts': ['ir-transmitter-lens', 'ir-receiver-lens'],
            'kitCableAndCompleteHiddenBomReviewed': False, 'wholeProductPhysicalDenominatorClosed': False,
            'sourceViews': ['photo-0 front oblique', 'photo-3 near-front', 'dimensions orthographic end/front/back/sides']
        },
        'graphPortId': 'in', 'modelAnchorId': 'grove-carrier', 'visualGeometryId': 'grove-main',
        'existingGeneratedVisualAnchorId': 'grove-main', 'theseTwoAnchorsDescribeOnePhysicalMouth': True,
        'rigidCarrierId': 'pcb-main', 'carrierKind': 'UNKNOWN PCB placeholder; exact internal mounting not reconstructed',
        'units': 'mm', 'handedness': 'right',
        'carrierToAssembledMatrixRows': [[1,0,0,0],[0,1,0,0],[0,0,1,1.6],[0,0,0,1]],
        'carrierLocalMouthMm': frame['positionMm'], 'assembledMouthMm': [0,-16,5.4],
        'assembledOutwardNormal': [0,-1,0], 'assembledTangent': [1,0,0], 'assembledBitangent': [0,0,1],
        'sourceTarget': {'caseTopZmm': 8, 'socketOuterHeightMm': 5.2, 'nativeLowerSillZmm': 2.8,
                         'nominalSocketWidthMm': 10, 'adoptedGenericWidthMm': 10.2,
                         'adoptedCentreZmm': 5.4, 'beforeCentreZmm': 4.7, 'deltaZmm': 0.7,
                         'authorCentreUncertaintyMm': 0.4, 'authorGenericWidthUncertaintyMm': 0.3,
                         'method': 'U002 own end-view 5.2 dimension starts at case top8 and ends at lower sill2.8. Centre8-5.2/2. Independent native-shell section at Y=-15.9 checks sill2.8. Grove is at the single open -Y edge; source-facing top channel fixes outward -Y. Width10.2 is retained approximate common visual geometry, never a new manufacturer dimension.'},
        'mating': {'counterpartExactSku': None, 'pin1': None, 'contactOrder': None, 'insertionDepthMm': None,
                   'stopTransform': None, 'hiddenGeometryCertified': False, 'allowConnections': False},
        'separateConclusions': {'mechanical': 'Bounded visual position/frame candidate; no insertion or manufacturing certification',
                                'electrical': 'Unchanged prior draft facts; receiver OUT voltage/host tolerance still unresolved',
                                'protocol': 'No new route or IR transport', 'runtime': 'No guest execution or compatibility claim'},
        'screenFit': {'status': 'not-applicable', 'reason': 'Exact U002 has IR optical components and no display; neither optics is a framebuffer carrier'},
        'sourceReceipts': evidence,
        'limits': ['Source mechanical unknowns stay open; no whole-SKU completion.',
                   'Original native shells, optical components, source print/UV, neutral UNKNOWN PCB and all input/pin/protocol/simulation fields are preserved.',
                   'No browser/GPU was run for this repair; photo-raster appearance and all-angle insertion remain pending.',
                   'The legacy graph word in is a stable scene ID; this mapping does not assert electrical input-only semantics.']
    }
    note = 'U002 自身端视图标注口体高5.2mm，结合原厂壳体顶部Z8与口底Z2.8，将既有Grove口沿中心由Z4.7改为Z5.4mm（图意/照片估算±0.4mm）。保留10.2mm通用外观宽与图示10mm的近似差异，补充PCB占位层的只读局部架和in显式映射；原厂壳体、光学件、纸贴、UNKNOWN及电气字段不变。针1、插深、止挡、内部PCB装配、完整套件和浏览器外观尚未核验。'
    m['limitations'].append(note)
    mp['limitations'].append(note)
    mp['u002PortFrameRepair20261207'] = {'calibration': calibration, 'previousConnectorAnchorMetadata': old['connectorAnchors'],
                                         'reproducer': 'tools/m5stack-u002-portframe-20261207.py'}
    payload = {'model-plan.json': enc(mp)}
    m['artifacts']['model-plan.json'] = sha(payload['model-plan.json'])
    payload['model.json'] = enc(m)
    assert m['parts'] == old['parts'] and m['presentation'] == old['presentation']
    assert next(x for x in m['derivedParts'] if x['id'] == 'pcb-main') == pcb
    merge = {'modelAnchorId': 'grove-carrier', 'modelAnchorType': 'HY2.0-4P',
             'sourceIds': list(dict.fromkeys(profile['ports'][0]['sourceIds'] + refs))}
    after_profile = copy.deepcopy(profile)
    after_profile['ports'][0].update(merge)
    before = {'schemaVersion': 1, 'coreCommit': CORE, 'm5MaterialCommit': pin, 'manifests': manifests,
              'selectedMaterialRows': rows, 'profileBefore': profile, 'profileAfter': after_profile,
              'catalogItemBeforeSha256': sha(enc(item)), 'sourceBodiesFetchedAgain': False,
              'scope': 'Pinned formal material objects read only; no current assembled bytes are used as authoritative input.'}
    plan = {'schemaVersion': 1, 'itemId': ID, 'status': 'DRAFT_CPU_POSITION_FRAME_REPAIR_NOT_FULL_CALIBRATION',
            'baselineCore': CORE, 'baselineM5Material': pin,
            'preconditions': {PREFIX+n: sha(bodies[PREFIX+n]) for n in ['model.json','model-plan.json','geometry.bin.gz']},
            'finalAssets': [{'path': PREFIX+n, 'source': 'payload/platform/assets/'+ID+'/'+n, 'sha256': sha(b), 'bytes': len(b)} for n,b in payload.items()],
            'accessoryConnectionUpdates': {'catalogId': ID, 'preconditionDefinition': profile,
                                           'existingPortMerges': [{'portId': 'in', 'preconditionPort': profile['ports'][0], 'merge': merge}],
                                           'addSourceBoundPorts': [], 'addDisplayOnlyPorts': [], 'displayPortsBefore': profile.get('displayPorts')},
            'sourceCheck': calibration, 'accessorySources': [], 'knowledgeIntegration': {'facts': []},
            'notWholeBrandOrWholeProductComplete': True, 'newElectricalOrRuntimePermissions': False}
    return payload, before, calibration, plan, bodies


if __name__ == '__main__':
    p=argparse.ArgumentParser();p.add_argument('--source-root', type=Path, required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();payload,before,calibration,plan,_=build(a.source_root)
    folder=a.out/'payload/platform/assets'/ID;folder.mkdir(parents=True,exist_ok=True)
    for name,body in payload.items(): (folder/name).write_bytes(body)
    for name,doc in [('formal-before.json',before),('calibration.json',calibration),('change-plan.json',plan)]: (a.out/name).write_bytes(enc(doc))
    print(json.dumps({'itemId':ID,'modelSha256':sha(payload['model.json']),'payloadBytes':sum(map(len,payload.values())),'centreChangeMm':0.7,'formalMaterialPin':before['m5MaterialCommit']}))
