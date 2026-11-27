#!/usr/bin/env python3
"""Sample actual Three-exported label/photo surfaces against their supports.

Batch039: no browser, optical-registration, manufacturing-fit or hidden PCB claim.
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
        support = None
        if name.endswith('-photo-surface') and name[:-14] in parts:support=name[:-14]
        elif name=='grove-pin-paper':support='housing-back'
        elif name=='pwr485-pin-paper':support='pwr485-fixed-header'
        elif name=='back-paper':support='back-print-film'if 'back-print-film'in parts else'housing-back'
        elif name=='front-paper':support='front-print-film'
        elif name.startswith('pcb-known-'):support='pcb-main'
        elif name.endswith('-source-face'):
            support={'usb-roof-source-face':'usb-a-metal-shell','hdmi-roof-source-face':'hdmi-a-metal-shell','microsd-roof-source-face':'microsd-metal-shell'}.get(name,name.removesuffix('-source-face'))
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
        subdivisions=3 if name.startswith('pcb-')or name.endswith('-photo-surface')else 14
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
            checks[-1]['carrierBacking']=dict(nativeSupport=native,estimatedFilmThicknessMm=.1,ordinarySeatDistanceMm=.125,missingCadSamples=len(origins)-len(backing),beyondOrdinarySeatSamples=len([v for v in backing.values()if v>.135])+len(origins)-len(backing),maxCadDistanceMm=max(backing.values())if backing else None,cadDistancesMm={str(i):backing.get(i)for i in range(len(origins))},interpretation='Continuous source-visible print spans native source cutouts on an explicit0.10mm film. Underlying backing/adhesive/span mechanics remain unknown; this does not certify physical fit.')
    # Lite native-window constrained grids replace the old proxy-only grid.
    # The exact old8.1Grove/1.7HT points remain expected boundary negatives in
    # verify-roller485-lite-port-window.py; they are NOT reported as passing.
    # Independently open visual mating cavities; real pin1/depth/fit unknown.
    def cavity(name,points,direction,min_distance,label):
        rays=distances(mesh(parts[name]),np.array(points),np.array(direction,dtype=float));failed=[dict(sample=i,worldPointMm=list(points[i]),firstMaterialDistanceMm=rays.get(i))for i in range(len(points))if i not in rays or rays[i]<min_distance]
        checks.append(dict(surface=label,support=name,samples=len(points),firstMaterialDistancesMm={str(i):rays.get(i)for i in range(len(points))},unresolvedSamples=failed,status='passed'if not failed else'review-required',limitation='ActualThree displaycavity only; dimensions/depth/supplier/pin1 andphysical/electricalmating unverified.'))
    if 'motor-fixed-header'in parts:cavity('motor-fixed-header',[[x,29,z]for x in[-5,0,5]for z in[3.8,6.2,8.2]],[0,-1,0],7,'hbridge-fixed-ht396-open-cavity')
    if 'pwr485-fixed-header'in parts:
        sockets=[mesh(part)for part in data['variants']['original']if part['name']=='grove-main'or part['name'].startswith('socket-')];obj=trimesh.util.concatenate(sockets);points=np.array([[-21,y,z]for y in[-3,0,3]for z in[3.25,6.55]]);rays=distances(obj,points,np.array([1.,0.,0.]));failed=[dict(sample=i,worldPointMm=points[i].tolist(),firstMaterialDistanceMm=rays.get(i))for i in range(len(points))if i not in rays or rays[i]<4.]
        checks.append(dict(surface='roller-side-grove-source-direction-open-cavity',samples=len(points),firstMaterialDistancesMm={str(i):rays.get(i)for i in range(len(points))},unresolvedSamples=failed,status='passed'if not failed else'review-required',limitation='Actualsocket mouth faces source-X aperture, wideaxisY; six displayrays, not a verified cableanchor/pin1/mating.'))
    if 'pwr485-fixed-header'in parts:cavity('pwr485-fixed-header',[[x,-21,z]for x in[-5,0,5]for z in[2.3,4.2,6.7]],[0,1,0],7,'roller-pwr485-fixed-ht396-open-cavity')
    if 'native-grove-housings'in parts:
        cavity('native-grove-housings',[[x,y,-1]for x in[-3.55,3.55]for y in[-9.5,-7.5,-5.5]],[0,0,1],2,'neco-two-native-grove-open-cavities')
    if 'usb-a-metal-shell'in parts:
        cavity('usb-a-metal-shell',[[x,-32.5,z]for x in[-4,0,4]for z in[10.4,11.5]],[0,1,0],7,'usb-a-open-metal-cavity')
        cavity('hdmi-a-metal-shell',[[x,32.5,z]for x in[-4,0,4]for z in[10.5,13.5]],[0,-1,0],7,'hdmi-a-open-metal-cavity')
        cavity('microsd-metal-shell',[[10.5,y,7.8]for y in[-12,-8,-4]],[-1,0,0],10,'microsd-empty-side-entry-cavity')
        cavity('fpc24-housing',[[x,-11.3,9.9]for x in[-4,0,4]],[0,1,0],2.5,'fpc24-unplugged-open-cavity')
        cavity('touch6-housing',[[10,y,9.8]for y in[.5,2.3]],[-1,0,0],2,'touch6-unplugged-open-cavity')
    if 'sma-brass-shaft'in parts:
        names=['sma-brass-shaft','sma-retaining-hex','sma-thread-appearance','sma-dielectric','sma-female-contact'];obj=trimesh.util.concatenate([mesh(parts[n])for n in names]);points=np.array([[.12*np.cos(t),40.1,4+.12*np.sin(t)]for t in np.arange(4)*np.pi/2]);rays=distances(obj,points,np.array([0.,-1.,0.]));failed=[dict(sample=i,worldPointMm=points[i].tolist(),firstSolidDistanceMm=rays.get(i))for i in range(len(points))if i not in rays or rays[i]<2.]
        checks.append(dict(surface='nbiot-sma-recessed-female-center',samples=len(points),firstSolidDistancesMm={str(i):rays.get(i)for i in range(len(points))},unresolvedSamples=failed,status='passed'if not failed else'review-required',limitation='Empty female hole/annularcontact/insulator only; supplied functionalantenna omitted. No physicalmating/RFroute acceptance.'))
    results.append(dict(id=data['id'],modelSha256=data['modelSha256'],surfaces=checks))
output=dict(schemaVersion='1',method='ActualThree worldmeshes/UV/alpha. Interiorbarycentric rays to named support max0.1mm; nativeCAD photodecals sampled against their retained sourcefaces, no substituteplane. Sourcepaperfilm versus nativeplastic backing separated. Independent socket/cavity rays validate displayopenings, not physicalmating, optics orruntime. Unsampledpixels/hiddenrelief unverified.',results=results)
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(output,indent=2)+'\n')
for r in results:
    for c in r['surfaces']:print(r['id'],c['surface'],c['status'],len(c.get('unresolvedSamples',[])))
assert all(c['status']=='passed'for r in results for c in r['surfaces']),'Reviewrequired'
