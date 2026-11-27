#!/usr/bin/env python3
"""Check three paper source links and full frozen-input rebuilds without Git/network."""
import argparse, copy, gzip, hashlib, importlib.util, json, pathlib, platform, sys, tempfile
ROOT = pathlib.Path(__file__).resolve().parents[1]
FIXTURES = ROOT / 'docs/platform/research/m5-paper-sourceid-fixtures'
sys.path.insert(0, str(ROOT / 'tools'))
from accessory_expansion_asset import Asset

def sha(data):
    return hashlib.sha256(data).hexdigest()

def references(value):
    if isinstance(value, dict):
        for key, item in value.items():
            if key == 'sourceIds':
                yield item
            else:
                yield from references(item)
    elif isinstance(value, list):
        for item in value:
            yield from references(item)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    manifest_bytes = (FIXTURES / 'manifest.json').read_bytes()
    manifest = json.loads(manifest_bytes)
    spec = importlib.util.spec_from_file_location('batch40', ROOT / 'tools/rebuild-accessory-expansion-batch40.py')
    builder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(builder)
    results = []
    with tempfile.TemporaryDirectory(prefix='paper-source-reference-check-') as scratch:
        for entry in manifest['items']:
            folder = ROOT / 'web/platform/assets' / entry['id']
            record = entry['snapshots']['model.json']
            packed = (FIXTURES / record['file']).read_bytes()
            assert len(packed) == record['gzipBytes'] and sha(packed) == record['gzipSha256']
            original_bytes = gzip.decompress(packed)
            assert len(original_bytes) == record['bytes'] and sha(original_bytes) == record['sha256']
            original = json.loads(original_bytes)
            known = {row['id'] for row in original['provenance']['sources']}
            assert 'manufacturer-cad' not in known
            assert entry['scaleSourceId'] in known
            expected = copy.deepcopy(original)
            label = next(row for row in expected['derivedParts'] if row['id'] == entry['labelId'])
            assert label['kind'] == 'label' and label['basis'] == 'image-measurement'
            assert label['sourceIds'][1] == 'manufacturer-cad'
            label['sourceIds'][1] = entry['scaleSourceId']
            current_bytes = (folder / 'model.json').read_bytes()
            current = json.loads(current_bytes)
            assert current == expected, 'Change outside three exact paper source references'
            for refs in references(current):
                assert set(refs) <= known
            plan_bytes = (folder / 'model-plan.json').read_bytes()
            assert sha(plan_bytes) == entry['planSha256']
            plan = json.loads(plan_bytes)
            assert plan['dimensionsSourceId'] == entry['scaleSourceId']
            for item in entry['assetFiles']:
                data = (folder / item['name']).read_bytes()
                assert len(data) == item['bytes'] and sha(data) == item['sha256']
            output = pathlib.Path(scratch) / entry['id']
            builder.build(entry['id'], output)
            assert sorted(p.name for p in output.iterdir()) == sorted(p.name for p in folder.iterdir())
            for path in folder.iterdir():
                data = (output / path.name).read_bytes()
                if path.name == 'model.json':
                    assert json.loads(data) == current
                else:
                    assert data == path.read_bytes(), (entry['id'], path.name, 'offline rebuild changed bytes')
            results.append({'id': entry['id'], 'labelId': entry['labelId'],
                            'scaleSourceId': entry['scaleSourceId'],
                            'modelSha256': sha(current_bytes), 'unchangedPlanSha256': sha(plan_bytes),
                            'unchangedAssetFiles': len(entry['assetFiles']),
                            'offlineRebuiltFiles': len(list(folder.iterdir())),
                            'allCurrentReferencesResolve': True})
    # Reject an absent ruler or photograph before cropping or writing a label.
    negatives = []
    for missing in ['photo', 'scale']:
        asset = Asset.__new__(Asset)
        asset.plan = {'sources': [{'id': 'photo-0'}, {'id': 'official-docs'}],
                      'dimensionsSourceId': 'missing' if missing == 'scale' else 'official-docs'}
        asset.derived = []
        asset.crop = lambda *a, **k: (_ for _ in ()).throw(RuntimeError('Crop must not run'))
        rejected = False
        try:
            asset.paper('test-paper', 9 if missing == 'photo' else 0, [0, 0, 1, 1], [1, 1], [0, 0, 0])
        except AssertionError as error:
            assert str(error) == 'Paper requires retained photo and actual size source'
            rejected = True
        assert rejected and asset.derived == []
        negatives.append({'missing': missing, 'rejectedBeforeCrop': True})
    report = {'schemaVersion': 1, 'fixtureManifestSha256': sha(manifest_bytes),
              'checkerSha256': sha(pathlib.Path(__file__).read_bytes()),
              'helperSha256': sha((ROOT / 'tools/accessory_expansion_asset.py').read_bytes()),
              'results': results, 'negativeCases': negatives, 'status': 'passed',
              'environment': {'python': platform.python_version(),
                              'cadquery': sys.modules['cadquery'].__version__,
                              'OCP': sys.modules['OCP'].__version__,
                              'numpy': sys.modules['numpy'].__version__,
                              'trimesh': sys.modules['trimesh'].__version__,
                              'Pillow': sys.modules['PIL'].__version__},
              'scope': 'Three paper source links only. No fabricated CAD source; unchanged geometric/texture/plan inputs. Full offline regeneration checked. No new physical, electrical, GPU or behavior acceptance.'}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('PASS: 3 paper source links, all files rebuilt, 2 absent-source negatives rejected')

if __name__ == '__main__':
    main()
