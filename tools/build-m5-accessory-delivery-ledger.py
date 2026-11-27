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
from m5_accessory_inventory import current_inventory

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def source_owner_overlays(root):
    """Ownership can change without promoting blocked source work to ready."""
    path = root / 'docs/platform/research/m5-accessory-source-owner-overlays-20261127.json'
    overlay = read(path)
    expected = ['docs/platform/research/m5-accessory-remaining-queue-20261126.json',
                'docs/platform/research/m5-accessory-delivery-source-assignments-20261126.json']
    assert [item['file'] for item in overlay['inputs']] == expected
    for item in overlay['inputs']:
        assert digest(root / item['file']) == item['sha256'], 'Source owner baseline changed'
    rows = overlay['rows']
    owners = {**dict.fromkeys(['A024-B', 'A024-C', 'A024-D'], 'inventory_expansions'),
              **dict.fromkeys(['A098', 'A090-V12', 'A134-V2', 'A133-B', 'A114'], 'models_batch1')}
    assert len(rows) == len(owners) and {row['sku'] for row in rows} == set(owners)
    assert all(row == dict(sku=row['sku'], owner=owners[row['sku']],
                           stateUnchanged=True, excludedAsConsumable=False) for row in rows)
    return {row['sku']: row['owner'] for row in rows}, path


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
    p.add_argument('--recovery-availability', type=Path, help='Explicit current workpacket availability overlay; defaults to the reviewed recovery record')
    a = p.parse_args()
    directory = ROOT / 'docs/platform/research'
    queue_path = directory / 'm5-accessory-remaining-queue-20261126.json'
    scope_path = directory / 'm5-accessory-resource-scope-20261126.json'
    plans_path = directory / 'm5-accessory-delivery-source-assignments-20261126.json'
    catalog_path = ROOT / 'web/platform/catalog/accessories.json'
    queue, scope, plans, catalog = map(read, [queue_path, scope_path, plans_path, catalog_path])
    current_records, inventory = current_inventory(ROOT, queue)
    records = {r['sku']: r for r in current_records}
    source_owners, owner_path = source_owner_overlays(ROOT)
    assert len(records) == inventory['currentSkus']
    functional = set(scope['retainFunctionalResourceSkus'])
    diy = set(scope['newStandaloneModelExcludedSkus'])
    corrections = scope_overlays(ROOT, queue)
    diy |= {item['sku'] for item in corrections}
    targets = ({s for s, r in records.items() if r['category'] == 'electronic-accessory'} | functional) - diy
    controllers = {s for s, r in records.items() if r['category'] == 'controller-or-controller-kit'}
    assert len(targets) == inventory['currentTargets'] and len(controllers) == 27 and len(diy) == 8
    assert not targets & (controllers | diy)
    current = {}
    for entry in catalog['items']:
        if entry.get('sku') in records and entry.get('visual', {}).get('modelUrl'):
            assert entry['sku'] not in current, entry['sku']
            current[entry['sku']] = entry
    manifest = read(a.manifest)
    batches = manifest['batches']
    published = {}
    processed = {}
    published_new_count = 0
    for batch in batches:
        if int(batch['number']) > a.published_through:
            continue
        published_new_count += batch.get('newCount', len(batch['items']))
        for item in batch.get('processedItems', batch['items']):
            assert item['sku'] not in processed, 'A primary target cannot count twice'
            processed[item['sku']] = dict(delivery=batch['number'], sourceProposal=item.get('sourceProposal', batch.get('sourceProposal')), rawDiffSha256=batch['sha256'])
        for item in batch['items']:
            assert item['sku'] not in published, item['sku']
            published[item['sku']] = dict(delivery=batch['number'], sourceProposal=item.get('sourceProposal', batch.get('sourceProposal')), rawDiffSha256=batch['sha256'])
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
    blockers = {sku: reason for sku, reason in blockers.items() if sku not in reassessed}
    recovery_path = a.recovery_availability or directory / 'm5-accessory-recovery-availability-20261127.json'
    availability = {}
    if recovery_path.is_file():
        recovery = read(recovery_path)
        through = int(recovery['basedOnPublishedThrough'])
        assert through <= a.published_through and batches[through - 1]['tree'] == recovery['basedOnPublishedTree']
        for item in recovery['rows']:
            sku = item['sku']
            assert sku in targets and sku not in availability, 'Invalid recovery target identity'
            state = item['availability']
            assert state in {'historical-unavailable-after-restart', 'historical-audit-delta-unavailable-after-restart',
                             'active-source-work', 'stage0-recovery-specification-checkpointed',
                             'source-ready-awaiting-integration', 'prepared-source-reference-pending-publication'}
            if state in {'source-ready-awaiting-integration', 'prepared-source-reference-pending-publication'}:
                assert item.get('actualNewBytesVerified') is True, 'Historical SHA alone cannot establish current readiness'
                evidence = item['freshEvidence']
                evidence_path = ROOT / evidence['file']
                assert evidence_path.resolve().is_relative_to(ROOT.resolve())
                assert digest(evidence_path) == evidence['sha256'], 'Fresh workpacket evidence changed'
            availability[sku] = item
    assert len(plans['geometryBlockers']) == 11 and not (set(blockers) - set(availability)) & (set(current) | set(assigned))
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
        elif sku in legacy and sku in processed:
            row.update(state='published-legacy-model-review', publication=processed[sku], newCatalogIdentity=False)
        elif sku in legacy:
            row.update(state=plans['legacyReview']['state'], sourceWork=plans['legacyReview'])
        elif sku in published:
            assert entry, (sku, 'Published target reference missing from current catalog')
            row.update(state='published-new-model-reference', publication=published[sku])
        elif sku in assigned:
            row.update(state=assigned[sku]['state'], sourceWork=assigned[sku])
        elif sku in inventory['addedSkus']:
            row.update(state=record['sourceWork']['state'], sourceWork=record['sourceWork'], inventoryAddition=inventory['file'])
        elif sku in reassessed:
            row.update(state=reassessed[sku]['state'], sourceWork=reassessed[sku],
                       historicalBlockerRetained=True, excludedAsConsumable=False)
        elif sku in blockers:
            row.update(state='blocked-geometry-source', reason=blockers[sku], excludedAsConsumable=False)
        else:
            raise AssertionError((sku, 'Target has no source work, retained model or documented blocker'))
        if sku in availability and sku not in processed:
            row.update(historicalSourceWorkState=row['state'], state=availability[sku]['availability'],
                       recoveryAvailability=availability[sku], existingPublishedModelPreserved=bool(entry),
                       sourceReadyNotInferredFromHistoricalSha=True)
        if sku in source_owners:
            assert sku in targets
            row.update(sourceOwner=source_owners[sku], sourceOwnerOverlay=str(owner_path.relative_to(ROOT)))
        else:
            owner = availability.get(sku, {}).get('owner') or row.get('sourceWork', {}).get('owner')
            if owner:
                row['sourceOwner'] = owner
        rows.append(row)
    states = collections.Counter(r['state'] for r in rows if r['inCurrentTargetScope'])
    assert sum(states.values()) == inventory['currentTargets']
    totals = dict(baselineTargetSkus=292, targetSkus=inventory['currentTargets'], scopeCorrectionDelta=-1, inventoryAddedTargets=inventory['addedTargets'], excludedSkus=35, currentReferencedTargetModels=len(targets & set(current)),
                  publishedNewCatalogSkus=len(published), publishedCurrentTargetNewReferences=len(targets & set(published)),
                  legacyTargetReferencesPendingReview=len(legacy - set(processed)), publishedReviewedLegacyTargets=len(legacy & set(processed)),
                  publishedPrimaryTargets=len(processed), publishedTargetReferencesIncludingLegacy=len(targets & set(published)) + len(legacy),
                  publishedCurrentTargetPrimaryCount=len(targets & set(processed)),
                  remainingCurrentPrimary=len(targets - set(processed)),
                  publishedCurrentScopeExcludedPrimaryCount=len(set(processed) - targets),
                  targetWithoutCurrentReference=len(targets - set(current)), geometrySourceBlockers=len(set(blockers) - set(availability)),
                  historicalGeometrySourceBlockers=len(plans['geometryBlockers']),
                  sourceReassessedAwaitingIntegration=sum(availability.get(sku, {}).get('actualNewBytesVerified', True)
                                                       for sku in set(reassessed) - set(current)),
                  unavailableHistoricalWorkPackets=sum(row['state'].startswith('historical-') for row in rows if row['inCurrentTargetScope']),
                  states=dict(states))
    inputs = [queue_path, scope_path, plans_path, catalog_path, ROOT / inventory['file'], owner_path]
    if recovery_path.is_file():
        inputs.append(recovery_path)
    out = dict(schemaVersion='1', generatedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
               scope='Per-SKU reconciliation: original292 targets become291 after explicit M033 DIY correction, then293 after two new exact-SKU listings;35 exclusions, zero completion from inventory changes. Frozen326-row snapshot and prior downloads unchanged.',
               publishedThrough=f'{a.published_through:03d}', summary=totals,
               scopeCorrections=corrections, inventoryDelta=inventory,
               inputs=[dict(path=str(x.relative_to(ROOT)) if x.is_relative_to(ROOT) else '<explicit external availability input>', sha256=digest(x)) for x in inputs],
               manifestSha256=digest(a.manifest), skippedSourceProposals=plans['skippedProposals'],
               limitations=['References include explicitly partial previews and unmodeled included functional components; they are not complete-adaptation or simulation counts.',
                            'publishedPrimaryTargets is the historical processed total, including three products now outside current target scope; publishedCurrentTargetPrimaryCount and remainingCurrentPrimary reconcile the current293 targets.',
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
