#!/usr/bin/env python3
"""Structured Git acquisition receipts retain typed IDs without granting product acceptance."""
import json
from pathlib import Path
import unittest
from jsonschema import Draft202012Validator

SCHEMA = json.loads((Path(__file__).resolve().parents[1] / 'web/platform/schemas/knowledge.schema.json').read_text())
VALIDATOR = Draft202012Validator({'$defs': SCHEMA['$defs'], '$ref': '#/$defs/sourceRevision'})


class GitRevisions(unittest.TestCase):
    def test_existing_revisions_and_complete_tree_receipt(self):
        for value in ['v1.0', {'gitTreeSha': 'a' * 40},
                      {'commit': 'a' * 40, 'rootTree': 'b' * 40, 'entryCount': 1002, 'truncated': False},
                      {'gitBlobSha1': 'c' * 40, 'gitBlobSha1Verified': True}]:
            with self.subTest(value=value):
                self.assertTrue(VALIDATOR.is_valid(value))

    def test_invalid_identity_types_and_unbound_claims_are_rejected(self):
        for value in [{'rootTree': 'bad'}, {'rootTree': 12}, {'gitBlobSha1Verified': True},
                      {'gitBlobSha1': 'c' * 40, 'gitBlobSha1Verified': 'yes'},
                      {'entryCount': 1}, {'truncated': False},
                      {'rootTree': 'b' * 40, 'entryCount': -1},
                      {'rootTree': 'b' * 40, 'entryCount': 1.5},
                      {'rootTree': 'b' * 40, 'truncated': 'false'},
                      {'rootTree': 'b' * 40, 'productVerified': True}]:
            with self.subTest(value=value):
                self.assertFalse(VALIDATOR.is_valid(value))


if __name__ == '__main__':
    unittest.main()
