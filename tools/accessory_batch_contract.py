"""Bounded delivery accounting: new catalog identities and processed targets differ."""
import copy


def require(condition, message):
    if not condition:
        raise ValueError(message)


def identities(rows, label):
    require(isinstance(rows, list), f'{label} must be a list')
    require(all(isinstance(row, dict) and all(isinstance(row.get(key), str) and
            0 < len(row[key]) <= 160 for key in ('id', 'sku')) for row in rows),
            f'{label} needs explicit id and sku strings')
    ids, skus = {row['id'] for row in rows}, {row['sku'] for row in rows}
    require(len(ids) == len(skus) == len(rows), f'{label} repeats an identity or SKU')
    return ids, skus


def partition_batch(payload, *, tail_batch=False):
    require(type(tail_batch) is bool, 'Tail declaration must be boolean')
    require(isinstance(payload, (dict, list)), 'Batch must be an object or legacy entry list')
    explicit = isinstance(payload, dict) and 'processedItems' in payload
    items = payload.get('items') if isinstance(payload, dict) else payload
    new_ids, _ = identities(items, 'New items')
    processed = payload['processedItems'] if explicit else items
    processed_ids, _ = identities(processed, 'Processed items')
    require(1 <= len(processed) < 5 if tail_batch else len(processed) == 5,
            'A regular batch needs five processed targets; an explicit final tail needs one to four')
    require(len(items) <= len(processed) and new_ids <= processed_ids,
            'Every new item must be a processed target')
    by_id = {row['id']: row for row in processed}
    require(all(by_id[row['id']]['sku'] == row['sku'] for row in items),
            'New and processed SKU identities differ')
    if isinstance(payload, dict):
        require('tailBatch' not in payload or type(payload['tailBatch']) is bool and payload['tailBatch'] == tail_batch,
                'Tail declaration disagrees with the explicit final-tail mode')
        for key, expected in [('newCount', len(items)), ('processedCount', len(processed))]:
            require(key not in payload or type(payload[key]) is int and payload[key] == expected,
                    f'{key} disagrees with the actual identity lists')
    return items, processed


def behavior_signature(entry):
    model = copy.deepcopy(entry.get('model'))
    if isinstance(model, dict):
        model.pop('completeness', None)
    return dict(model=model, parameters=entry.get('parameters'), connector=entry.get('connector'),
                knowledgeUrl=entry.get('knowledgeUrl'))


def validate_catalog_transition(before, after, payload, *, tail_batch=False, target_skus=None):
    items, processed = partition_batch(payload, tail_batch=tail_batch)
    new_ids, new_skus = identities(items, 'New items')
    old = {row['id']: row for row in before}
    current = {row['id']: row for row in after}
    require(len(old) == len(before) and len(current) == len(after), 'Catalog identity is duplicated')
    require(not new_ids & old.keys() and not new_skus & {
            row.get('sku') for row in before if row.get('manufacturer') == 'M5Stack'},
            'Existing identities or SKUs cannot count as new')
    require(set(current) - set(old) == new_ids and old.keys() <= current.keys(),
            'Catalog additions must be exactly the new items; historical entries must remain')
    for row in processed:
        entry = current.get(row['id'])
        require(entry is not None and entry.get('sku') == row['sku'] and
                entry.get('manufacturer') == 'M5Stack', 'Processed target differs from the M5Stack catalog')
        require(target_skus is None or row['sku'] in target_skus,
                'Processed target is outside the current delivery scope')
        if row['id'] not in new_ids:
            previous = old.get(row['id'])
            require(previous is not None and previous.get('sku') == row['sku'] and
                    previous.get('manufacturer') == 'M5Stack', 'A reviewed target must already exist with this SKU')
            require(behavior_signature(previous) == behavior_signature(entry),
                    'Visual review cannot change the existing model behavior, parameters, connector or knowledge identity')
    return items, processed
