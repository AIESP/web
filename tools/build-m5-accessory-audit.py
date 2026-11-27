#!/usr/bin/env python3
"""Build the browser inventory from retained, source-identified audit snapshots.

Keyword candidates never become electrical interface declarations. Re-running
this script after a five-item batch updates catalog matches without refetching
or inventing source timestamps.
"""
import datetime
import json
from pathlib import Path
from m5_protocol_facts import corrected_interface_facts, validate_protocol_overlay
from m5_protocol_facets import protocol_facets, communication_note
from m5_accessory_inventory import audit_additions, current_inventory

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'docs/platform/research'
PLATFORM = ROOT / 'web/platform'


def load(path):
    return json.loads(path.read_text())


def matches(skus, catalogs):
    return [(kind, item) for kind, items in catalogs.items() for item in items
            if item.get('manufacturer') == 'M5Stack' and item.get('sku') in skus]


def main():
    unit = load(BASE / 'm5-accessories-20261126-unit.json')
    expansions = load(BASE / 'm5-accessories-20261126-expansions.json')
    official = load(PLATFORM / 'catalog/accessory-official-pinmaps.json')
    corrections = {item['storefrontSku']: item for item in load(BASE / 'm5-accessory-source-identity-overlays-20261126.json')['items']}
    queue = load(BASE / 'm5-accessory-remaining-queue-20261126.json')
    protocol_overlay = load(BASE / 'm5-accessory-protocol-fact-overlays-20261126.json')
    validate_protocol_overlay(protocol_overlay, (BASE / 'm5-accessories-20261126-unit.json').read_bytes(),
                              (BASE / 'm5-accessory-remaining-queue-20261126.json').read_bytes())
    records, inventory = current_inventory(ROOT, queue)
    added, _ = audit_additions(ROOT, queue)
    sku_categories = {item['sku']: item['category'] for item in records}
    catalogs = {kind: load(PLATFORM / 'catalog' / f'{kind}.json')['items']
                for kind in ('products', 'accessories')}
    listings = []
    for item in unit['items'] + expansions['records'] + added:
        identity_reviews = [corrections[sku] for sku in item['skus'] if sku in corrections]
        found = matches(item['skus'], catalogs)
        visual = [entry for kind, entry in found if kind == 'accessories' and entry.get('visual', {}).get('modelUrl')]
        behavioral = [entry for kind, entry in found if kind == 'accessories' and entry.get('model', {}).get('status') in ('partial', 'verified', 'logical-input')]
        support = 'partial-behavior' if behavioral else '3d-only' if visual else 'controller-listed' if found else 'not-adapted'
        communication = item.get('documentedCommunicationSpecifications') or item.get('confirmedProtocols') or []
        protocols = []
        interface_facts, protocol_reviews = corrected_interface_facts(item, protocol_overlay)
        protocols += [fact['protocol'] for fact in interface_facts]
        if item.get('externalHostProtocol'):
            protocol = item['externalHostProtocol']
            value = protocol if isinstance(protocol, str) else protocol.get('protocol', protocol.get('value'))
            if value:
                protocols.append(str(value))
        # Extracted interface text is evidence for review; never create GPIO,
        # voltage ranges or an executable route from these strings.
        role = item.get('role') or item.get('roleAnalysis', {}).get('primaryRole') or item.get('classification') or 'requires-role-review'
        if isinstance(role, dict):
            role = role.get('kind', 'requires-role-review')
        notes = item.get('conflicts', []) + item.get('unknowns', [])
        notes = [v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) for v in notes]
        raw_note = communication_note(communication)
        if raw_note:
            notes.append(raw_note)
        if protocol_reviews:
            notes.insert(0, '协议提取误标已纠正：英文can描述I2C地址可修改，不是CAN总线依据；原始来源与其他接口事实保留。')
        connectors = [item['connectorFamily']] if item.get('connectorFamily') else item.get('electrical', {}).get('mentionedConnectors', [])
        docs_url = item.get('docsUrl') or item.get('documentationUrl')
        sources = item['sources']
        simulation_plan = item.get('simulationPlan') or item.get('proposedRouting')
        if identity_reviews:
            # Historical receipts remain in the overlay. Facts extracted from
            # the sibling SKU must not survive as current interface evidence.
            protocols, connectors, sources, communication = [], [], [], []
            if raw_note:
                notes.remove(raw_note)
            for review in identity_reviews:
                exact = review['replacementSource']
                sources.append(exact)
                docs_url = exact['url']
                pins = review['correctedFacts'].get('grovePinTable', {})
                if pins.get('yellow') == 'SDA' and pins.get('white') == 'SCL':
                    protocols.append('I2C')
                    connectors.append('HY2.0-4P/Grove')
                notes.append(f"SKU 来源错链已纠正：{review['storefrontSku']} 原文档为 {review['observedDocSku']}；旧来源事实不继承，精确型号事实范围见 sourceIdentityCorrections。")
            simulation_plan = 'Exact-SKU source correction only; historical sibling-SKU electrical/model facts are blocked. Model and guest behavior require separate acceptance.'
        listings.append({
            'id': 'm5-shop-' + item['handle'],
            'handle': item['handle'], 'title': item['title'], 'skus': item['skus'],
            'collection': item['collections'][0],
            'docsUrl': docs_url,
            'productUrl': item.get('productUrl') or item.get('storeUrl'),
            'protocols': protocol_facets(protocols, communication) or ['待核对'],
            'sourceCommunicationSpecifications': communication,
            'connectors': list(dict.fromkeys(connectors)),
            'classification': role,
            'skuCategories': list(dict.fromkeys(sku_categories[sku] for sku in item['skus'])),
            'catalogIds': [entry['id'] for kind, entry in found],
            'support': support, 'notes': notes,
            'sources': sources,
            'simulationPlan': simulation_plan,
            **({'sourceIdentityCorrections': identity_reviews} if identity_reviews else {}),
            **({'protocolFactCorrections': protocol_reviews} if protocol_reviews else {}),
            'officialPinMaps': [dict(sku=sku, dataset=dataset, **data['skuRecords'][sku])
                                for sku in item['skus'] for dataset, data in official['normalized'].items()
                                if sku in data.get('skuRecords', {})],
            'officialIncompatibilities': [pair for pair in official['explicitIncompatiblePairs'] if pair['layerSku'] in item['skus'] or pair['hostSku'] in item['skus']],
            'compatibilitySourceUrl': 'https://docs.m5stack.com/en/compatible_stack',
            'repositoryAuditPath': inventory['file'] if item in added else 'docs/platform/research/m5-accessories-20261126-' + ('unit' if item['collections'][0] == 'unit' else 'expansions') + '.json',
        })
    assert len(listings) == len({v['handle'] for v in listings}) == inventory['currentListings']
    collections = [{'id': name, 'count': sum(item['collection'] == name for item in listings)}
                   for name in ('unit', 'for-stick', 'for-stack', 'for-atom', 'for-chain')]
    output = {
        'schemaVersion': '1',
        'generatedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'scope': f"{inventory['currentListings']} official storefront listings including an explicit additive inventory delta; not a claim that all are accessories or simulated",
        'uniqueSkuCount': len(records), 'inventoryDelta': inventory,
        'skuCategoryCounts': {key: sum(r['category'] == key for r in records) for key in queue['summary']['categoryCounts']},
        'collections': collections, 'listings': listings,
    }
    path = PLATFORM / 'catalog/accessory-audit.json'
    path.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    print(f'{len(listings)} listings; {sum(bool(v["catalogIds"]) for v in listings)} with exact SKU identities in the current catalogs')


if __name__ == '__main__':
    main()
