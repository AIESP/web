#!/usr/bin/env python3
"""Pinned PNG bytes are reusable only when independently regenerated RGBA agrees."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
IDENTITY = 'm5stack-u017-pcba'
spec = importlib.util.spec_from_file_location('surfaces', ROOT / 'tools/rebuild-m5-unit-photo-surfaces.py')
surfaces = importlib.util.module_from_spec(spec)
spec.loader.exec_module(surfaces)


class ContainerTests(unittest.TestCase):
    def test_exact_regeneration_preserves_declared_container(self):
        with tempfile.TemporaryDirectory() as temporary:
            out = Path(temporary)
            receipt = surfaces.build(IDENTITY, out, ROOT)
            for texture in receipt['textures']:
                self.assertIn('exact regenerated RGBA equality', texture['containerPolicy'])
                self.assertEqual((out / IDENTITY / texture['file']).read_bytes(),
                                 (ROOT / 'web/platform/assets' / IDENTITY / texture['file']).read_bytes())

    def test_one_changed_reference_pixel_is_never_copied_even_with_a_matching_hash(self):
        with tempfile.TemporaryDirectory() as temporary:
            scratch = Path(temporary)
            source = scratch / 'source/web/platform/assets' / IDENTITY
            shutil.copytree(ROOT / 'web/platform/assets' / IDENTITY, source)
            name = 'pcb-rear-photo.png'
            with Image.open(source / name) as image:
                original = np.array(image.convert('RGBA'))
            changed = original.copy()
            changed[1, 1, 0] ^= 1
            Image.fromarray(changed).save(source / name)
            model_path = source / 'model.json'
            model = json.loads(model_path.read_text())
            model['artifacts'][name] = hashlib.sha256((source / name).read_bytes()).hexdigest()
            model_path.write_text(json.dumps(model))
            receipt = surfaces.build(IDENTITY, scratch / 'out', scratch / 'source')
            texture = next(row for row in receipt['textures'] if row['file'] == name)
            self.assertEqual(texture['containerPolicy'], 'newly encoded PNG')
            with Image.open(scratch / 'out' / IDENTITY / name) as image:
                self.assertTrue(np.array_equal(np.asarray(image.convert('RGBA')), original))


if __name__ == '__main__':
    unittest.main()
