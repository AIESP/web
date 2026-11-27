#!/usr/bin/env python3
"""Check real retained rows, semantic boundaries and the build integration."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest

from m5_protocol_facets import FACETS, protocol_facets

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'docs/platform/research'


class FacetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.expansions = json.loads((BASE / 'm5-accessories-20261126-expansions.json').read_bytes())['records']
        cls.by_sku = {sku: row for row in cls.expansions for sku in row['skus']}

    def facets(self, sku):
        row = self.by_sku[sku]
        return protocol_facets([], row.get('documentedCommunicationSpecifications') or row.get('confirmedProtocols') or [])

    def test_real_addresses_group_under_one_i2c_facet(self):
        for sku in ['U079', 'U053-D', 'M014-B', 'U068-B', 'A003-V3', 'M039-V11']:
            self.assertEqual(self.facets(sku), ['I2C'], sku)

    def test_real_distance_chip_rate_and_connector_parameters_are_not_protocols(self):
        self.assertEqual(self.facets('M031-Z'), ['UART'])
        self.assertEqual(self.facets('M146'), ['SPI'])
        self.assertEqual(self.facets('A106-V21'), ['UART'])
        self.assertEqual(self.facets('M131'), ['RS232'])
        self.assertEqual(self.facets('M130'), ['RS232'])
        self.assertEqual(self.facets('A166'), [])

    def test_explicit_bus_rows_do_not_require_chip_inference(self):
        self.assertEqual(self.facets('M139'), ['CAN', 'RS485'])
        self.assertEqual(self.facets('M128'), ['RS485'])
        self.assertEqual(protocol_facets([], {'Communication Module': 'SIM7028'}), [])
        self.assertEqual(protocol_facets([], {'Communication Speed': '115200bps'}), [])

    def test_controller_logic_and_english_can_preserve_distinctions(self):
        self.assertEqual(protocol_facets(['CAN-controller-logic'], []), ['CAN-controller-logic'])
        self.assertEqual(protocol_facets([], {'Communication': 'I2C address can be changed'}), ['I2C'])
        self.assertEqual(protocol_facets([], {'Communication': 'can be configured'}), [])
        self.assertEqual(protocol_facets(['CAN'], []), ['CAN'])
        self.assertEqual(protocol_facets([], {'Communication': 'CAN bus'}), ['CAN'])
        self.assertEqual(protocol_facets([], {'Communication': 'can-bus'}), ['CAN'])

    def test_multibus_and_chain_facets_do_not_create_routes(self):
        self.assertEqual(self.facets('M145'), ['UART', 'USB'])
        self.assertEqual(self.facets('A130'), ['I2C', 'UART', 'GPIO'])
        self.assertEqual(protocol_facets(['Chain UART cascade'], []), ['Chain UART cascade'])
        self.assertEqual(protocol_facets(['addressable-LED-signal', 'analog'], []), ['analog', 'addressable-LED-signal'])

    def test_build_keeps_source_bytes_support_and_identity(self):
        snapshots = [BASE / ('m5-accessories-20261126-' + name + '.json') for name in ['unit', 'expansions']]
        snapshots += [ROOT / ('web/platform/catalog/' + name + '.json') for name in ['accessories', 'products', 'accessory-official-pinmaps']]
        before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in snapshots}
        output = ROOT / 'web/platform/catalog/accessory-audit.json'
        original = output.read_bytes()
        spec = importlib.util.spec_from_file_location('builder', ROOT / 'tools/build-m5-accessory-audit.py')
        builder = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(builder)
        try:
            builder.main()
            audit = json.loads(output.read_bytes())
            old = json.loads(original)
            self.assertEqual(len(audit['listings']), 316)
            for prior, row in zip(old['listings'], audit['listings']):
                for key in ['id', 'skus', 'support', 'catalogIds', 'sources', 'connectors', 'simulationPlan', 'officialPinMaps', 'officialIncompatibilities']:
                    self.assertEqual(row.get(key), prior.get(key), (row['id'], key))
                self.assertTrue(set(row['protocols']) <= set(FACETS) | {'待核对'})
                # Corrections must not recover a sibling SKU's discarded data.
                if row.get('sourceIdentityCorrections'):
                    self.assertEqual(row['sourceCommunicationSpecifications'], [])
            probe = '''
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filterAuditListings} from './web/platform/accessory-planner.js';
const rows=JSON.parse(readFileSync('web/platform/catalog/accessory-audit.json')).listings;
const has=(result,sku)=>result.some(row=>row.skus.includes(sku));
assert.ok(has(filterAuditListings(rows,{protocol:'I2C'}),'U079'));
assert.ok(has(filterAuditListings(rows,{protocol:'I2C'}),'U068-B'));
assert.ok(has(filterAuditListings(rows,{protocol:'UART',search:'SIM7028'}),'A106-V21'));
assert.ok(has(filterAuditListings(rows,{protocol:'UART',search:'1km'}),'M031-Z'));
assert.ok(has(filterAuditListings(rows,{protocol:'SPI',search:'430m'}),'M146'));
assert.ok(has(filterAuditListings(rows,{protocol:'CAN'}),'M139'));
assert.ok(has(filterAuditListings(rows,{protocol:'RS485'}),'M139'));
assert.ok(!has(filterAuditListings(rows,{protocol:'CAN'}),'U160'));
assert.ok(!has(filterAuditListings(rows,{protocol:'CAN'}),'U085'));
assert.ok(has(filterAuditListings(rows,{protocol:'CAN-controller-logic'}),'U085'));
assert.equal(filterAuditListings(rows,{protocol:'SIM7028'}).length,0);
assert.equal(filterAuditListings(rows,{protocol:'1km (Open Area)'}).length,0);
console.log('12 actual inventory/filter boundary checks passed');
'''
            subprocess.run(['node', '--input-type=module', '-'], input=probe, text=True, cwd=ROOT, check=True)
            self.assertEqual(before, {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in snapshots})
        finally:
            output.write_bytes(original)


if __name__ == '__main__':
    unittest.main()
