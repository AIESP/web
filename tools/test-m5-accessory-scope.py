#!/usr/bin/env python3
"""Reviewed scope must bind its original snapshot, evidence and zero completion."""
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from m5_accessory_scope import EVIDENCE, OVERLAY, validate_overlay

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / 'docs/platform/research/m5-accessory-remaining-queue-20261126.json'


class ScopeTests(unittest.TestCase):
    def setUp(self):
        self.queue = json.loads(SNAPSHOT.read_text())
        self.sha = hashlib.sha256(SNAPSHOT.read_bytes()).hexdigest()
        self.overlay = json.loads((ROOT / OVERLAY).read_text())

    def validate(self, evidence=None):
        return validate_overlay(self.queue, self.sha, self.overlay, evidence or ROOT / EVIDENCE)

    def test_reviewed_change_is_zero_completion(self):
        result = self.validate()
        self.assertEqual((result['beforeTargetSkus'], result['afterTargetSkus'], result['completedDelta']), (292, 291, 0))

    def test_different_sku_is_rejected(self):
        self.overlay['sku'] = 'M034'
        with self.assertRaises(AssertionError): self.validate()

    def test_changed_original_receipt_is_rejected(self):
        row = next(r for r in self.queue['records'] if r['sku'] == 'M033')
        row['sourceIdentity']['sourceReceipt']['sha256'] = '0' * 64
        with self.assertRaises(AssertionError): self.validate()

    def test_different_snapshot_is_rejected(self):
        self.sha = '0' * 64
        with self.assertRaises(AssertionError): self.validate()

    def test_completed_claim_is_rejected(self):
        self.overlay['currentScope']['completedAdaptation'] = True
        with self.assertRaises(AssertionError): self.validate()

    def test_silent_denominator_change_is_rejected(self):
        self.overlay['targetCounts']['after'] = 290
        with self.assertRaises(AssertionError): self.validate()

    def test_dangling_source_reference_is_rejected(self):
        self.overlay['sourceFacts'][0]['sourceIds'] = ['unreviewed']
        with self.assertRaises(AssertionError): self.validate()

    def test_changed_retained_photo_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            evidence = Path(temporary) / 'evidence'
            shutil.copytree(ROOT / EVIDENCE, evidence)
            (evidence / 'photo-1.jpg').write_bytes(b'changed source')
            with self.assertRaises(AssertionError): self.validate(evidence)


if __name__ == '__main__':
    unittest.main()
