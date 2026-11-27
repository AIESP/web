#!/usr/bin/env python3
"""Rebuild packet33 with explicit included-terminal preview limits.

The original geometry builder stays unchanged. U124 retains its dedicated
sorted-manifest glyph rebuild; the two terminal units add declared metadata.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def module(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'tools' / file)
    loaded = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


def main():
    base = module('batch33_geometry', 'rebuild-m5-accessory-batch33.py')
    glyph = module('batch33_glyph', 'rebuild-m5-u124-glyph.py')
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('id', choices=base.IDS + ['all'])
    p.add_argument('--output', type=Path, required=True)
    a = p.parse_args()
    for ident in base.IDS if a.id == 'all' else [a.id]:
        source = ROOT / 'web/platform/assets' / ident
        target = a.output / ident
        plan = json.loads((source / 'model-plan.json').read_text())
        model, verification = glyph.build(source, target) if ident.endswith('u124') else base.build(ident, source, target)
        if 'modelCompleteness' in plan:
            pinned = plan['metadataRebuildTool']
            assert hashlib.sha256((ROOT / pinned['file']).read_bytes()).hexdigest() == pinned['sha256']
            completeness = plan['modelCompleteness']
            assert completeness['status'] == 'partial' and completeness['fullIncludedProductModeled'] is False
            omitted = plan['omittedFunctionalComponents']
            assert len(omitted) == 1 and omitted[0]['quantity'] == 1 and omitted[0]['excludedAsConsumable'] is False
            model['completeness'] = completeness
            model['omittedComponents'] = omitted
            base.write(target / 'model.json', model)
            verification['modelSha256'] = hashlib.sha256((target / 'model.json').read_bytes()).hexdigest()
        print(ident, verification['modelSha256'])


if __name__ == '__main__':
    main()
