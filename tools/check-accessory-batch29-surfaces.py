#!/usr/bin/env python3
"""Sample actual Three-exported label/photo surfaces against their supports.

Batch029: no browser, optical-registration, manufacturing-fit or hidden PCB claim.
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
        support = ('back-print-film' if 'back-print-film' in parts else 'housing-back') if name == 'back-paper' else 'housing-front' if name == 'front-ir-sticker' else 'pcb-main' if name.startswith('pcb-known-') else 'input-capacitor' if name == 'capacitor-top-appearance' else 'visible-inductor' if name == 'inductor-top-appearance' else 'ultrasonic-diaphragm-'+name.rsplit('-',1)[-1] if name.startswith('ultrasonic-mesh-appearance-') else None
        if support is None: continue
        g = geometries[part['id']]
        shape = mesh(part)
        uv = np.array(g['uv']).reshape(-1, 2)
        tex = part['material']['map']
        prepared = a.scenes / 'textures' / (tex['id'] + '.png')
        image = Image.open(prepared if prepared.exists() else tex['sourceFile']).convert('RGBA')
        origins, samples = [], []
        # Interior barycentric samples on each actual triangle preserve holes and
        # concave photo clipping. Alpha is sampled from the exported texture.
        subdivisions=3 if name.startswith('pcb-known-') else 14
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
        if support in ['front-print-film','back-print-film']:
            native='housing-back'if support=='back-print-film'else'housing-front'
            backing=distances(mesh(parts[native]),np.array(origins),-normal)
            checks[-1]['carrierBacking']=dict(nativeSupport=native,estimatedFilmThicknessMm=.1,ordinarySeatDistanceMm=.125,missingCadSamples=len(origins)-len(backing),beyondOrdinarySeatSamples=len([v for v in backing.values()if v>.135])+len(origins)-len(backing),maxCadDistanceMm=max(backing.values())if backing else None,cadDistancesMm={str(i):backing.get(i)for i in range(len(origins))},interpretation='Continuous source-visible print spans native rear aperture on an explicit0.10mm film. Underlying backing/adhesive/span mechanics remain unknown; this does not certify physical fit.')
    if 'dc-input-jack' in parts:
        points=np.array([[1.4*np.cos(t),20.5,6.4+1.4*np.sin(t)]for t in np.arange(4)*np.pi/2]);rays=distances(mesh(parts['dc-input-jack']),points,np.array([0.,-1.,0.]));failed=[dict(sample=i,worldPointMm=points[i].tolist(),firstPlasticDistanceMm=rays.get(i))for i in range(len(points))if i not in rays or rays[i]<8]
        checks.append(dict(surface='dc-one-open-cavity',status='passed'if not failed else'review-required',samples=len(points),firstPlasticDistancesMm={str(i):rays.get(i)for i in range(len(points))},unresolvedSamples=failed,limitation='Display cavity around a separately modeled center pin only; not physical fit/depth, voltage or polarity acceptance.'))
    if 'switch-blue-body' in parts:
        body,pcb=mesh(parts['switch-blue-body']),mesh(parts['pcb-main']);gap=float(body.bounds[0,2]-pcb.bounds[1,2]);points=np.array([[x+dx,8.376+dy,8.2]for x in[-4.75,4.75]for dx,dy in[(0,0),(.6,0),(-.6,0),(0,.6),(0,-.6)]]);rays=distances(trimesh.util.concatenate([body,pcb]),points,np.array([0.,0.,-1.]));failed=[dict(sample=i,worldPointMm=points[i].tolist(),hitDistanceMm=value)for i,value in rays.items()]
        if gap<.09:failed.append(dict(boardToSwitchGapMm=gap,reason='Estimated switch body intersects the estimated board'))
        checks.append(dict(surface='switch-estimated-seat-and-two-bores',status='passed'if not failed else'review-required',samples=len(points),bodyToBoardGapMm=gap,unresolvedSamples=failed,limitation='Actual display body and placeholder board only: separate vertical seats and two clear estimated mounting bores. Native case/printed cover are excluded from these rays; this is not a claim of full-assembly throughholes, contact force or manufacturing fit. Three visible metal tabs bridge body/board as explicit photo estimates.'))
    results.append(dict(id=data['id'], modelSha256=data['modelSha256'], surfaces=checks))
output = dict(schemaVersion='1', method='Actual Three world matrices/triangle UV/texture alpha. Interior barycentric samples on each triangle, inward ray to named support, maximum0.1mm. Clipped known board geometry preserves contour/holes. DC jack receives4 inward rays around its separate center pin; this validates display geometry only. Film support and native backing are reported separately. Unsampled pixels and optical fit unverified.', results=results)
a.output.parent.mkdir(parents=True, exist_ok=True)
a.output.write_text(json.dumps(output, indent=2)+'\n')
for r in results:
    for c in r['surfaces']: print(r['id'], c['surface'], c['status'], len(c.get('unresolvedSamples', [])))
assert all(c['status']=='passed' for r in results for c in r['surfaces']), 'Review required'
