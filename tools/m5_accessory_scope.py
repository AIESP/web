"""Apply reviewed current scope without rewriting the frozen inventory."""
import hashlib
import json

OVERLAY = 'docs/platform/research/m5-accessory-proto-meas-scope-overlay-20261126.json'
EVIDENCE = 'docs/platform/evidence/m5stack-proto-meas-m033-scope-review'


def validate_overlay(queue, snapshot_sha256, overlay, evidence):
    assert overlay['sku'] == 'M033' and overlay['handle'] == 'com-proto-meas-module'
    record = next(r for r in queue['records'] if r['sku'] == overlay['sku'])
    assert record['handle'] == overlay['handle']
    prior = overlay['priorSnapshot']
    assert prior['sha256'] == snapshot_sha256 and prior['unchanged'] is True
    for key, value in prior['classification'].items():
        assert record[key] == value, 'Reviewed original classification changed: ' + key
    current = overlay['currentScope']
    assert current['category'] == 'diy-template' and current['functionalAdaptationTargetIncluded'] is False
    assert current['completedAdaptation'] is False and current['completionDelta'] == 0
    counts = overlay['targetCounts']
    assert counts['before'] == 292 and counts['after'] == 291 and counts['delta'] == -1
    sources = {s['id']: s for s in overlay['sourceReceipts']}
    assert len(sources) == len(overlay['sourceReceipts'])
    facts = {f['id']: f for f in overlay['sourceFacts']}
    assert set(facts) == {'diy-description', 'loose-includes', 'bare-pcb-faces', 'assembly-boundary'}
    for fact in facts.values():
        assert fact['sourceIds'] and set(fact['sourceIds']) <= set(sources)
    for item in overlay['retainedEvidence']:
        name = item['file']
        assert '/' not in name and '\\' not in name and name not in ['.', '..']
        raw = (evidence / name).read_bytes()
        assert hashlib.sha256(raw).hexdigest() == item['sha256'], name
        if 'bytes' in item:
            assert len(raw) == item['bytes'], name
        if 'sourceId' in item:
            source = sources[item['sourceId']]
            assert source['sha256'] == item['sha256'] and source['bytes'] == len(raw)
    return {'sku': 'M033', 'from': 'target-electronic-accessory', 'to': 'excluded-standalone-diy',
            'beforeTargetSkus': 292, 'afterTargetSkus': 291, 'completedDelta': 0,
            'evidence': OVERLAY, 'reason': current['reason']}


def scope_overlays(root, queue):
    path = root / OVERLAY
    overlay = json.loads(path.read_text())
    snapshot = root / 'docs/platform/research/m5-accessory-remaining-queue-20261126.json'
    result = validate_overlay(queue, hashlib.sha256(snapshot.read_bytes()).hexdigest(), overlay, root / EVIDENCE)
    result['evidenceSha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
    return [result]
