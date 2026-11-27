#!/usr/bin/env python3
"""Current catalog coverage over the frozen, exact-SKU classification audit.

A model file and a declared support label are reported independently. Neither
is promoted to a firmware, protocol, electrical or hardware verification claim.
"""
import datetime
import json
from collections import Counter
from pathlib import Path
from m5_accessory_scope import scope_overlays
from m5_accessory_inventory import current_inventory

ROOT = Path(__file__).resolve().parents[1]
PLATFORM = ROOT / 'web/platform'


def read(path):
    return json.loads(path.read_text())


def main():
    queue = read(ROOT / 'docs/platform/research/m5-accessory-remaining-queue-20261126.json')
    scope_path = 'docs/platform/research/m5-accessory-resource-scope-20261126.json'
    scope = read(ROOT / scope_path)
    functional_resources = set(scope['retainFunctionalResourceSkus'])
    excluded_diy = set(scope['newStandaloneModelExcludedSkus'])
    resource_skus = {r['sku'] for r in queue['records'] if r['category'] == 'cable-or-adapter-resource'}
    assert not functional_resources & excluded_diy
    assert functional_resources | excluded_diy == resource_skus, 'Every classified resource needs an explicit current scope decision'
    corrections = scope_overlays(ROOT, queue)
    records, inventory = current_inventory(ROOT, queue)
    excluded_diy |= {item['sku'] for item in corrections}
    catalogs = {kind: read(PLATFORM / 'catalog' / (kind + '.json'))['items'] for kind in ('accessories', 'products')}
    rows = []
    for record in records:
        references = []
        for kind, entries in catalogs.items():
            for entry in entries:
                if entry.get('manufacturer') != 'M5Stack' or entry.get('sku') != record['sku']:
                    continue
                url = entry.get('visual', {}).get('modelUrl') if kind == 'accessories' else entry.get('model', {}).get('url')
                present = bool(url and url.startswith('./assets/') and '..' not in url.split('/') and (PLATFORM / url[2:]).is_file())
                references.append({'kind': kind, 'id': entry['id'], 'modelUrl': url, 'referencedModelExists': present,
                                   'declaredModelStatus': entry.get('model', {}).get('status', 'unknown')})
        decision = ('excluded-standalone-diy' if record['sku'] in excluded_diy else
                    'target-electronic-accessory' if record['category'] == 'electronic-accessory' else
                    'target-functional-resource' if record['sku'] in functional_resources else
                    'excluded-controller' if record['category'] == 'controller-or-controller-kit' else None)
        assert decision is not None, 'Unknown classification must receive an explicit scope decision'
        rows.append({'sku': record['sku'], 'name': record['canonicalName'], 'category': record['category'],
                     'scopeDecision': decision, 'inCurrentTarget': decision.startswith('target-'),
                     'catalogReferences': references, 'hasReferencedModel': any(r['referencedModelExists'] for r in references)})
    assert len(rows) == len({r['sku'] for r in rows}) == inventory['currentSkus']
    counts = Counter(r['category'] for r in rows)
    categories = {category: {'skus': total, 'withReferencedModel': sum(r['hasReferencedModel'] for r in rows if r['category'] == category)}
                  for category, total in counts.items()}
    for value in categories.values():
        value['withoutReferencedModel'] = value['skus'] - value['withReferencedModel']
    target = [r for r in rows if r['inCurrentTarget']]
    excluded = [r for r in rows if not r['inCurrentTarget']]
    current_scope = {
        'source': scope_path, 'reviewedAt': scope['reviewedAt'],
        'baselineTargetSkus': 292, 'scopeCorrections': corrections, 'inventoryDelta': inventory,
        'targetSkus': len(target), 'targetWithReferencedModel': sum(r['hasReferencedModel'] for r in target),
        'targetWithoutReferencedModel': sum(not r['hasReferencedModel'] for r in target),
        'targetElectronicAccessorySkus': sum(r['scopeDecision'] == 'target-electronic-accessory' for r in rows),
        'targetFunctionalResourceSkus': sorted(functional_resources),
        'excludedSkus': len(excluded), 'excludedStandaloneDiySkus': sorted(excluded_diy),
        'excludedControllerSkus': [r['sku'] for r in excluded if r['scopeDecision'] == 'excluded-controller'],
        'retainedHistoricalExcludedModelSkus': [r['sku'] for r in excluded if r['hasReferencedModel']],
        'notIndependentlyCataloged': scope['includedItemsNotIndependentlyCataloged'],
        'limitations': ['Target model presence is a geometry/knowledge coverage measure, not completed electrical or firmware simulation.',
                        'Excluded historical models remain in the catalog and frozen inventory counts; they do not count toward the current target.',
                        'LED strips remain functional output accessories; missing geometric evidence blocks adaptation rather than excluding them as consumables.']}
    result = {'schemaVersion': '1', 'generatedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
              'classificationSource': 'docs/platform/research/m5-accessory-remaining-queue-20261126.json',
              'classificationSnapshotAt': queue['generatedAt'], 'inventoryDelta': inventory, 'uniqueSkus': len(rows), 'categories': categories,
              'accessoryCatalogEntries': len(catalogs['accessories']), 'currentDeliveryScope': current_scope, 'rows': rows,
              'limitations': ['Presence of a local referenced model is not appearance acceptance or firmware compatibility.',
                              'Declared model status is copied from the exact catalog entry, not inferred from brand, SKU family or connector.',
                              'Protocol support remains limited to independently implemented and verified host/route combinations.',
                              'The source classification and its original model-coverage snapshot remain unchanged.']}
    out = PLATFORM / 'catalog/accessory-progress.json'
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'uniqueSkus': len(rows), 'categories': categories, 'catalogEntries': len(catalogs['accessories']),
                      'targetSkus': len(target), 'targetWithReferencedModel': current_scope['targetWithReferencedModel'],
                      'excludedSkus': len(excluded)}))


if __name__ == '__main__':
    main()
