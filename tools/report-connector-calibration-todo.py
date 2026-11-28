#!/usr/bin/env python3
"""Inventory calibration TODOs from catalog declarations and source model records.

This is a documentation artifact generator, not a runtime schema or a fit validator.
It deliberately never turns an existing allowConnections flag into a passed review.
"""
import argparse
import collections
import hashlib
import json
import re
import subprocess
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit


CATALOGS = ('products.json', 'accessories.json', 'accessory-connections.json')
POSE_FIELDS = ('geometry', 'centerMm', 'positionMm', 'anchorMm', 'mouthPlaneMm',
               'outwardNormal', 'normal', 'rotation', 'rotationRadians', 'axis',
               'roofNormal', 'pinLocationsMm', 'pinOrder', 'openingMm')


def pointer_token(value):
    return str(value).replace('~', '~0').replace('/', '~1')


def model_connector_records(value, pointer=''):
    """Keep actual connector/review records, not each connector housing/pin mesh."""
    if isinstance(value, dict):
        segments = pointer.split('/')
        named_collection = len(segments) == 3 and segments[1] in (
            'connectorAnchors', 'attachmentPoints', 'connectors')
        connector_kind = 'connector' in str(value.get('kind', ''))
        port_review = 'id' in value and 'allowConnections' in value
        if named_collection or connector_kind or port_review:
            if any(key in value for key in ('id', 'type', 'connectorType', 'allowConnections')):
                fallback = segments[-1] if segments[1:2] == ['connectors'] else None
                yield pointer, value, value.get('id', fallback)
        for key, child in value.items():
            yield from model_connector_records(child, pointer + '/' + pointer_token(key))
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from model_connector_records(child, pointer + '/' + str(index))


def local_model_path(url):
    if not isinstance(url, str) or urlsplit(url).scheme or url.startswith(('/', '//')):
        return None
    relative = PurePosixPath(url.removeprefix('./'))
    if '..' in relative.parts or urlsplit(url).query or urlsplit(url).fragment:
        return None
    return 'web/platform/' + str(relative)


