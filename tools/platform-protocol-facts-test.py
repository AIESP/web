#!/usr/bin/env python3
"""Source-bound corrections must not erase valid buses or historical evidence."""
import copy
import json
from pathlib import Path
import unittest

from m5_protocol_facts import corrected_interface_facts, explicit_can_reference, validate_protocol_overlay

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'docs/platform/research'
AUDIT_BYTES = (BASE / 'm5-accessories-20261126-unit.json').read_bytes()
QUEUE_BYTES = (BASE / 'm5-accessory-remaining-queue-20261126.json').read_bytes()
AUDIT = json.loads(AUDIT_BYTES)
OVERLAY = json.loads((BASE / 'm5-accessory-protocol-fact-overlays-20261126.json').read_text())
BY_SKU = {sku: row for row in AUDIT['items'] for sku in row['skus']}


class ProtocolFactsTest(unittest.TestCase):
    def test_ordinary_modal_is_not_can_but_explicit_bus_names_are_retained(self):
        for text in ['CAN', '2x CAN (XT30)', 'CANBus', 'CAN-BUS', 'can bus', 'CAN FD', 'can-fd']:
            with self.subTest(text=text): self.assertTrue(explicit_can_reference(text))
        for text in ['can be modified via DIP switch', 'I2C can be switched to 0x3D', 'scanner', 'CANVAS', 'CANDY', None]:
            with self.subTest(text=text): self.assertFalse(explicit_can_reference(text))

    def test_fixed_source_snapshots_and_duplicate_corrections_are_guarded(self):
        validate_protocol_overlay(OVERLAY, AUDIT_BYTES, QUEUE_BYTES)
        for audit, queue in [(AUDIT_BYTES + b' ', QUEUE_BYTES), (AUDIT_BYTES, QUEUE_BYTES + b' ')]:
            with self.assertRaises(ValueError): validate_protocol_overlay(OVERLAY, audit, queue)
        changed = copy.deepcopy(OVERLAY); changed['items'].append(changed['items'][0])
        with self.assertRaises(ValueError): validate_protocol_overlay(changed, AUDIT_BYTES, QUEUE_BYTES)

    def test_all_five_actual_can_facts_preserve_two_real_buses_and_all_i2c_facts(self):
        original = copy.deepcopy(AUDIT)
        before = []; after = []; corrected = []
        for item in AUDIT['items']:
            old = item['electrical']['confirmedInterfaceFacts']
            facts, reviews = corrected_interface_facts(item, OVERLAY)
            before.extend((item['skus'][0], f) for f in old if f['protocol'] == 'CAN')
            after.extend((item['skus'][0], f) for f in facts if f['protocol'] == 'CAN')
            corrected.extend(r['storefrontSku'] for r in reviews)
            self.assertEqual([f for f in facts if f['protocol'] != 'CAN'], [f for f in old if f['protocol'] != 'CAN'])
            if not reviews: self.assertEqual(facts, old)
        self.assertEqual(len(before), 5)
        self.assertEqual({sku for sku, _ in after}, {'U188', 'U188-LITE'})
        self.assertEqual(set(corrected), {'U158-B', 'U160', 'U160-V11'})
        self.assertEqual(AUDIT, original)

    def test_can_controller_logic_and_output_copies_are_independent(self):
        for sku in ['U085', 'U179']:
            item = BY_SKU[sku]; facts, reviews = corrected_interface_facts(item, OVERLAY)
            self.assertEqual(facts, item['electrical']['confirmedInterfaceFacts']); self.assertEqual(reviews, [])
        item = BY_SKU['U158-B']; before = copy.deepcopy(item); overlay_before = copy.deepcopy(OVERLAY)
        facts, reviews = corrected_interface_facts(item, OVERLAY)
        facts[0]['protocol'] = 'changed'; reviews[0]['rejectedFact']['context'] = 'changed'
        self.assertEqual(item, before)
        self.assertEqual(OVERLAY, overlay_before)

    def test_receipt_changes_and_missing_evidence_require_review(self):
        for key in ['sha256', 'url', 'fetchedAt', 'bytes', 'status']:
            item = copy.deepcopy(BY_SKU['U160-V11'])
            source = next(s for s in item['sources'] if s['id'] == 'official-doc')
            source[key] = 'changed'
            with self.subTest(key=key), self.assertRaises(ValueError): corrected_interface_facts(item, OVERLAY)
        item = copy.deepcopy(BY_SKU['U160-V11']); item['sources'] = []
        with self.assertRaises(ValueError): corrected_interface_facts(item, OVERLAY)

    def test_exact_context_identity_count_and_action_cannot_drift(self):
        for change in ['context', 'sku', 'handle', 'duplicate', 'sourceIds']:
            item = copy.deepcopy(BY_SKU['U160'])
            fact = next(f for f in item['electrical']['confirmedInterfaceFacts'] if f['protocol'] == 'CAN')
            if change == 'context': fact['context'] += ' changed'
            elif change == 'sku': item['skus'].append('U160-V11')
            elif change == 'handle': item['handle'] += '-other'
            elif change == 'duplicate': item['electrical']['confirmedInterfaceFacts'].append(copy.deepcopy(fact))
            else: fact['sourceIds'] = []
            with self.subTest(change=change), self.assertRaises(ValueError): corrected_interface_facts(item, OVERLAY)
        changed = copy.deepcopy(OVERLAY); changed['items'][0]['action'] = 'replace-source'
        with self.assertRaises(ValueError): corrected_interface_facts(BY_SKU['U158-B'], changed)

    def test_unreviewed_ambiguous_fact_fails_instead_of_silently_becoming_can(self):
        item = copy.deepcopy(BY_SKU['U160']); item['skus'] = ['SYNTHETIC-NOT-HARDWARE']; item['handle'] = 'synthetic'
        with self.assertRaises(ValueError): corrected_interface_facts(item, OVERLAY)

    def test_even_an_exact_overlay_cannot_remove_a_technical_can_declaration(self):
        item = BY_SKU['U188']; changed = copy.deepcopy(OVERLAY)
        row = copy.deepcopy(changed['items'][0]); row['storefrontSku'] = 'U188'; row['storefrontHandle'] = item['handle']
        row['rejectedFact'] = next(copy.deepcopy(f) for f in item['electrical']['confirmedInterfaceFacts'] if f['protocol'] == 'CAN')
        row['sourceReceipt'] = next(copy.deepcopy(s) for s in item['sources'] if s['id'] == 'official-doc')
        changed['items'] = [row]
        with self.assertRaises(ValueError): corrected_interface_facts(item, changed)


if __name__ == '__main__':
    unittest.main()
