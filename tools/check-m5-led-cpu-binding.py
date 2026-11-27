"""Verify retained rendered identities and the exact two-field plan-only change.

No historical Git object, network or original build directory is required.
"""
import gzip
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / 'docs/platform/research/m5-led-cpu-binding-fixtures'
sha = lambda b: hashlib.sha256(b).hexdigest()


def main():
    manifest = json.loads((FIXTURES / 'manifest.json').read_bytes())
    rows = []
    for item in manifest['items']:
        product_id = item['id']
        old = {}
        for name, record in item['snapshots'].items():
            packed = (FIXTURES / record['file']).read_bytes()
            assert len(packed) == record['gzipBytes'] and sha(packed) == record['gzipSha256']
            raw = gzip.decompress(packed)
            assert len(raw) == record['bytes'] and sha(raw) == record['sha256']
            old[name] = json.loads(raw)
        folder = ROOT / 'web/platform/assets' / product_id
        plan_bytes = (folder / 'model-plan.json').read_bytes()
        plan = json.loads(plan_bytes)
        expected_plan = dict(old['model-plan.json'])
        assert expected_plan.pop('dimensionsSourceId') == 'official-docs'
        expected_plan['dimensionsScope'] = 'Calculated inspection layout from nominal flexible span plus bounded estimated end assemblies; not official whole-product measurements'
        assert plan == expected_plan, 'A plan change outside the reviewed two fields is not metadata-only'
        expected_model = dict(old['model.json'])
        expected_model['artifacts'] = dict(expected_model['artifacts'])
        assert expected_model['artifacts']['model-plan.json'] == item['snapshots']['model-plan.json']['sha256']
        expected_model['artifacts']['model-plan.json'] = sha(plan_bytes)
        model_bytes = (folder / 'model.json').read_bytes()
        model = json.loads(model_bytes)
        assert model == expected_model, 'A model change outside the plan artifact hash is not authorized'
        for filename, digest in model['artifacts'].items():
            assert sha((folder / filename).read_bytes()) == digest, (product_id, filename)
        cpu = json.loads((ROOT / 'docs/platform/evidence' / product_id / 'cpu-review.json').read_bytes())
        assert cpu['modelSha256'] == sha(model_bytes)
        assert cpu['renderedModelSha256'] == item['snapshots']['model.json']['sha256']
        assert cpu['renderReceipt']['modelSha256'] == cpu['renderedModelSha256']
        assert cpu['detailReceipt']['modelSha256'] == cpu['renderedModelSha256']
        rows.append(dict(id=product_id, renderedModelSha256=cpu['renderedModelSha256'], currentModelSha256=sha(model_bytes), onlyModelChange='artifacts[model-plan.json]', onlyPlanChanges=['remove dimensionsSourceId', 'add dimensionsScope']))
    images = json.loads((ROOT / 'docs/platform/evidence/m5stack-led-five-current/retained-image-identities.json').read_bytes())
    for image in images['images']:
        path = ROOT / image['file']
        assert path.resolve().is_relative_to(ROOT)
        raw = path.read_bytes()
        assert sha(raw) == image['sha256'] and len(raw) == image['bytes']
    print(json.dumps(dict(schemaVersion='1', models=rows, retainedImagesIndependentlyRehashed=len(images['images']), historicalGitObjectsRequired=False, sourceModelChange='Only plan artifact identity; no runtime geometry, material, input or route change'), indent=2))


if __name__ == '__main__': main()
