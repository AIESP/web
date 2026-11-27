"""Reviewed additive inventory; never rewrite the frozen classification inputs."""
import copy
import hashlib
import json
from urllib.parse import urlparse

OVERLAY = 'docs/platform/research/m5-accessory-inventory-delta-20261127.json'
IDENTITIES = {'U235': 'chain-imu-lsm6ds3tr-c', 'U236': 'chain-dlight-ltr-308als-01'}
DOC_SHA256 = {'U235': 'fa2cf5a4319cdabcd9da65f930d5d7f3134093cd041e503dc4846cb665604f57',
              'U236': '535614cc1cc29daa5aeef442bcca1e84dd8bd3fc734666858751429fac2d7197'}


def validate_inventory(root, queue, delta):
    assert len(queue['records']) == len({r['sku'] for r in queue['records']}) == 326
    assert queue == json.loads((root / 'docs/platform/research/m5-accessory-remaining-queue-20261126.json').read_text())
    assert len(delta['frozenInputs']) == 3 and {r['file'] for r in delta['frozenInputs']} == {
        'docs/platform/research/m5-accessory-remaining-queue-20261126.json',
        'docs/platform/research/m5-accessories-20261126-unit.json',
        'docs/platform/research/m5-accessories-20261126-expansions.json'}
    for item in delta['frozenInputs']:
        path = root / item['file']
        assert path.resolve().is_relative_to(root.resolve())
        assert hashlib.sha256(path.read_bytes()).hexdigest() == item['sha256'], 'Frozen inventory changed'
    counts = delta['counts']
    assert counts == dict(frozenListings=316, currentListings=318, frozenSkus=326, currentSkus=328,
                          scopeAdjustedTargetsBefore=291, currentTargets=293, addedTargets=2,
                          removedTargets=0, newModelCount=0, newBehaviorCount=0)
    comparison = delta['collectionRefresh']['comparison']
    assert comparison['baselineListings'] == 316 and comparison['currentFetchedListings'] == 318
    assert comparison['failedCollections'] == comparison['removed'] == comparison['changedSkuSets'] == []
    assert {r['skus'][0]: r['handle'] for r in comparison['added']} == IDENTITIES
    assert len(comparison['added']) == 2 and all(r['collection'] == 'for-chain' and len(r['skus']) == 1 for r in comparison['added'])
    collections = delta['collectionRefresh']['collections']
    assert {r['id']: r['currentListings'] for r in collections} == dict(unit=170, **{'for-stick': 23, 'for-stack': 72, 'for-atom': 33, 'for-chain': 20})
    assert len(collections) == 5
    rows = delta['records']
    assert len(rows) == 2 and {r['sku']: r['handle'] for r in rows} == IDENTITIES
    assert not {r['sku'] for r in rows} & {r['sku'] for r in queue['records']}
    for row in rows:
        assert row['category'] == 'electronic-accessory' and row['collections'] == ['for-chain']
        assert row['sourceWork']['completionCredit'] == 0 and row['sourceWork']['actualNewBytesVerified'] is False
        assert row['sourceWork']['state'] == 'active-source-work'
        source = row['sourceIdentity']['sourceReceipt']
        assert row['sourceIdentity']['sourceSku'] == row['sku'] and source['status'] == 'fetched'
        assert source['url'] == 'https://docs.m5stack.com/en/products/sku/' + row['sku']
        assert source['bytes'] > 0 and source['sha256'] == DOC_SHA256[row['sku']]
        assert source['fetchedAt'].endswith(('+00:00', 'Z'))
        assert urlparse(source['resolvedUrl']).hostname == 'docs.m5stack.com'
        facts = row['protocolOrPort']['confirmedProtocolFacts']
        assert facts == [dict(protocol='UART', baud=115200, framing='8N1', basis='exact-SKU official Communication specification', sourceId=source['id'])]
    return copy.deepcopy(queue['records'] + rows)


def current_inventory(root, queue):
    path = root / OVERLAY
    delta = json.loads(path.read_text())
    rows = validate_inventory(root, queue, delta)
    return rows, {**delta['counts'], 'file': OVERLAY,
                  'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                  'addedSkus': sorted(IDENTITIES)}


def audit_additions(root, queue):
    rows, evidence = current_inventory(root, queue)
    return [dict(handle=r['handle'], title=r['canonicalName'], skus=[r['sku']], collections=r['collections'],
                 docsUrl=r['sourceIdentity']['sourceReceipt']['resolvedUrl'], productUrl=r['sourceUrls'][0],
                 confirmedInterfaceFacts=r['protocolOrPort']['confirmedProtocolFacts'],
                 externalHostProtocol='UART', connectorFamily='HY2.0-4P',
                 documentedCommunicationSpecifications={'Communication': 'UART 115200bps@8N1'},
                 role='electronic-accessory', sources=[r['sourceIdentity']['sourceReceipt']],
                 unknowns=['New exact-SKU inventory addition; source work is active and no model, pin1, electrical route or guest behavior is accepted.'],
                 simulationPlan='Unimplemented; inventory membership and documented UART do not certify host compatibility.')
            for r in rows if r['sku'] in IDENTITIES], evidence
