#!/usr/bin/env python3
"""Report declared accessory/port coverage; never infer electrical compatibility."""
import argparse
import collections
import hashlib
import json
from pathlib import Path


def connector_records(value):
    if isinstance(value, dict):
        if 'allowConnections' in value:
            yield value
        for child in value.values():
            yield from connector_records(child)
    elif isinstance(value, list):
        for child in value:
            yield from connector_records(child)


def report(root):
    platform = root / 'web/platform'
    inputs = {}

    def read(name):
        path = platform / name
        data = path.read_bytes()
        inputs['web/platform/' + name] = hashlib.sha256(data).hexdigest()
        return json.loads(data)

    products = read('catalog/products.json')['items']
    accessories = read('catalog/accessories.json')['items']
    connections = read('catalog/accessory-connections.json')
    audit = read('catalog/accessory-audit.json')
    identities = {item['id'] for item in accessories}
    definitions = connections['definitions']
    covered = {item.get('catalogId', item['id']) for item in definitions} & identities
    collections_to_ids = collections.defaultdict(set)
    for listing in audit['listings']:
        for identity in set(listing.get('catalogIds', [])) & identities:
            collections_to_ids[listing['collection']].add(identity)
    collection_covered = set().union(*collections_to_ids.values())
    ports = [port for item in definitions for port in item.get('ports', [])]
    families = {}
    for connector in ['ATOMIC-9P', 'M5Stick-HAT-8P', 'M-BUS']:
        profiles = [item for item in definitions if any(port.get('connector') == connector for port in item.get('ports', []))]
        families[connector] = {
            'profiles': len(profiles),
            'withDeclaredDownstreamPort': sum(any(port.get('direction') == 'out' for port in item.get('ports', [])) for item in profiles),
            'ids': [item['id'] for item in profiles],
        }
    model_urls = enabled_models = enabled_ports = 0
    for accessory in accessories:
        url = accessory.get('visual', {}).get('modelUrl')
        if not url:
            continue
        model = json.loads((platform / url.removeprefix('./')).read_bytes())
        model_urls += 1
        approved = [port for port in connector_records(model)
                    if port.get('allowConnections') is True
                    and (port.get('type') or port.get('connectorType')) == 'HY2.0-4P'
                    and sorted(port.get('pinOrder', [])) == ['gnd', 'signal1', 'signal2', 'vcc']
                    and port.get('sourceIds')]
        enabled_models += bool(approved)
        enabled_ports += len(approved)
    return {
        'schemaVersion': 1,
        'scope': 'Declared catalog metadata only. Counts do not certify mating fit, electrical compatibility, automatic attachment or guest execution.',
        'inputSha256': inputs,
        'products': {'allBrands': len(products), 'm5stack': sum(item.get('manufacturer') == 'M5Stack' for item in products),
                     'defaultPickerVisible': sum(item.get('pickerVisible') is not False for item in products),
                     'm5stackDefaultPickerVisible': sum(item.get('manufacturer') == 'M5Stack' and item.get('pickerVisible') is not False for item in products)},
        'accessories': {
            'total': len(accessories),
            'byManufacturer': dict(collections.Counter(item.get('manufacturer', 'DIY') for item in accessories)),
            'byDeclaredSupportStatus': dict(collections.Counter(item['model']['status'] for item in accessories)),
            'withExplicitFamily': sum(bool(item.get('family')) for item in accessories),
            'byDeclaredConnectorType': dict(collections.Counter(item.get('connector', {}).get('type', 'undeclared') for item in accessories)),
            'withManufacturerModelUrl': model_urls,
            'modelsWithExplicitlyEnabledGroveAnchor': enabled_models,
            'explicitlyEnabledGroveAnchorRecords': enabled_ports,
        },
        'officialCollectionMapping': {
            'coveredAccessoryIds': len(collection_covered),
            'byCollection': {key: len(value) for key, value in collections_to_ids.items()},
            'missingAccessoryIds': sorted(identities - collection_covered),
            'counting': 'Distinct accessory IDs per official storefront collection; these are browsing groups, not compatibility declarations.',
        },
        'connectionProfiles': {
            'hostProfiles': len(connections['hosts']),
            'accessoryProfiles': len(definitions),
            'distinctCatalogAccessoriesCovered': len(covered),
            'missingAccessoryIds': sorted(identities - covered),
            'portRecords': len(ports),
            'byDirection': dict(collections.Counter(port.get('direction', 'undeclared') for port in ports)),
            'byConnectorType': dict(collections.Counter(port.get('connector', 'undeclared') for port in ports)),
            'byDeclaredBridgeKind': dict(collections.Counter(item.get('bridge', {}).get('kind', 'none') for item in definitions)),
            'directMatingFamilies': families,
            'counting': 'Profiles can include multiple variants of one catalog accessory. Family counts are exact declared connector strings; aliases and unknowns are not guessed.',
        },
        'designGaps': [
            'Direct-mating profiles above do not declare downstream ports; M-BUS pass-through cannot be inferred from the connector name.',
            'Mechanical mating frames, keying/gender, pair-specific fit evidence and cable endpoint definitions need separate audited data.',
            'Chain topology/direction and direct/cable presentation are separate dimensions.',
            'One valid target is a scene-dependent candidate count, not the number of input ports on an accessory.',
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    value = json.dumps(report(args.root), ensure_ascii=False, indent=2) + '\n'
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(value)
    else:
        print(value, end='')


if __name__ == '__main__':
    main()
