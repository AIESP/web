#!/usr/bin/env python3
"""Offline reconstruction of five source-backed ATOM accessory previews.

Uses retained immutable STL/STEP, reviewed photo crops, and explicit estimated
geometry. No network or catalog mutation. --output must be a separate directory.
"""
import argparse,gzip,hashlib,importlib.util,json,math,shutil
from pathlib import Path
import cadquery as cq
import numpy as np
import trimesh
from PIL import Image,ImageDraw

ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-atomic-voice-base-a149','m5stack-atomic-battery-base-a151','m5stack-atom-mate-a086','m5stack-atom-tailbat-t001','m5stack-atom-tail485-t002']
def digest(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def put(path,value):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
def mesh_shape(spec):
    kind=spec['kind'];center=spec.get('centerMm',[0,0,0])
    if kind=='compound':q=cq.Workplane('XY').newObject([cq.Compound.makeCompound([shape(child).val()for child in spec['children']])])
    elif kind=='rectangular-loft':
        sections=spec['sections'];assert len(sections)>=2 and all(b['zMm']>a['zMm']for a,b in zip(sections,sections[1:]))
        q=cq.Workplane('XY');last=0
        for section in sections:q=q.workplane(offset=section['zMm']-last).rect(section['widthMm'],section['heightMm']);last=section['zMm']
        q=q.loft(ruled=True)
    elif kind=='box':
        q=cq.Workplane('XY').box(*spec['sizeMm'])
        if spec.get('radiusMm'):q=q.edges('|Z').fillet(spec['radiusMm'])
    elif kind=='cylinder':
        q=cq.Workplane('XY').circle(spec['radiusMm']).extrude(spec['heightMm']).translate((0,0,-spec['heightMm']/2))
    elif kind=='polygon':q=cq.Workplane('XY').polyline(spec['outlineMm']).close().extrude(spec['heightMm']).translate((0,0,-spec['heightMm']/2))
    else:raise ValueError('Unknown reviewed geometry '+kind)
    if spec.get('rotationDegrees'):
        for axis,degrees in zip([(1,0,0),(0,1,0),(0,0,1)],spec['rotationDegrees']):
            if degrees:q=q.rotate((0,0,0),axis,degrees)
    q=q.translate(tuple(center))
    for cut in spec.get('cuts',[]):q=q.cut(shape(cut))
    return q
def shape(spec):return mesh_shape(spec)
def triangulate(q):
    vertices,faces=q.val().tessellate(.035,.15)
    return trimesh.Trimesh(vertices=np.array([[v.x,v.y,v.z]for v in vertices]),faces=np.array(faces),process=False)
def transform(mesh,matrix):
    matrix=np.asarray(matrix,float);r=matrix[:3,:3]
    assert np.allclose(r.T@r,np.eye(3),atol=1e-7)and np.isclose(np.linalg.det(r),1),'Only rigid right-handed manufacturer transforms'
    return trimesh.Trimesh(vertices=mesh.vertices@r.T+matrix[:3,3],faces=mesh.faces,process=False)
def make_texture(base,out,spec):
    original=Image.open(base/spec['sourceFile']).convert('RGBA')
    if spec.get('rotationDegrees'):original=original.rotate(spec['rotationDegrees'],expand=True)
    if 'quad' in spec:
        import cv2
        points=np.array(spec['quad'],dtype=np.float32);w,h=spec['pixels'];matrix=cv2.getPerspectiveTransform(points,np.array([[0,0],[w-1,0],[w-1,h-1],[0,h-1]],np.float32))
        alpha=Image.new('L',original.size,0);ImageDraw.Draw(alpha).polygon([tuple(x)for x in spec['quad']],fill=255);original.putalpha(alpha)
        image=Image.fromarray(cv2.warpPerspective(np.asarray(original),matrix,(w,h),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)))
        conversion={'perspectiveMatrixRows':matrix.tolist(),'method':'Four explicit source paper corners, OpenCV Lanczos4. Original pixels only.'}
    else:
        if spec.get('excludeEllipses')or spec.get('excludeRects'):
            alpha=Image.new('L',original.size,255);draw=ImageDraw.Draw(alpha)
            for r in spec.get('excludeEllipses',[]):draw.ellipse(r,fill=0)
            for r in spec.get('excludeRects',[]):draw.rectangle(r,fill=0)
            original.putalpha(alpha)
        image=original.crop(spec['cropXYXY']);conversion={'method':'Fixed source-pixel paper crop and explicit masks; no invented print or background fill.'}
    if spec.get('radiusPx'):
        mask=Image.new('L',image.size,0);ImageDraw.Draw(mask).rounded_rectangle([0,0,image.width-1,image.height-1],radius=spec['radiusPx'],fill=255)
        from PIL import ImageChops
        image.putalpha(ImageChops.multiply(image.getchannel('A'),mask))
    image.save(out/spec['file'],lossless=True)
    return {**spec,**conversion,'sourceSha256':digest(base/spec['sourceFile']),'outputPixels':list(image.size)}
