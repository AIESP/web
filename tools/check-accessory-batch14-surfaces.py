#!/usr/bin/env python3
"""Sample actual Three-exported label/photo surfaces against their supports.

No browser, optical-registration, manufacturing-fit, or hidden PCB claim.
"""
import argparse, hashlib, json
from pathlib import Path
import numpy as np
import trimesh
from PIL import Image

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument('--scenes', type=Path, required=True)
ap.add_argument('--output', type=Path, required=True)
a = ap.parse_args()
# Same Moller-Trumbore inward-ray calculation as the earlier paper check.
def distances(surface, origins, direction):
    triangles = surface.vertices[surface.faces]
    v0 = triangles[:, 0]
    e1 = triangles[:, 1] - v0
    e2 = triangles[:, 2] - v0
    h = np.cross(direction, e2)
    det = np.einsum('ij,ij->i', e1, h)
    inv = np.divide(1., det, out=np.zeros_like(det), where=np.abs(det) > 1e-10)
    result = {}
    for i, origin in enumerate(origins):
        s = origin - v0
        u = np.einsum('ij,ij->i', s, h) * inv
        q = np.cross(s, e1)
        v = q @ direction * inv
        t = np.einsum('ij,ij->i', e2, q) * inv
        valid = (np.abs(det) > 1e-10) & (u >= -1e-7) & (v >= -1e-7) & (u + v <= 1 + 1e-7) & (t >= -1e-7)
        if valid.any(): result[i] = float(t[valid].min())
    return result

sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
results = []
for path in sorted(a.scenes.glob('m5stack-*.json')):
    data = json.loads(path.read_text())
    model = Path(data['sourceModelFile'])
    assert sha(model) == data['modelSha256'], 'Stale actual-Three export'
    geometries = {g['id']: g for g in data['geometry']}
    parts = {p['name']: p for p in data['variants']['original']}
    def mesh(part):
        g = geometries[part['id']]
        vertices = np.array(g['vertices']).reshape(-1, 3)
        faces = np.array(g['index']).reshape(-1, 3) if g['index'] else np.arange(len(vertices)).reshape(-1, 3)
        obj = trimesh.Trimesh(vertices, faces, process=False)
        obj.apply_transform(np.array(part['matrixWorld']).reshape(4, 4).T)
        return obj
    checks = []
    for name, part in parts.items():
        if name not in ['back-paper', 'front-paper', 'front-ink'] and not name.startswith('pcb-known-front-'): continue
        support = 'pcb-main' if name.startswith('pcb-known-front-') else 'housing-back' if name == 'back-paper' else 'housing-front'
        g = geometries[part['id']]
        shape = mesh(part)
        uv = np.array(g['uv']).reshape(-1, 2)
        tex = part['material']['map']
        prepared = a.scenes / 'textures' / (tex['id'] + '.png')
        image = Image.open(prepared if prepared.exists() else tex['sourceFile']).convert('RGBA')
        origins, samples = [], []
        # Interior barycentric samples on each actual triangle preserve holes and
        # concave photo clipping. Alpha is sampled from the exported texture.
        for indices in shape.faces:
            for i in range(14):
                for j in range(14-i):
                    weights = np.array([(i + 1/3)/14, (j + 1/3)/14, 1-(i+j+2/3)/14])
                    point = weights @ shape.vertices[indices]
                    tu, tv = weights @ uv[indices]
                    if not (0 <= tu <= 1 and 0 <= tv <= 1): continue
                    pixel = (min(image.width-1, int(tu*image.width)), min(image.height-1, int((1-tv)*image.height)))
                    if image.getpixel(pixel)[3] < 128: continue
                    origins.append(point)
                    samples.append(dict(uv=[float(tu), float(tv)], worldPointMm=point.tolist()))
        normal = shape.face_normals[0]
        assert np.allclose(shape.face_normals, normal, atol=1e-6), 'Planar texture required for support rays'
        inward = distances(mesh(parts[support]), np.array(origins), -normal)
        failed = [dict(sample=i, **samples[i], inwardDistanceMm=inward.get(i)) for i in range(len(origins)) if i not in inward or inward[i] > .1]
        assert origins, name + ': no opaque sample'
        checks.append(dict(surface=name, support=support, opaqueSamples=len(origins), alphaPixelsSha256=hashlib.sha256(image.tobytes()).hexdigest(), minInwardDistanceMm=min(inward.values()) if inward else None, maxInwardDistanceMm=max(inward.values()) if inward else None, unresolvedSamples=failed, sampleExamples=samples[:3], status='passed' if not failed else 'review-required'))
    numeric = json.loads((model.parent/'numeric-check.json').read_text())
    if 'hood-white-insert' in parts:
        coverage = numeric['sourceTriangleCoverage']
        assert coverage and all(c['duplicates']==0 and c['omissions']==0 and c['sourceTriangles']==c['representedTriangles'] for c in coverage), 'Curved CAD seat partition is incomplete'
        checks.append(dict(surface='hood-white-insert', method='Material partition of native curved CAD triangles; no new floating plane', sourceTriangleCoverage=coverage, manufacturerFidelity=numeric['manufacturerFidelity'], status='passed', limitation='Exact film material, thickness and corner trim unknown. Source CAD curvature is preserved; this is not an independent physical-fit measurement.'))
    results.append(dict(id=data['id'], modelSha256=data['modelSha256'], surfaces=checks))
output = dict(schemaVersion='1', method='Actual Three world matrices/triangle UV/texture alpha. Interior barycentric samples on each triangle, inward ray to named support, maximum0.1mm. Clipped PCB geometry preserves photo holes; curved native insert uses exact triangle coverage instead of planar rays. Unsampled pixels and optical fit unverified.', results=results)
a.output.parent.mkdir(parents=True, exist_ok=True)
a.output.write_text(json.dumps(output, indent=2)+'\n')
for r in results:
    for c in r['surfaces']: print(r['id'], c['surface'], c['status'], len(c.get('unresolvedSamples', [])))
assert all(c['status']=='passed' for r in results for c in r['surfaces']), 'Review required'
