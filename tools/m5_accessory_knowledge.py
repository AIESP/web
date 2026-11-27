"""Canonical knowledge timestamps without losing original acquisition precision."""
from datetime import datetime, timezone


def timestamp(value):
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        raise ValueError('Knowledge receipts require an explicit timezone.')
    return parsed.astimezone(timezone.utc)


def normalize_knowledge(record, now):
    changed = False
    latest = None
    for source in record['sources']:
        if source['status'] != 'fetched':
            continue
        original = source['fetchedAt']
        acquired = timestamp(original)
        latest = max(latest, acquired) if latest else acquired
        canonical = acquired.strftime('%Y-%m-%dT%H:%M:%SZ')
        if canonical != original:
            source.setdefault('acquisitionTimestampOriginal', original)
            source['fetchedAt'] = canonical
            changed = True
    if latest and latest > now:
        raise ValueError('A source acquisition receipt is in the future; review it rather than inventing an edit time.')
    updated = timestamp(record['updatedAt'])
    if changed or updated.strftime('%Y-%m-%dT%H:%M:%SZ') != record['updatedAt'] or latest and updated < latest:
        record['updatedAt'] = now.strftime('%Y-%m-%dT%H:%M:%SZ')
        changed = True
    return changed
