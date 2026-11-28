#!/usr/bin/env python3
"""Behavior checks for the source-bound, deliberately pending calibration inventory."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


SPEC = importlib.util.spec_from_file_location('calibration_todo', Path(__file__).with_name('report-connector-calibration-todo.py'))
REPORT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REPORT)
REVISION = '1' * 40


class CalibrationInventoryTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.products = [
            {'id': 'host-a', 'name': 'Host A', 'manufacturer': 'Brand A', 'interfaces': [
                {'id': 'usb', 'type': 'USB-C', 'external': True, 'sourceIds': ['host-doc']},
                {'id': 'internal', 'type': 'I2C', 'external': False},
                {'id': 'unresolved', 'type': 'header'},
            ], 'model': {'url': './assets/host-a/model.json'}},
            {'id': 'host-b', 'name': 'Host B', 'manufacturer': 'Brand B', 'pickerVisible': False},
        ]
        self.accessories = [{'id': 'chain', 'name': 'Chain', 'manufacturer': 'Brand C',
                             'connector': {'type': 'HY2.0-4P', 'count': 2},
                             'visual': {'modelUrl': './assets/chain/model.json'}}]
        self.connections = {'hosts': [
            {'id': 'host-a:i2c', 'productId': 'host-a', 'ports': [{'id': 'grove-1', 'connector': 'HY2.0-4P'}]},
            {'id': 'host-a:gpio', 'productId': 'host-a', 'ports': [{'id': 'grove-1', 'connector': 'HY2.0-4P'}]},
        ], 'definitions': [{'id': 'chain', 'catalogId': 'chain', 'ports': [
            {'id': 'in', 'connector': 'HY2.0-4P', 'direction': 'in'},
            {'id': 'out', 'connector': 'HY2.0-4P', 'direction': 'out'},
        ]}]}
        self.write('assets/host-a/model.json', {'id': 'host-a', 'connectors': {
            'usb': {'type': 'USB-C', 'allowConnections': True, 'sourceIds': ['model-doc']},
            'grove-a': {'type': 'HY2.0-4P', 'allowConnections': False},
        }})
        self.write('assets/chain/model.json', {'id': 'chain', 'derivedParts': [
            {'id': 'chain-in', 'kind': 'connector-visual', 'connectorType': 'HY2.0-4P'},
            {'id': 'chain-out', 'kind': 'connector-visual', 'connectorType': 'HY2.0-4P'},
        ], 'parts': [{'name': 'pin-1', 'role': 'connector'}, {'name': 'housing', 'role': 'connector'}]})
        self.save_catalogs()

    def write(self, relative, value):
        path = self.root / 'web/platform' / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value))

    def save_catalogs(self):
        self.write('catalog/products.json', {'items': self.products})
        self.write('catalog/accessories.json', {'items': self.accessories})
        self.write('catalog/accessory-connections.json', self.connections)

    def report(self):
        return REPORT.inventory(self.root, REVISION, 'https://example.invalid/public-repository')

    def subject(self, identity):
        return next(subject for subject in self.report()['subjects'] if subject['id'] == identity)

    def test_all_brands_and_empty_inventories_remain_pending(self):
        report = self.report()
        self.assertEqual(set(report['summary']['byManufacturer']), {'Brand A', 'Brand B', 'Brand C'})
        self.assertEqual(report['summary']['subjects'], 3)
        self.assertEqual(report['summary']['productCatalogTargets'], 2)
        self.assertEqual(report['summary']['controllers'], 1)
        self.assertEqual(report['summary']['internalProducts'], 1)
        host = self.subject('host-b')
        self.assertEqual(host['kind'], 'internal-product')
        self.assertEqual(host['ports'], [])
        self.assertEqual(host['physicalInventoryStatus'], 'inventory-needed')
        self.assertEqual(host['calibrationStatus'], 'pending-recalibration')

    def test_internal_exclusion_does_not_hide_undeclared_externality(self):
        host = self.subject('host-a')
        identities = {row['declaredId'] for row in host['ports']}
        self.assertNotIn('internal', identities)
        self.assertIn('unresolved', identities)
        self.assertEqual(host['excludedExplicitInternalInterfaceRecords'], 1)

    def test_enabled_legacy_record_and_exact_id_never_pass_calibration(self):
        row = next(row for row in self.subject('host-a')['ports'] if row['declaredId'] == 'usb')
        self.assertEqual(row['mappingStatus'], 'same-id-candidate-unverified')
        self.assertEqual(row['calibrationStatus'], 'pending-recalibration')
        self.assertEqual(self.report()['summary']['legacyEnabledModelRecordReferencesToRecheck'], 1)
        self.assertEqual(self.report()['summary']['distinctLegacyEnabledModelRecordsToRecheck'], 1)
        self.assertFalse(self.report()['defaults']['allowConnectionsIsProofOfCalibration'])
        self.assertEqual([record['sourceIds'] for record in row['records']], [['host-doc'], ['model-doc']])

    def test_aliases_and_directions_are_not_inferred_from_shape(self):
        host_rows = {row['declaredId']: row for row in self.subject('host-a')['ports']}
        self.assertEqual(host_rows['grove-1']['mappingStatus'], 'model-anchor-missing')
        self.assertEqual(host_rows['grove-a']['mappingStatus'], 'graph-port-unmapped')
        chain = self.subject('chain')
        rows = {row['declaredId']: row for row in chain['ports']}
        self.assertEqual(set(rows), {'in', 'out', 'chain-in', 'chain-out'})
        self.assertEqual(rows['chain-out']['records'][0].get('direction'), None)
        self.assertEqual(rows['out']['records'][0]['direction'], 'out')
        self.assertEqual(len(chain['aggregateDeclarations']), 1)
        self.assertEqual(chain['aggregateDeclarations'][0]['declaredCount'], 2)
        self.assertEqual(chain['connectorGeometryPartRecords'], 2)

    def test_protocol_variants_share_only_an_exact_id_candidate(self):
        row = next(row for row in self.subject('host-a')['ports'] if row['declaredId'] == 'grove-1')
        self.assertEqual(len(row['records']), 2)
        self.assertEqual(row['mappingStatus'], 'model-anchor-missing')

    def test_shared_model_review_does_not_merge_subjects_or_inflate_distinct_records(self):
        self.products.append({'id': 'host-a-variant', 'name': 'Host A variant', 'manufacturer': 'Brand A',
                              'model': {'url': './assets/host-a/model.json'}})
        self.save_catalogs()
        report = self.report()
        self.assertEqual(report['summary']['subjects'], 4)
        self.assertEqual(report['summary']['legacyEnabledModelRecordReferencesToRecheck'], 2)
        self.assertEqual(report['summary']['distinctLegacyEnabledModelRecordsToRecheck'], 1)
        self.assertEqual(self.subject('host-a-variant')['calibrationStatus'], 'pending-recalibration')

    def test_model_changes_change_provenance_and_inventory(self):
        before = self.report()
        self.write('assets/chain/model.json', {'id': 'chain', 'attachmentPoints': [{'id': 'extra', 'allowConnections': False}]})
        after = self.report()
        path = 'web/platform/assets/chain/model.json'
        self.assertNotEqual(before['inputs'][path]['sha256'], after['inputs'][path]['sha256'])
        self.assertNotEqual(REPORT.serialized(before), REPORT.serialized(after))
        self.assertNotIn(str(self.root), REPORT.serialized(after))

    def test_missing_model_is_reported_without_dropping_subject(self):
        (self.root / 'web/platform/assets/host-a/model.json').unlink()
        host = self.subject('host-a')
        self.assertEqual(host['model']['status'], 'missing')
        self.assertEqual(host['physicalInventoryStatus'], 'inventory-needed')
        self.assertTrue(host['ports'])

    def test_incomplete_catalog_fails_instead_of_shrinking_denominator(self):
        (self.root / 'web/platform/catalog/products.json').unlink()
        with self.assertRaisesRegex(ValueError, 'Required assembled input missing'):
            self.report()

    def test_model_urls_cannot_escape_the_source_or_fetch_remote_content(self):
        for url in ('../private.json', '/private.json', 'https://example.invalid/model.json', './asset.json?secret=1'):
            self.assertIsNone(REPORT.local_model_path(url))
        self.assertEqual(REPORT.local_model_path('./assets/a/model.json'), 'web/platform/assets/a/model.json')


if __name__ == '__main__':
    unittest.main()