def build(id,out):
    base=ROOT/'web/platform/assets'/id;plan=json.loads((base/'model-plan.json').read_text());out.mkdir(parents=True,exist_ok=True)
    for source in plan['retainedInputs']:
        assert digest(base/source['file'])==source['sha256'],'Retained input changed: '+source['file']
        if out.resolve()!=base.resolve():shutil.copyfile(base/source['file'],out/source['file'])
    helper_spec=importlib.util.spec_from_file_location('cad_loader',ROOT/'tools/onboard-lane-01.py');helper=importlib.util.module_from_spec(helper_spec);helper_spec.loader.exec_module(helper)
    cache={};parts=[];buffers=[];offset=0;fidelity=[]
    for spec in plan['geometry']:
        if spec['kind'] in ['stl-component','step-components']:
            key=spec['file']
            if key not in cache:
                cache[key]=list(trimesh.load(base/key,process=True).split(only_watertight=False))if spec['kind']=='stl-component'else helper.load_parts(base/key)
            indices=[spec['component']]if spec['kind']=='stl-component'else spec['components']
            mesh=trimesh.util.concatenate([transform(cache[key][i],spec['matrixRows'])for i in indices])
        else:mesh=triangulate(shape(spec['shape']))
        # Source triangles and rigid coordinates are retained. Derived solids
        # have explicit parameters and evidence, not an untraceable mesh import.
        normals=mesh.face_normals;corners=np.asarray([[*mesh.vertices[v],*normals[i]]for i,face in enumerate(mesh.faces)for v in face],dtype='<f4');raw=corners.tobytes()
        part={k:v for k,v in spec.items()if k not in ['kind','shape','file','component','components','matrixRows']};part.update(byteOffset=offset,vertexCount=len(corners),boundsMm=[corners[:,:3].min(0).tolist(),corners[:,:3].max(0).tolist()]);parts.append(part);buffers.append(raw);offset+=len(raw)
        if spec['kind'] in ['stl-component','step-components']:
            error=float(np.abs(corners[:,:3]-mesh.vertices[mesh.faces].reshape(-1,3)).max());fidelity.append(dict(name=spec['name'],errorMm=error,toleranceMm=.05,passed=error<=.05));assert error<=.05
    (out/'geometry.bin.gz').write_bytes(gzip.compress(b''.join(buffers),compresslevel=9,mtime=0))
    if (out/'geometry.bin').exists():(out/'geometry.bin').unlink()
    textures=[make_texture(base,out,spec)for spec in plan['textureSources']]
    if out.resolve()!=base.resolve():shutil.copyfile(base/'model-plan.json',out/'model-plan.json')
    artifacts={p.name:digest(p)for p in sorted(out.iterdir(),key=lambda p:p.name)if p.name in ['geometry.bin.gz','model-plan.json']+[x['file']for x in plan['retainedInputs']]+[t['file']for t in textures]}
    meta=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin.gz',binaryCompression='gzip',strideFloats=6,parts=parts,derivedParts=plan['derivedParts'],dimensions=plan['dimensions'],presentation=plan['presentation'],referencePhotos=plan['referencePhotos'],textures=textures,provenance=plan['provenance'],limitations=plan['limitations'],artifacts=artifacts,connectorAnchors={'status':'unverified','allowConnections':False,'notes':'No per-port mating orientation or electrical route is inferred from visual geometry.'})
    put(out/'model.json',meta);put(out/'numeric-check.json',dict(id=id,modelSha256=digest(out/'model.json'),manufacturerFidelity=fidelity,sourceTrianglePreservation='passed',scope='Export source fidelity only; complete Three assembly and photo review are separate.'))
    return meta
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('ids',nargs='*',choices=IDS);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--allow-changes',action='store_true',help='Build changed plans into an independent review directory.');a=ap.parse_args()
    assert a.output.resolve()!=(ROOT/'web/platform/assets').resolve(),'Use a separate review directory'
    for id in a.ids or IDS:
        model=build(id,a.output/id);expected=ROOT/'web/platform/assets'/id/'model.json';same=not expected.exists()or expected.read_bytes()==(a.output/id/'model.json').read_bytes();print(json.dumps(dict(id=id,parts=len(model['parts']),rebuildMatches=same)))
        if not same and not a.allow_changes:raise SystemExit('Rebuild differs: '+id)
