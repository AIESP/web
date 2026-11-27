#!/usr/bin/env python3
"""CPU-only substitute for Three polygonOffset on coplanar photo surfaces.

Run after export-accessory-review.mjs and before render-accessory-review.py.
Production assets and the actual Three mesh/material checks are unchanged.
Blender ray tracing does not implement WebGL polygonOffset; translating only
the exported photo surface 0.003 mm along its exported normal approximates it.
"""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('scene', type=Path)
args = parser.parse_args()
for path in args.scene.glob('m5stack-*.json'):
    scene = json.loads(path.read_text())
    if 'cpuDecalSeparationMm' in scene:
        raise ValueError('Re-export scene before applying CPU-only offset again')
    count = 0
    for mesh in scene['geometry']:
        if not mesh['name'].endswith('-photo-surface'):
            continue
        mesh['vertices'] = [v + .003*n for v, n in zip(mesh['vertices'], mesh['normals'])]
        count += 1
    scene['cpuDecalSeparationMm'] = .003
    scene['cpuDecalSurfaceCount'] = count
    path.write_text(json.dumps(scene))
    print(scene['id'], count, 'CPU-only photo surfaces offset by 0.003 mm')
