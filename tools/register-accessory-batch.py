#!/usr/bin/env python3
"""Register a batch of five processed accessory targets after assets are committed.

Usage: python tools/register-accessory-batch.py 002 /path/to/reviewed-entries.json
Does not fetch sources, enable peripherals or change existing identities.
"""
import argparse
import datetime
import json
import subprocess
from pathlib import Path
from m5_accessory_knowledge import normalize_knowledge
from accessory_batch_contract import partition_batch, validate_catalog_transition

ROOT = Path(__file__).resolve().parents[1]
PLATFORM = ROOT / 'web/platform'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('batch')
    parser.add_argument('entries', type=Path)
    parser.add_argument('--tail-batch', action='store_true', help='Explicit final one-to-four processed targets')
    args = parser.parse_args()
    payload = json.loads(args.entries.read_text())
    if not args.batch.isdigit():
        parser.error('Batch number must be numeric.')
    path = PLATFORM / 'catalog/accessories.json'
    catalog = json.loads(path.read_text())
    try:
        entries, processed = partition_batch(payload, tail_batch=args.tail_batch)
        validate_catalog_transition(catalog['items'], catalog['items'] + entries, payload,
                                    tail_batch=args.tail_batch)
    except ValueError as error:
        parser.error(str(error))
    by_id = {entry['id']: entry for entry in catalog['items'] + entries}
    index_path = PLATFORM / 'knowledge/index.json'
    index = json.loads(index_path.read_text())
    knowledge = []
    pending_records = {}
    for entry in entries:
        if entry['model']['status'] != 'visual-only':
            parser.error('This registrar accepts reviewed visual-only batches; behavioral changes require individual review.')
    for target in processed:
        entry = by_id[target['id']]
        url = entry['knowledgeUrl']
        if url != './knowledge/' + entry['id'] + '.json':
            parser.error('Knowledge identity does not match the processed accessory.')
        record = json.loads((PLATFORM / url.removeprefix('./')).read_text())
        if record['id'] != entry['id'] or record['catalogId'] != entry['id'] or record['kind'] != 'accessory':
            parser.error('Knowledge is not an accessory with the same identity.')
        if normalize_knowledge(record, datetime.datetime.now(datetime.timezone.utc)):
            pending_records[PLATFORM / url.removeprefix('./')] = record
        knowledge.append(dict(id=record['id'], kind=record['kind'], catalogId=record['catalogId'],
                              name=record['title'], url='./' + record['id'] + '.json', updatedAt=record['updatedAt']))
    catalog['items'].extend(entries)
    catalog['revision'] = '2026-11-26-m5-accessories-batch' + args.batch.zfill(3)
    refreshed = {record['catalogId']: record for record in knowledge}
    index['entries'] = [refreshed.pop(record.get('catalogId'), record) for record in index['entries']]
    index['entries'].extend(refreshed.values())
    index['updatedAt'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    for record_path, record in pending_records.items():
        record_path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
    path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + '\n')
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n')
    for name in ('build-m5-accessory-audit.py', 'build-m5-accessory-connections.py', 'build-m5-accessory-progress.py'):
        subprocess.run(['python', str(ROOT / 'tools' / name)], cwd=ROOT, check=True)
    print(f'Processed {len(processed)} accessory targets; registered {len(entries)} new visual-only entries; guest routes unchanged.')


if __name__ == '__main__':
    main()