def inventory(root, source_revision, source_repository):
    root = Path(root)
    inputs = {}

    def read(relative, required=False):
        path = root / relative
        if not path.is_file():
            if required:
                raise ValueError('Required assembled input missing: ' + relative)
            inputs[relative] = {'status': 'missing'}
            return None
        raw = path.read_bytes()
        inputs[relative] = {'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw)}
        return json.loads(raw)

    catalogs = {name: read('web/platform/catalog/' + name, required=True) for name in CATALOGS}
    connections = catalogs['accessory-connections.json']
    profile_index = collections.defaultdict(list)
    for group, owner_key in (('hosts', 'productId'), ('definitions', 'catalogId')):
        for index, profile in enumerate(connections[group]):
            owner = profile.get(owner_key, profile['id'])
            profile_index[owner].append((f'/{group}/{index}', profile))

    subjects = []
    for catalog_kind, catalog_name in (('product', 'products.json'), ('accessory', 'accessories.json')):
        for index, item in enumerate(catalogs[catalog_name]['items']):
            # Same role rule as catalog-selection.js:isPickerProduct; retain hidden targets.
            kind = ('controller' if item.get('pickerVisible') is not False else 'internal-product') if catalog_kind == 'product' else 'accessory'
            catalog_path = 'web/platform/catalog/' + catalog_name
            catalog_pointer = '/items/' + str(index)
            rows = {}

            def add(identity, ref, evidence_kind):
                # Same spelling is only a mapping candidate. Never merge aliases or shapes.
                key = str(identity) if identity is not None else ref['path'] + '#' + ref['pointer']
                row = rows.setdefault(key, {'inventoryKey': key, 'declaredId': identity, 'records': []})
                record = {'kind': evidence_kind, **ref}
                row['records'].append(record)

            excluded_internal = 0
            for port_index, port in enumerate(item.get('interfaces', [])):
                if port.get('external') is False:
                    excluded_internal += 1
                    continue
                # Unknown externality stays a candidate requiring inventory; it is not dropped.
                add(port.get('id'), {
                    'path': catalog_path, 'pointer': f'{catalog_pointer}/interfaces/{port_index}',
                    'connectorType': port.get('type'), 'external': port.get('external'),
                    'sourceIds': port.get('sourceIds', []),
                }, 'catalog-interface')

            profiles = []
            for profile_pointer, profile in profile_index[item['id']]:
                profiles.append(profile['id'])
                for port_index, port in enumerate(profile.get('ports', [])):
                    add(port.get('id'), {
                        'path': 'web/platform/catalog/accessory-connections.json',
                        'pointer': f'{profile_pointer}/ports/{port_index}',
                        'profileId': profile['id'], 'connectorType': port.get('connector'),
                        'direction': port.get('direction'), 'protocols': port.get('protocols', []),
                        'sourceIds': port.get('sourceIds', []),
                    }, 'connection-profile')

            url = item.get('visual', {}).get('modelUrl') or item.get('model', {}).get('url')
            model = {'declaredUrl': url, 'status': 'undeclared'}
            geometry_parts = 0
            if url:
                relative = local_model_path(url)
                if relative is None:
                    model['status'] = 'nonlocal-or-unsupported-url-not-read'
                else:
                    data = read(relative)
                    model.update(path=relative, status='missing' if data is None else 'read')
                    if data is not None:
                        model.update(sha256=inputs[relative]['sha256'], modelId=data.get('id'))
                        model['hashScope'] = 'model JSON only; binary/texture bytes not rehashed by this inventory'
                        geometry_parts = sum(part.get('role') == 'connector' for part in data.get('parts', []))
                        for pointer, port, identity in model_connector_records(data):
                            add(identity, {
                                'path': relative, 'pointer': pointer,
                                'connectorType': port.get('connectorType', port.get('type')),
                                'sourceIds': port.get('sourceIds', []),
                                'allowConnections': port.get('allowConnections'),
                                'recordedPoseFields': [field for field in POSE_FIELDS if field in port],
                            }, 'source-model-record')

            for row in rows.values():
                kinds = {record['kind'] for record in row['records']}
                declared = bool(kinds & {'catalog-interface', 'connection-profile'})
                modeled = 'source-model-record' in kinds
                row['mappingStatus'] = ('same-id-candidate-unverified' if declared and modeled
                                        else 'model-anchor-missing' if declared else 'graph-port-unmapped')
                row['calibrationStatus'] = 'pending-recalibration'
                types = {record['connectorType'] for record in row['records'] if record.get('connectorType')}
                row['declaredConnectorTypes'] = sorted(types)
                if len(types) > 1:
                    row['typeStatus'] = 'conflicting-declarations'

            aggregate = []
            if item.get('connector'):
                port = item['connector']
                aggregate.append({
                    'path': catalog_path, 'pointer': catalog_pointer + '/connector',
                    'connectorType': port.get('type'), 'declaredCount': port.get('count'),
                    'sourceIds': port.get('sourceIds', []),
                    'status': 'aggregate-declaration-needs-individual-port-inventory',
                })
            subjects.append({
                'kind': kind, 'id': item['id'], 'name': item['name'],
                'manufacturer': item.get('manufacturer', 'unspecified'),
                'sku': item.get('sku'), 'hardwareRevision': item.get('hardwareRevision', 'unspecified'),
                'catalogRef': {'path': catalog_path, 'pointer': catalog_pointer},
                'catalogSourceRefs': [
                    {'id': source.get('id'), 'pointer': f'{catalog_pointer}/sources/{source_index}'}
                    for source_index, source in enumerate(item.get('sources', []))
                ],
                'calibrationStatus': 'pending-recalibration',
                'physicalInventoryStatus': 'inventory-needed',
                'model': model, 'connectionProfileIds': sorted(profiles),
                'excludedExplicitInternalInterfaceRecords': excluded_internal,
                'connectorGeometryPartRecords': geometry_parts,
                'aggregateDeclarations': aggregate,
                'ports': [rows[key] for key in sorted(rows)],
            })

    subjects.sort(key=lambda subject: (subject['manufacturer'], subject['kind'], subject['id']))
    rows = [port for subject in subjects for port in subject['ports']]
    enabled_model_refs = [(record['path'], record['pointer']) for port in rows for record in port['records']
                          if record['kind'] == 'source-model-record' and record.get('allowConnections') is True]
    brands = {}
    for subject in subjects:
        brand = brands.setdefault(subject['manufacturer'], collections.Counter())
        brand[subject['kind']] += 1
        brand['candidateRows'] += len(subject['ports'])
        brand['subjectsWithoutCandidateRows'] += not bool(subject['ports'])
    return {
        'schemaVersion': 1,
        'artifactType': 'connector-calibration-todo-inventory',
        'scope': 'All catalog subjects and exact-ID candidate rows, not a complete physical-port denominator or a runtime schema. All require fresh source-bound calibration review, including enabled legacy records.',
        'sourceRepository': source_repository, 'sourceRevision': source_revision,
        'productRoleRule': 'catalog-selection.js:isPickerProduct: pickerVisible !== false; hidden/internal targets are retained',
        'defaults': {
            'calibrationStatus': 'pending-recalibration', 'physicalInventoryStatus': 'inventory-needed',
            'mechanicalConfidence': 'not-assessed', 'electricalConfidence': 'not-assessed',
            'protocolConfidence': 'not-assessed', 'runtimeConfidence': 'not-assessed',
            'sameIdIsProofOfMapping': False, 'allowConnectionsIsProofOfCalibration': False,
        },
        'summary': {
            'subjects': len(subjects), 'productCatalogTargets': len(catalogs['products.json']['items']),
            'controllers': sum(subject['kind'] == 'controller' for subject in subjects),
            'internalProducts': sum(subject['kind'] == 'internal-product' for subject in subjects),
            'accessories': len(catalogs['accessories.json']['items']), 'candidateRows': len(rows),
            'subjectsWithoutCandidateRows': sum(not subject['ports'] for subject in subjects),
            'modelStatus': dict(sorted(collections.Counter(subject['model']['status'] for subject in subjects).items())),
            'mappingStatus': dict(sorted(collections.Counter(port['mappingStatus'] for port in rows).items())),
            'legacyEnabledModelRecordReferencesToRecheck': len(enabled_model_refs),
            'distinctLegacyEnabledModelRecordsToRecheck': len(set(enabled_model_refs)),
            'byManufacturer': {brand: dict(sorted(counts.items())) for brand, counts in sorted(brands.items())},
        },
        'inputs': {path: inputs[path] for path in sorted(inputs)},
        'subjects': subjects,
    }


def serialized(value):
    return json.dumps(value, ensure_ascii=False, indent=2) + '\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-root', required=True, type=Path)
    parser.add_argument('--source-revision', required=True, help='Full Git commit identifying the input checkout')
    parser.add_argument('--source-repository', default='https://github.com/AIESP/web')
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--check', action='store_true', help='Check content hashes and generated inventory without rewriting it')
    args = parser.parse_args()
    if not re.fullmatch('[0-9a-f]{40}', args.source_revision):
        parser.error('--source-revision must be a full lowercase Git commit')
    if not args.check:
        head = subprocess.check_output(['git', '-C', str(args.source_root), 'rev-parse', 'HEAD'], text=True).strip()
        if head != args.source_revision:
            parser.error('--source-revision must match the source checkout HEAD when generating')
    value = serialized(inventory(args.source_root, args.source_revision, args.source_repository))
    if args.check:
        if args.output.read_text() != value:
            raise SystemExit('Inventory differs: source input bytes or generator results changed; regenerate and review the TODO.')
        print('Calibration TODO inventory matches all declared inputs and candidate rows.')
    else:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(value)


if __name__ == '__main__':
    main()
