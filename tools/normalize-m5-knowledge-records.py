#!/usr/bin/env python3
"""Normalize a reviewed knowledge manifest without changing hardware claims.

The original JSON values needed to reverse every relocation are retained in the
correction receipt. This does not infer release dates or relax the schema.
"""
import argparse
import copy
import hashlib
import json
import pathlib
import re

from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / 'web/platform/schemas/knowledge.schema.json'
SCHEMA = json.loads(SCHEMA_PATH.read_text())
VALIDATOR = Draft202012Validator(SCHEMA, format_checker=FormatChecker())
ID = re.compile(r'^[a-z0-9][a-z0-9-]{0,100}$')
SOURCE_EXTRAS = {'checkedAt', 'sourceSku', 'commit', 'path', 'relationship',
                 'acquisitionArchiveNameOriginal', 'repoPath', 'transport',
                 'acquisitionSourceIdOriginal', 'acquisitionTitleOriginal'}
TOP_EXTRAS = {'catalogRoles', 'factoryFirmwareSurvey', 'modelCompleteness'}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def compact(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def note(entity, label, value):
    entity['notes'] = (entity.get('notes', '') + ' ' + label + ': ' + compact(value) + '.').strip()


def aliases(ids):
    result = {x: re.sub('[^a-z0-9-]', '-', x.lower()) for x in ids if not ID.fullmatch(x)}
    normalized = [result.get(x, x) for x in ids]
    if len(set(normalized)) != len(normalized) or any(not ID.fullmatch(x) for x in normalized):
        raise ValueError('Knowledge ID normalization collision or invalid result')
    return result


def source_refs(value, mapping):
    """Rewrite active references; documented values and archived notes stay exact."""
    if isinstance(value, list):
        return [source_refs(x, mapping) for x in value]
    if not isinstance(value, dict):
        return value
    out = {}
    for key, item in value.items():
        if key in ('sourceIds', 'summarySourceIds') and isinstance(item, list):
            out[key] = [mapping.get(x, x) for x in item]
        elif key in ('sourceId', 'discoveredFrom') and isinstance(item, str):
            out[key] = mapping.get(item, item)
        elif key in ('value', 'notes'):
            out[key] = copy.deepcopy(item)
        else:
            out[key] = source_refs(item, mapping)
    return out


def validate_references(record):
    sources = {s['id']: s for s in record['sources']}
    refs = [record['summarySourceIds']] + [x['sourceIds'] for x in record['facts'] + record['unknowns'] + record['revisions']]
    for ids in refs:
        if any(x not in sources for x in ids):
            raise ValueError('Dangling active source reference')
    for source in sources.values():
        if 'discoveredFrom' in source and source['discoveredFrom'] not in sources:
            raise ValueError('Dangling discovery source reference')
    for asset in record['assets']:
        if asset['sourceId'] not in sources or asset['url'] != sources[asset['sourceId']]['url']:
            raise ValueError('Asset does not identify its recorded source')
    for fact in record['facts']:
        if fact['basis'] != 'unknown' and not any(sources[x]['status'] == 'fetched' for x in fact['sourceIds']):
            raise ValueError('Fact has no fetched source')


def normalize(original):
    j = copy.deepcopy(original)
    log = {'sourceIdMap': aliases([s['id'] for s in j['sources']]),
           'factIdMap': aliases([f['id'] for f in j['facts'] + j['unknowns']]),
           'sourceMetadata': [], 'factMetadata': [], 'topMetadata': {},
           'originalRevisions': copy.deepcopy(j['revisions']),
           'originalCollectionNotes': copy.deepcopy(j.get('collectionNotes')),
           'hadCollectionNotes': 'collectionNotes' in j, 'addedObservationFactIds': []}
    j.setdefault('collectionNotes', [])
    allowed = set(SCHEMA['$defs']['source']['properties'])
    for source in j['sources']:
        extra = {k: source[k] for k in sorted(source.keys() - allowed)}
        if not set(extra) <= SOURCE_EXTRAS:
            raise ValueError('Unreviewed source metadata: ' + repr(set(extra) - SOURCE_EXTRAS))
        if extra:
            log['sourceMetadata'].append({'id': source['id'], 'fields': extra,
                                         'hadNotes': 'notes' in source, 'notes': source.get('notes')})
            for key in extra:
                del source[key]
            note(source, 'Source acquisition metadata retained verbatim', extra)
    for fact in j['facts'] + j['unknowns']:
        extra = {k: fact[k] for k in sorted(fact.keys() - set(SCHEMA['$defs']['fact']['properties']))}
        if not set(extra) <= {'hex'}:
            raise ValueError('Unreviewed fact metadata: ' + repr(extra))
        if extra:
            log['factMetadata'].append({'id': fact['id'], 'fields': extra,
                                       'hadNotes': 'notes' in fact, 'notes': fact.get('notes')})
            for key in extra:
                del fact[key]
            note(fact, 'Source fact metadata retained verbatim', extra)
    extra = {k: j[k] for k in sorted(j.keys() - set(SCHEMA['properties']))}
    if not set(extra) <= TOP_EXTRAS:
        raise ValueError('Unreviewed top-level metadata: ' + repr(set(extra) - TOP_EXTRAS))
    if extra:
        log['topMetadata'] = copy.deepcopy(extra)
        for key in extra:
            del j[key]
        j['collectionNotes'].append('Record metadata retained verbatim: ' + compact(extra) + '.')
    dated = []
    fact_ids = {f['id'] for f in j['facts'] + j['unknowns']}
    for revision in j['revisions']:
        if all(k in revision for k in ('releaseDate', 'basis', 'changes')):
            dated.append(revision)
            continue
        if 'releaseDate' in revision:
            raise ValueError('A partially specified dated release needs individual review')
        fid = 'source-observation-' + revision['id']
        if fid in fact_ids or not ID.fullmatch(fid):
            raise ValueError('Invalid or colliding source observation ID')
        fact_ids.add(fid)
        j['facts'].append({'id': fid, 'label': 'Source discrepancy; hardware release date unknown',
                          'value': copy.deepcopy(revision), 'basis': 'official',
                          'sourceIds': copy.deepcopy(revision['sourceIds']),
                          'notes': 'Undated source observation retained verbatim. This is not a dated hardware release; source retrieval dates have not been substituted for release dates.'})
        log['addedObservationFactIds'].append(fid)
    j['revisions'] = dated
    if log['sourceIdMap'] or log['factIdMap']:
        j['collectionNotes'].append('Knowledge ID aliases retained verbatim; model-plan and original HTTP receipt IDs are unchanged: ' + compact({k: log[k] for k in ('sourceIdMap', 'factIdMap')}) + '.')
    j = source_refs(j, log['sourceIdMap'])
    for source in j['sources']:
        source['id'] = log['sourceIdMap'].get(source['id'], source['id'])
    for fact in j['facts'] + j['unknowns']:
        fact['id'] = log['factIdMap'].get(fact['id'], fact['id'])
    VALIDATOR.validate(j)
    validate_references(j)
    if restore(j, log) != original:
        raise AssertionError('Normalization lost original JSON information')
    # Independently check hardware values, uncertainty and original acquisition receipts.
    for before, after in zip(original['facts'] + original['unknowns'], j['facts'][:len(original['facts'])] + j['unknowns']):
        for key in ('value', 'basis', 'label', 'method', 'uncertainty', 'unit'):
            if before.get(key) != after.get(key):
                raise AssertionError('Hardware claim changed: ' + key)
    for before, after in zip(original['sources'], j['sources']):
        for key in allowed - {'notes', 'id', 'discoveredFrom'}:
            if before.get(key) != after.get(key):
                raise AssertionError('Acquisition field changed: ' + key)
    for key in ('title', 'summary', 'updatedAt', 'hardwareRevision'):
        if j[key] != original[key]:
            raise AssertionError('Record identity/review time changed: ' + key)
    return j, log


def restore(normalized, log):
    j = source_refs(copy.deepcopy(normalized), {v: k for k, v in log['sourceIdMap'].items()})
    inv_fact = {v: k for k, v in log['factIdMap'].items()}
    for source in j['sources']:
        source['id'] = {v: k for k, v in log['sourceIdMap'].items()}.get(source['id'], source['id'])
    for fact in j['facts'] + j['unknowns']:
        fact['id'] = inv_fact.get(fact['id'], fact['id'])
    j['facts'] = [f for f in j['facts'] if f['id'] not in log['addedObservationFactIds']]
    for entries, changes in ((j['sources'], log['sourceMetadata']), (j['facts'] + j['unknowns'], log['factMetadata'])):
        by_id = {x['id']: x for x in entries}
        for change in changes:
            item = by_id[change['id']]
            item.update(copy.deepcopy(change['fields']))
            if change['hadNotes']:
                item['notes'] = change['notes']
            else:
                item.pop('notes', None)
    j.update(copy.deepcopy(log['topMetadata']))
    j['revisions'] = copy.deepcopy(log['originalRevisions'])
    if log['hadCollectionNotes']:
        j['collectionNotes'] = copy.deepcopy(log['originalCollectionNotes'])
    else:
        j.pop('collectionNotes', None)
    return j


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', required=True, type=pathlib.Path)
    parser.add_argument('--receipt', required=True, type=pathlib.Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    receipt = {'schemaVersion': 1, 'baselineCommit': manifest['baselineCommit'],
               'schemaSha256': digest(SCHEMA_PATH.read_bytes()), 'schemaUnchanged': True,
               'scope': manifest['scope'], 'records': [], 'geometryAndRuntimeFilesChanged': False}
    pending = []
    for entry in manifest['files']:
        path = ROOT / entry['path']
        raw = path.read_bytes()
        if digest(raw) != entry['sha256']:
            raise ValueError('Reviewed input hash changed: ' + entry['path'])
        original = json.loads(raw)
        errors = list(VALIDATOR.iter_errors(original))
        normalized, log = normalize(original)
        if normalize(normalized)[0] != normalized:
            raise AssertionError('Normalization is not idempotent')
        data = (json.dumps(normalized, ensure_ascii=False, indent=2) + '\n').encode()
        receipt['records'].append({'path': entry['path'], 'beforeSha256': digest(raw),
                                   'afterSha256': digest(data), 'beforeStrictErrors': len(errors),
                                   'afterStrictErrors': 0, 'logicalRoundTrip': True,
                                   'hardwareValuesAndNullsUnchanged': True,
                                   'originalAcquisitionFieldsUnchanged': True, **log})
        pending.append((path, data))
        evidence = ROOT / 'docs/platform/evidence' / original['catalogId'] / 'knowledge-assets.json'
        if evidence.is_file():
            old = json.loads(evidence.read_text())
            old['knowledgeSha256'] = digest(data)
            old['knowledgeSchemaCorrection'] = {'receipt': 'docs/platform/evidence/m5-accessory-knowledge-schema-correction-20261126.json', 'originalKnowledgeSha256': digest(raw), 'normalizedKnowledgeSha256': digest(data), 'schemaSha256': receipt['schemaSha256'], 'modelSourceAndCpuUnchanged': True}
            pending.append((evidence, (json.dumps(old, ensure_ascii=False, indent=2) + '\n').encode()))
    receipt['beforeStrictErrors'] = sum(r['beforeStrictErrors'] for r in receipt['records'])
    receipt['afterStrictErrors'] = 0
    if args.write:
        for path, data in pending:
            path.write_bytes(data)
        args.receipt.parent.mkdir(parents=True, exist_ok=True)
        args.receipt.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'records': len(receipt['records']), 'beforeStrictErrors': receipt['beforeStrictErrors'], 'afterStrictErrors': 0, 'write': args.write}))


if __name__ == '__main__':
    main()
