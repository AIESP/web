#!/usr/bin/env python3
"""Verify a bounded source-reference correction against portable published fixtures.

Uses retained, hashed inputs. No Git lookup, network or historical local checkout.
"""
import argparse, copy, gzip, hashlib, importlib.util, json, pathlib, tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
FIXTURES = ROOT / 'docs/platform/research/m5-relay-sourceid-fixtures'

def sha(data):
    return hashlib.sha256(data).hexdigest()

def corrected(value):
    if isinstance(value, dict):
        return {key: [('dimension-image' if ref == 'dimensions' else ref) for ref in item]
                if key == 'sourceIds' else corrected(item) for key, item in value.items()}
    if isinstance(value, list):
        return [corrected(item) for item in value]
    return value

def reference_rows(value, path='$'):
    if isinstance(value, dict):
        for key, item in value.items():
            if key == 'sourceIds':
                yield path + '.sourceIds', item
            else:
                yield from reference_rows(item, path + '.' + key)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from reference_rows(item, path + '[' + str(index) + ']')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    fixture_bytes = (FIXTURES / 'manifest.json').read_bytes()
    manifest = json.loads(fixture_bytes)
    spec = importlib.util.spec_from_file_location('relay_builder', ROOT / 'tools/rebuild-m5-accessory-batch18.py')
    builder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(builder)
    results = []
    with tempfile.TemporaryDirectory(prefix='relay-source-reference-check-') as scratch:
        scratch = pathlib.Path(scratch)
        for entry in manifest['items']:
            product_id = entry['id']
            source = ROOT / 'web/platform/assets' / product_id
            old = {}
            changed_references = {}
            for name, record in entry['snapshots'].items():
                compressed = (FIXTURES / record['file']).read_bytes()
                assert len(compressed) == record['gzipBytes'] and sha(compressed) == record['gzipSha256']
                original = gzip.decompress(compressed)
                assert len(original) == record['bytes'] and sha(original) == record['sha256']
                old[name] = json.loads(original)
                current = json.loads((source / name).read_bytes())
                assert current == corrected(old[name]), (product_id, name, 'change outside sourceIds')
                changed_references[name] = sum('dimensions' in refs for _, refs in reference_rows(old[name]))
                known = {row['id'] for row in current.get('sources', current.get('provenance', {}).get('sources', []))}
                for path, refs in reference_rows(current):
                    assert set(refs) <= known, (product_id, path, 'undefined source')
            plan = json.loads((source / 'model-plan.json').read_bytes())
            knowledge_bytes = (ROOT / 'web/platform/knowledge' / (product_id + '.json')).read_bytes()
            assert sha(knowledge_bytes) == entry['knowledgeSha256']
            knowledge = json.loads(knowledge_bytes)
            drawing = next(row for row in plan['sources'] if row['id'] == 'dimension-image')
            same_drawing = next(row for row in knowledge['sources'] if row['id'] == 'dimension-image')
            assert drawing['archiveName'] == same_drawing['archiveName'] == 'dimensions-0.jpg'
            assert drawing['sha256'] == same_drawing['sha256'] == plan['inputs']['dimensions-0.jpg']
            assert sha((source / 'dimensions-0.jpg').read_bytes()) == drawing['sha256']
            unchanged_files = []
            for record in entry['assetFiles']:
                if record['name'] in entry['snapshots']:
                    continue
                data = (source / record['name']).read_bytes()
                assert len(data) == record['bytes'] and sha(data) == record['sha256'], (product_id, record['name'])
                unchanged_files.append(record['name'])
            output = scratch / 'rebuilt' / product_id
            builder.build(product_id, source, output)
            actual_files = sorted(p.name for p in output.iterdir() if p.is_file())
            expected_files = sorted(record['name'] for record in entry['assetFiles'])
            assert actual_files == expected_files
            for name in expected_files:
                actual = (output / name).read_bytes()
                expected = (source / name).read_bytes()
                if name == 'model.json':
                    # Only dictionary insertion order in the computed artifacts table may vary.
                    # Exact key/value equality retains every filename and byte hash.
                    assert json.loads(actual) == json.loads(expected)
                else:
                    assert actual == expected, (product_id, name, 'offline rebuild drift')
            audit = json.loads((ROOT / 'docs/platform/evidence' / product_id / 'source-audit.json').read_bytes())
            assert audit['modelPlanSha256'] == sha((source / 'model-plan.json').read_bytes())
            assert audit['sourceReferenceCorrection']['originalAuditSha256'] == entry['sourceAuditOriginalSha256']
            # Reject a drawing link that does not identify the retained exact input.
            bad_source = scratch / 'negative' / product_id
            bad_source.mkdir(parents=True)
            bad = copy.deepcopy(plan)
            next(row for row in bad['sources'] if row['id'] == 'dimension-image')['sha256'] = '0' * 64
            (bad_source / 'model-plan.json').write_text(json.dumps(bad))
            rejected = False
            try:
                builder.build(product_id, bad_source, scratch / 'bad-output' / product_id)
            except AssertionError as error:
                assert str(error) == 'Dimension source/input mismatch'
                rejected = True
            assert rejected
            results.append({'id': product_id, 'modelSha256': sha((source / 'model.json').read_bytes()),
                            'planSha256': sha((source / 'model-plan.json').read_bytes()),
                            'changedSourceIdArrays': changed_references,
                            'unchangedAssetFiles': unchanged_files,
                            'offlineRebuiltFiles': len(expected_files),
                            'mismatchedDrawingSourceRejected': rejected})
    report = {'schemaVersion': 1, 'fixtureManifestSha256': sha(fixture_bytes),
              'checkerSha256': sha(pathlib.Path(__file__).read_bytes()),
              'builderSha256': sha((ROOT / 'tools/rebuild-m5-accessory-batch18.py').read_bytes()),
              'results': results, 'status': 'passed',
              'scope': 'Source references and exact offline artifact reproduction. Historical geometry, textures and knowledge are unchanged. No new pin1, mating, electrical, GPU or hardware acceptance.'}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('PASS: 3 exact-SKU source links; 48 files rebuilt; 3 wrong-source negatives rejected')

if __name__ == '__main__':
    main()
