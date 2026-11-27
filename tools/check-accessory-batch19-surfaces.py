#!/usr/bin/env python3
"""Sample actual Three-exported label/photo surfaces against their supports.

Batch019: no browser, optical-registration, manufacturing-fit or hidden PCB claim.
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
        if name not in ['back-paper', 'front-paper', 'potentiometer-face'] and not name.startswith('probe-known-'): continue
        support = 'pcb-main' if name.startswith('probe-known-') else 'potentiometer-body' if name=='potentiometer-face' else 'housing-back' if name=='back-paper' else 'front-print-film' if 'front-print-film' in parts else 'housing-front'
        g = geometries[part['id']]
        shape = mesh(part)
        uv = np.array(g['uv']).reshape(-1, 2)
        tex = part['material']['map']
        prepared = a.scenes / 'textures' / (tex['id'] + '.png')
        image = Image.open(prepared if prepared.exists() else tex['sourceFile']).convert('RGBA')
        origins, samples = [], []
        # Interior barycentric samples on each actual triangle preserve holes and
        # concave photo clipping. Alpha is sampled from the exported texture.
        subdivisions=3 if name.startswith('probe-known-') else 14
        for indices in shape.faces:
            for i in range(subdivisions):
                for j in range(subdivisions-i):
                    weights = np.array([(i + 1/3)/subdivisions, (j + 1/3)/subdivisions, 1-(i+j+2/3)/subdivisions])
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
        if support=='front-print-film':
            backing=distances(mesh(parts['housing-front']),np.array(origins),-normal)
            checks[-1]['carrierBacking']=dict(nativeSupport='housing-front',missingCadSamples=len(origins)-len(backing),cadDistancesMm={str(i):backing.get(i)for i in range(len(origins))},interpretation='Continuous source-visible print spans native cap opening on an explicit0.10mm film estimate. Underlying backing/adhesive/span mechanics remain unknown; this does not certify physical fit.')
    if 'probe-known-front' in parts:
        meta=json.loads(model.read_text());holes=meta['photoCalibration']['worldHoleCentresMm'];origins=np.array([[x,y,9.]for x,y in holes]);frontOrigins=np.array([[x,y,-1.]for x,y in holes]);proof=[]
        for name in ['pcb-main','probe-known-front','probe-known-back']:
            obj=mesh(parts[name]);down=distances(obj,origins,np.array([0.,0.,-1.]));up=distances(obj,frontOrigins,np.array([0.,0.,1.]));assert not down and not up,'Probe has a blind/painted-only hole: '+name
            proof.append(dict(part=name,holes=len(holes),directionChecks=2*len(holes),throughRays='all clear'))
        checks.append(dict(surface='probe-perforations',status='passed',throughHoleChecks=proof,limitation='38source-visible perforation positions/0.33mm radius are photo estimates, not native PCB/drill metrology.'))
    results.append(dict(id=data['id'], modelSha256=data['modelSha256'], surfaces=checks))
output = dict(schemaVersion='1', method='Actual Three world matrices/triangle UV/texture alpha. Interior barycentric samples on each triangle, inward ray to named support, maximum0.1mm. Clipped probe geometry preserves contour/holes;38perforations are additionally cast through actual board and both photo faces in both directions. Film support and native backing are reported separately. Unsampled pixels and optical fit unverified.', results=results)
a.output.parent.mkdir(parents=True, exist_ok=True)
a.output.write_text(json.dumps(output, indent=2)+'\n')
for r in results:
    for c in r['surfaces']: print(r['id'], c['surface'], c['status'], len(c.get('unresolvedSamples', [])))
assert all(c['status']=='passed' for r in results for c in r['surfaces']), 'Review required'
