"""Exercise accounting and preservation boundaries, without real catalog writes."""
import copy
import unittest
from accessory_batch_contract import partition_batch, validate_catalog_transition


def entry(number, status='partial'):
    return dict(id=f'item-{number}', sku=f'U{number:03}', name=f'Fixture {number}', manufacturer='M5Stack',
                model=dict(id=f'real-behavior-{number}', status=status), parameters={'position': .5},
                connector=dict(type='HY2.0-4P', protocol='GPIO', voltage=5),
                knowledgeUrl=f'./knowledge/item-{number}.json')


def targets(rows):
    return [dict(id=row['id'], sku=row['sku'], name=row['name']) for row in rows]


class ProcessedBatches(unittest.TestCase):
    def setUp(self):
        self.old = [entry(n) for n in range(1, 8)]
        self.new = [entry(n, 'visual-only') for n in range(8, 13)]

    def test_legacy_five_new_format_is_unchanged(self):
        for payload in [self.new, {'items': self.new}]:
            self.assertEqual(validate_catalog_transition(self.old, self.old + self.new, payload), (self.new, self.new))

    def test_five_reviews_have_zero_new_and_preserve_real_behavior(self):
        after = copy.deepcopy(self.old);after[0]['model']['completeness'] = {'status': 'partial'}
        payload = {'items': [], 'processedItems': targets(self.old[:5]), 'newCount': 0, 'processedCount': 5}
        self.assertEqual(validate_catalog_transition(self.old, after, payload), ([], payload['processedItems']))
        self.assertEqual(after[0]['model']['id'], 'real-behavior-1')

    def test_mixed_three_new_and_two_reviewed_are_five_targets(self):
        payload = {'items': self.new[:3], 'processedItems': targets(self.old[:2] + self.new[:3]), 'newCount': 3, 'processedCount': 5}
        validate_catalog_transition(self.old, self.old + self.new[:3], payload,
                                    target_skus={row['sku'] for row in self.old + self.new})

    def test_reviews_cannot_be_new_or_change_runtime_routing(self):
        with self.assertRaises(ValueError):validate_catalog_transition(self.old, self.old, self.old[:5])
        payload = {'items': [], 'processedItems': targets(self.old[:5])}
        for change in ['model', 'status', 'parameters', 'connector', 'knowledge']:
            after = copy.deepcopy(self.old)
            if change == 'model':after[0]['model']['id'] = 'visual-only'
            elif change == 'status':after[0]['model']['status'] = 'visual-only'
            elif change == 'parameters':after[0]['parameters']['position'] = 1
            elif change == 'connector':after[0]['connector']['voltage'] = 3.3
            else:after[0]['knowledgeUrl'] = './knowledge/other.json'
            with self.subTest(change=change), self.assertRaises(ValueError):
                validate_catalog_transition(self.old, after, payload)

    def test_duplicates_mismatched_counts_and_missing_targets_fail(self):
        valid = {'items': self.new[:3], 'processedItems': targets(self.old[:2] + self.new[:3])}
        for change in ['duplicate-id', 'duplicate-sku', 'mismatch-sku', 'new-not-processed', 'new-count', 'boolean-count', 'processed-count', 'unknown-review']:
            payload = copy.deepcopy(valid)
            if change == 'duplicate-id':payload['processedItems'][0] = payload['processedItems'][1]
            elif change == 'duplicate-sku':payload['processedItems'][0]['sku'] = payload['processedItems'][1]['sku']
            elif change == 'mismatch-sku':payload['processedItems'][-1]['sku'] = 'WRONG'
            elif change == 'new-not-processed':payload['processedItems'][-1] = targets([self.old[4]])[0]
            elif change == 'new-count':payload['newCount'] = 5
            elif change == 'boolean-count':payload['newCount'] = True
            elif change == 'processed-count':payload['processedCount'] = 3
            else:payload['processedItems'][0] = {'id': 'missing', 'sku': 'MISSING'}
            with self.subTest(change=change), self.assertRaises(ValueError):
                validate_catalog_transition(self.old, self.old + self.new[:3], payload)

    def test_four_is_only_an_explicit_final_tail(self):
        payload = {'items': self.new[:4], 'processedItems': targets(self.new[:4])}
        with self.assertRaises(ValueError):partition_batch(payload)
        validate_catalog_transition(self.old, self.old + self.new[:4], payload, tail_batch=True)
        with self.assertRaises(ValueError):partition_batch({'items': [], 'processedItems': []}, tail_batch=True)
        with self.assertRaises(ValueError):partition_batch(self.new, tail_batch=True)

    def test_undeclared_additions_removals_and_scope_changes_fail(self):
        payload = {'items': self.new[:3], 'processedItems': targets(self.old[:2] + self.new[:3])}
        for after in [self.old + self.new[:4], self.old[1:] + self.new[:3]]:
            with self.assertRaises(ValueError):validate_catalog_transition(self.old, after, payload)
        with self.assertRaises(ValueError):
            validate_catalog_transition(self.old, self.old + self.new[:3], payload, target_skus={row['sku'] for row in self.new})


if __name__ == '__main__':unittest.main()
