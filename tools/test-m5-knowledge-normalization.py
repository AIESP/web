#!/usr/bin/env python3
"""Focused losslessness and rejection checks; all records here are synthetic."""
import copy
import importlib.util
import pathlib
import unittest

from jsonschema import ValidationError

spec = importlib.util.spec_from_file_location('normalize', pathlib.Path(__file__).with_name('normalize-m5-knowledge-records.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fixture():
    return {'schemaVersion': '1', 'id': 'fixture', 'kind': 'accessory', 'catalogId': 'fixture',
            'title': 'Synthetic validation fixture', 'summary': 'Not a downloaded source receipt.',
            'summarySourceIds': ['doc'], 'updatedAt': '2026-11-26T00:00:00Z', 'hardwareRevision': 'unspecified',
            'facts': [{'id': 'address', 'label': 'Fixture', 'value': 16, 'basis': 'official', 'sourceIds': ['doc']}],
            'unknowns': [{'id': 'revision', 'label': 'Unknown', 'value': None, 'basis': 'unknown', 'sourceIds': ['doc']}],
            'sources': [{'id': 'doc', 'title': 'Synthetic source', 'url': 'https://example.invalid/fixture',
                         'kind': 'fixture', 'status': 'fetched', 'fetchedAt': '2026-11-25T00:00:00Z',
                         'sha256': 'a' * 64, 'bytes': 1, 'archiveName': 'fixture.txt'}],
            'assets': [], 'revisions': [], 'collectionNotes': []}


class Normalization(unittest.TestCase):
    def check_roundtrip(self, original):
        result, receipt = m.normalize(original)
        self.assertEqual(m.restore(result, receipt), original)
        self.assertEqual(m.normalize(result)[0], result)
        return result, receipt

    def test_acquisition_fields_are_retained_without_fabricating_fetch(self):
        j = fixture(); j['sources'][0].update(checkedAt='2026-11-24T00:00:00Z', commit='b' * 40)
        out, _ = self.check_roundtrip(j)
        self.assertEqual(out['sources'][0]['fetchedAt'], j['sources'][0]['fetchedAt'])
        self.assertEqual(out['sources'][0]['checkedAt'], j['sources'][0]['checkedAt'])
        self.assertIn('commit', out['sources'][0]['notes'])

    def test_aliases_update_active_refs_but_leave_raw_values_exact(self):
        j = fixture(); j['sources'][0]['id'] = 'Doc_Source'; j['summarySourceIds'] = ['Doc_Source']
        j['sources'][0]['discoveredFrom'] = 'Doc_Source'
        for f in j['facts'] + j['unknowns']: f['sourceIds'] = ['Doc_Source']
        j['facts'][0]['value'] = {'raw': 'Doc_Source', 'sourceIds': ['Doc_Source']}
        j['assets'] = [{'id': 'asset', 'sourceId': 'Doc_Source', 'role': 'reference', 'url': j['sources'][0]['url']}]
        out, _ = self.check_roundtrip(j)
        self.assertEqual(out['sources'][0]['id'], 'doc-source')
        self.assertEqual(out['assets'][0]['sourceId'], 'doc-source')
        self.assertEqual(out['facts'][0]['value'], j['facts'][0]['value'])

    def test_hex_and_fact_alias_do_not_change_numeric_value(self):
        j = fixture(); j['facts'][0].update(id='source-defaultAddress', hex='0x10')
        out, _ = self.check_roundtrip(j)
        self.assertEqual(out['facts'][0]['value'], 16)
        self.assertIn('0x10', out['facts'][0]['notes'])

    def test_undated_observation_stays_verbatim_without_a_release_date(self):
        j = fixture(); j['revisions'] = [{'id': 'conflict', 'notes': 'Two sources differ.', 'sourceIds': ['doc']}]
        out, _ = self.check_roundtrip(j)
        self.assertEqual(out['revisions'], [])
        self.assertEqual(out['facts'][-1]['value'], j['revisions'][0])
        self.assertNotIn('releaseDate', out['facts'][-1]['value'])

    def test_partial_dated_release_requires_individual_review(self):
        j = fixture(); j['revisions'] = [{'id': 'release', 'releaseDate': '2026-11-20', 'sourceIds': ['doc']}]
        with self.assertRaisesRegex(ValueError, 'individual review'): m.normalize(j)

    def test_unknowns_cannot_become_known_values(self):
        j = fixture(); j['unknowns'][0]['value'] = 1
        with self.assertRaises(ValidationError): m.normalize(j)

    def test_alias_collision_is_rejected(self):
        j = fixture(); other = copy.deepcopy(j['sources'][0]); other['id'] = 'DOC'; j['sources'].append(other)
        with self.assertRaisesRegex(ValueError, 'collision'): m.normalize(j)

    def test_unreviewed_extra_field_is_rejected(self):
        j = fixture(); j['sources'][0]['unreviewedField'] = 'do not silently discard'
        with self.assertRaisesRegex(ValueError, 'Unreviewed'): m.normalize(j)

    def test_completeness_and_missing_notes_are_lossless(self):
        j = fixture(); del j['collectionNotes']; j['modelCompleteness'] = {'status': 'partial', 'missingFunctionalComponents': ['antenna']}
        out, _ = self.check_roundtrip(j)
        self.assertIn('antenna', out['collectionNotes'][0])

    def test_dangling_refs_are_rejected(self):
        j = fixture(); j['facts'][0]['sourceIds'] = ['absent']
        with self.assertRaisesRegex(ValueError, 'Dangling'): m.normalize(j)


if __name__ == '__main__':
    unittest.main()
