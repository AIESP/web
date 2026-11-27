"""Run the registrar in a disposable catalog; real identities must survive reviews."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent


def entry(number, status='partial'):
    return dict(id=f'item-{number}', sku=f'U{number:03}', name=f'Fixture {number}', manufacturer='M5Stack',
                model=dict(id=f'real-behavior-{number}', status=status), parameters={'position': .5},
                connector=dict(type='HY2.0-4P', protocol='GPIO', voltage=5),
                knowledgeUrl=f'./knowledge/item-{number}.json')


def targets(rows):
    return [dict(id=row['id'], sku=row['sku'], name=row['name']) for row in rows]


class Registration(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory();self.root = Path(self.temp.name)
        self.tools = self.root / 'tools';self.tools.mkdir()
        for name in ['register-accessory-batch.py', 'accessory_batch_contract.py', 'm5_accessory_knowledge.py']:
            shutil.copy2(HERE / name, self.tools / name)
        for name in ['audit', 'connections', 'progress']:
            (self.tools / f'build-m5-accessory-{name}.py').write_text('# Fixture: independent catalog derivation is outside this test.\n')
        self.platform = self.root / 'web/platform';self.old = [entry(n) for n in range(1, 8)]
        self.new = [entry(n, 'visual-only') for n in range(8, 12)]
        self.write('catalog/accessories.json', dict(items=self.old))
        self.write('knowledge/index.json', dict(entries=[dict(id=row['id'], catalogId=row['id'], name='Previous title') for row in self.old]))
        for row in self.old + self.new:
            self.write(row['knowledgeUrl'][2:], dict(id=row['id'], catalogId=row['id'], kind='accessory',
                       title=row['name'], updatedAt='2026-01-01T00:00:00Z', sources=[]))

    def tearDown(self):self.temp.cleanup()

    def write(self, name, value):
        path = self.platform / name;path.parent.mkdir(parents=True, exist_ok=True);path.write_text(json.dumps(value) + '\n')

    def run_batch(self, payload, *, tail=False):
        path = self.root / 'entries.json';path.write_text(json.dumps(payload))
        return subprocess.run([sys.executable, str(self.tools / 'register-accessory-batch.py'), '058', str(path)] + (['--tail-batch'] if tail else []), text=True, capture_output=True)

    def test_review_only_and_mixed_keep_behavior_and_upsert_knowledge_once(self):
        result = self.run_batch(dict(items=[], processedItems=targets(self.old[:5])))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads((self.platform / 'catalog/accessories.json').read_text())['items'], self.old)
        result = self.run_batch(dict(items=self.new[:3], processedItems=targets(self.old[5:] + self.new[:3])))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads((self.platform / 'catalog/accessories.json').read_text())['items'], self.old + self.new[:3])
        index = json.loads((self.platform / 'knowledge/index.json').read_text())['entries']
        self.assertEqual(len(index), 10);self.assertEqual(len({row['catalogId'] for row in index}), 10)
        self.assertEqual([row['name'] for row in index[:7]], [row['name'] for row in self.old])

    def test_bad_later_source_does_not_partially_normalize_earlier_knowledge(self):
        for row, date in zip(self.old[:2], ['2026-01-01T00:00:00.125+00:00', '2999-01-01T00:00:00Z']):
            path = self.platform / row['knowledgeUrl'][2:];record = json.loads(path.read_text())
            record['sources'] = [dict(status='fetched', fetchedAt=date)];path.write_text(json.dumps(record))
        paths = [self.platform / 'catalog/accessories.json', self.platform / 'knowledge/index.json'] + [self.platform / row['knowledgeUrl'][2:] for row in self.old]
        before = {path: path.read_bytes() for path in paths}
        result = self.run_batch(dict(items=[], processedItems=targets(self.old[:5])))
        self.assertNotEqual(result.returncode, 0);self.assertIn('future', result.stderr)
        self.assertEqual({path: path.read_bytes() for path in paths}, before)

    def test_four_new_requires_explicit_tail(self):
        payload = dict(items=self.new, processedItems=targets(self.new))
        self.assertNotEqual(self.run_batch(payload).returncode, 0)
        result = self.run_batch(payload, tail=True);self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(json.loads((self.platform / 'catalog/accessories.json').read_text())['items']), 11)


if __name__ == '__main__':unittest.main()
