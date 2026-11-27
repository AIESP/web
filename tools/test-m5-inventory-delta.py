"""Additive inventory membership must not promote models or corrupt old inputs."""
import copy
import json
from pathlib import Path
import unittest
from m5_accessory_inventory import OVERLAY, validate_inventory, current_inventory, audit_additions

ROOT = Path(__file__).resolve().parents[1]


class InventoryDelta(unittest.TestCase):
    def setUp(self):
        self.queue = json.loads((ROOT / 'docs/platform/research/m5-accessory-remaining-queue-20261126.json').read_text())
        self.delta = json.loads((ROOT / OVERLAY).read_text())

    def test_adds_two_unique_targets_without_mutating_frozen_snapshot(self):
        before = copy.deepcopy(self.queue)
        rows, evidence = current_inventory(ROOT, self.queue)
        self.assertEqual(self.queue, before)
        self.assertEqual(rows[:326], before['records'])
        self.assertEqual((len(rows), evidence['currentTargets'], evidence['newModelCount']), (328, 293, 0))
        self.assertEqual({r['sku'] for r in rows[326:]}, {'U235', 'U236'})

    def test_external_uart_not_internal_sensor_i2c_and_no_route_acceptance(self):
        rows, _ = audit_additions(ROOT, self.queue)
        self.assertEqual(len(rows), 2)
        for row in rows:
            self.assertEqual(row['externalHostProtocol'], 'UART')
            self.assertNotIn('I2C', row['documentedCommunicationSpecifications']['Communication'])
            self.assertIn('Unimplemented', row['simulationPlan'])

    def test_duplicate_wrong_identity_and_scope_promotions_are_rejected(self):
        for kind in ('duplicate', 'controller', 'completion', 'internal-i2c', 'different-source', 'silent-count', 'lost-baseline-proof'):
            d = copy.deepcopy(self.delta)
            if kind == 'duplicate': d['records'].append(copy.deepcopy(d['records'][0]))
            elif kind == 'controller': d['records'][0]['category'] = 'controller-or-controller-kit'
            elif kind == 'completion': d['records'][0]['sourceWork']['completionCredit'] = 1
            elif kind == 'internal-i2c': d['records'][0]['protocolOrPort']['confirmedProtocolFacts'][0]['protocol'] = 'I2C'
            elif kind == 'different-source': d['records'][0]['sourceIdentity']['sourceReceipt']['sha256'] = '0' * 64
            elif kind == 'silent-count': d['counts']['currentTargets'] = 294
            else: d['frozenInputs'] = []
            with self.subTest(kind=kind), self.assertRaises(AssertionError): validate_inventory(ROOT, self.queue, d)

    def test_removed_or_failed_collection_and_changed_old_record_are_rejected(self):
        for kind in ('removed', 'failed', 'old-record'):
            d, q = copy.deepcopy(self.delta), copy.deepcopy(self.queue)
            if kind == 'removed': d['collectionRefresh']['comparison']['removed'] = ['old-SKU']
            elif kind == 'failed': d['collectionRefresh']['comparison']['failedCollections'] = ['unit']
            else: q['records'][0]['category'] = 'changed'
            with self.subTest(kind=kind), self.assertRaises(AssertionError): validate_inventory(ROOT, q, d)


if __name__ == '__main__': unittest.main()
