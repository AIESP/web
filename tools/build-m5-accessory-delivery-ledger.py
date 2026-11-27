#!/usr/bin/env python3
"""Reconcile the frozen326-SKU snapshot with explicit scope and delivery plans.

Pass a caller-selected delivery manifest. Model references and source-ready
proposals are evidence states, never full-appearance or simulation acceptance.
"""
import argparse
import collections
import datetime
import hashlib
import json
from pathlib import Path
from m5_accessory_scope import scope_overlays

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def reassessed_sources(plans, root):
    """Source readiness may supersede an old blocker without counting a model."""
    blocked = {row['sku'] for row in plans['geometryBlockers']}
    ready = {}
    for packet in plans.get('sourceReassessments', []):
        skus = packet['skus']
        assert len(skus) == len(set(skus)) and set(skus) <= blocked
        assert packet['state'] == 'source-ready-awaiting-five-target-integration'
        assert packet['newCountWhenIntegrated'] == len(skus)
        evidence = packet['evidence']
        assert len(evidence) == 2
        for item in evidence:
            path = root / item['file']
            assert path.resolve().is_relative_to(root.resolve())
            assert digest(path) == item['sha256'], 'Reassessment source evidence changed'
        report, ports = [read(root / item['file']) for item in evidence]
        assert set(report['skus']) == set(skus) and report['newTargets'] == len(skus)
        models = {row['id']: row['modelSha256'] for row in report['rows']}
        assert len(models) == len(skus) == len(ports['rows'])
        for row in ports['rows']:
            assert models[row['id']] == row['modelSha256']
            assert row['positivePortGeometryProbes'] == row['sameNameOtherInstanceNegativesRejected'] == 13
        for sku in skus:
            assert sku not in ready, 'Duplicate reassessed primary target'
            ready[sku] = {k: v for k, v in packet.items() if k != 'skus'}
    return ready


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--manifest', type=Path, required=True)
    p.add_argument('--published-through', type=int, required=True)
    p.add_argument('--output', type=Path, required=True)
    a = p.parse_args()
    directory = ROOT / 'docs/platform/research'
    queue_path = directory / 'm5-accessory-remaining-queue-20261126.json'
    scope_path = directory / 'm5-accessory-resource-scope-20261126.json'
    plans_path = directory / 'm5-accessory-delivery-source-assignments-20261126.json'
    catalog_path = ROOT / 'web/platform/catalog/accessories.json'
    queue, scope, plans, catalog = map(read, [queue_path, scope_path, plans_path, catalog_path])
    records = {r['sku']: r for r in queue['records']}
    assert len(records) == len(queue['records']) == 326
    functional = set(scope['retainFunctionalResourceSkus'])
    diy = set(scope['newStandaloneModelExcludedSkus'])
    corrections = scope_overlays(ROOT, queue)
    diy |= {item['sku'] for item in corrections}
    targets = ({s for s, r in records.items() if r['category'] == 'electronic-accessory'} | functional) - diy
    controllers = {s for s, r in records.items() if r['category'] == 'controller-or-controller-kit'}
    assert len(targets) == 291 and len(controllers) == 27 and len(diy) == 8
    assert not targets & (controllers | diy)
    current = {}
    for entry in catalog['items']:
        if entry.get('sku') in records and entry.get('visual', {}).get('modelUrl'):
            assert entry['sku'] not in current, entry['sku']
            current[entry['sku']] = entry
    manifest = read(a.manifest)
    batches = manifest['batches']
    published = {}
    published_new_count = 0
    for batch in batches:
        if int(batch['number']) > a.published_through:
            continue
        published_new_count += batch.get('newCount', len(batch['items']))
        for item in batch['items']:
            assert item['sku'] not in published, item['sku']
            published[item['sku']] = dict(delivery=batch['number'], sourceProposal=batch.get('sourceProposal'), rawDiffSha256=batch['sha256'])
    assert len(published) == published_new_count, 'Manifest items must represent unique new SKUs; legacy reviews belong in a separate processed/reviewed list.'
    assigned = {}
    for packet in plans['packets']:
        for sku in packet['skus']:
            assert sku in targets and sku not in assigned, sku
            assigned[sku] = {k: v for k, v in packet.items() if k != 'skus'}
    legacy = set(plans['legacyReview']['skus'])
    assert len(legacy) == 7 and legacy <= targets and legacy <= set(current)
    assert not legacy & (set(published) | set(assigned))
    for sku in plans['functionalResourceSourceWork']['skus']:
        assert sku in functional and sku not in assigned, sku
        assigned[sku] = {k: v for k, v in plans['functionalResourceSourceWork'].items() if k != 'skus'}
    blockers = {r['sku']: r['reason'] for r in plans['geometryBlockers']}
    reassessed = reassessed_sources(plans, ROOT)
    assert len(blockers) == 11 and not (set(blockers) - set(reassessed)) & (set(current) | set(assigned))
    blockers = {sku: reason for sku, reason in blockers.items() if sku not in reassessed}
    original = {s: packet['proposalId'] for packet in queue['electronicModelPackets'] for s in packet['skus']}
    rows = []
    for sku, record in records.items():
        entry = current.get(sku)
        row = dict(sku=sku, name=record['canonicalName'], classification=record['category'], inCurrentTargetScope=sku in targets,
                   currentReferencedModel=bool(entry), originalElectronicProposal=original.get(sku),
                   appearanceCompleteness='not inferred from reference', simulationAcceptance='not inferred from model or source proposal')
        if entry:
            row.update(catalogId=entry['id'], behaviorModel=entry['model']['id'], behaviorStatus=entry['model']['status'])
            row['explicitCompleteness'] = entry.get('completeness', entry.get('visual', {}).get('completeness'))
        if sku in controllers:
            row.update(state='excluded-controller', reason='Controller/category excluded from the accessory target; historical entries retained.')
        elif sku in diy:
            row.update(state='excluded-DIY', reason='Original seven DIY exclusions plus reviewed M033 overlay; original classification and historical entries retained.')
        elif sku in legacy:
            row.update(state=plans['legacyReview']['state'], sourceWork=plans['legacyReview'])
        elif sku in published:
            assert entry, (sku, 'Published target reference missing from current catalog')
            row.update(state='published-new-model-reference', publication=published[sku])
        elif sku in assigned:
            row.update(state=assigned[sku]['state'], sourceWork=assigned[sku])
        elif sku in reassessed:
            row.update(state=reassessed[sku]['state'], sourceWork=reassessed[sku],
                       historicalBlockerRetained=True, excludedAsConsumable=False)
        elif sku in blockers:
            row.update(state='blocked-geometry-source', reason=blockers[sku], excludedAsConsumable=False)
        else:
            raise AssertionError((sku, 'Target has no source work, retained model or documented blocker'))
        rows.append(row)
    states = collections.Counter(r['state'] for r in rows if r['inCurrentTargetScope'])
    assert sum(states.values()) == 291
    totals = dict(baselineTargetSkus=292, targetSkus=291, scopeCorrectionDelta=-1, excludedSkus=35, currentReferencedTargetModels=len(targets & set(current)),
                  publishedNewCatalogSkus=len(published), publishedCurrentTargetNewReferences=len(targets & set(published)),
                  legacyTargetReferencesPendingReview=len(legacy), publishedTargetReferencesIncludingLegacy=len(targets & set(published)) + len(legacy),
                  targetWithoutCurrentReference=len(targets - set(current)), geometrySourceBlockers=len(blockers),
                  historicalGeometrySourceBlockers=len(plans['geometryBlockers']),
                  sourceReassessedAwaitingIntegration=len(set(reassessed) - set(current)), states=dict(states))
    inputs = [queue_path, scope_path, plans_path, catalog_path]
    out = dict(schemaVersion='1', generatedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
               scope='Per-SKU reconciliation: original292 targets become291 after explicit M033 DIY correction;35 exclusions, zero new completion. Frozen326-row snapshot and prior downloads unchanged.',
               publishedThrough=f'{a.published_through:03d}', summary=totals,
               scopeCorrections=corrections,
               inputs=[dict(path=str(x.relative_to(ROOT)), sha256=digest(x)) for x in inputs],
               manifestSha256=digest(a.manifest), skippedSourceProposals=plans['skippedProposals'],
               limitations=['References include explicitly partial previews and unmodeled included functional components; they are not complete-adaptation or simulation counts.',
                            'Ready proposals require main integration checks; active/queued proposals are plans, not completed models.',
                            'Seven legacy products retain their exact existing behavior models while their appearance is reviewed; they add zero new catalog SKUs.',
                            'Source proposal numbers and eventual delivery numbers may differ; real tail counts and newCount/processedCount must remain explicit.'], rows=rows)
    a.output.parent.mkdir(parents=True, exist_ok=True)
    tmp = a.output.with_suffix(a.output.suffix + '.tmp')
    tmp.write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
    tmp.replace(a.output)
    print(json.dumps(totals, ensure_ascii=False))


if __name__ == '__main__':
    main()
