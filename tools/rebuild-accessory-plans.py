#!/usr/bin/env python3
"""Offline reconstruction of explicitly selected source-backed accessory plans.

Uses retained immutable STL/STEP, reviewed photo crops, and explicit estimated
geometry. No network or catalog mutation. --output must be a separate directory.
"""
import argparse,gzip,hashlib,importlib.util,io,json,math,shutil,tempfile
from pathlib import Path
import cadquery as cq
import numpy as np
import trimesh
from PIL import Image,ImageDraw

ROOT=Path(__file__).resolve().parents[1]

def digest(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def atomic_bytes(path,data):
    path.parent.mkdir(parents=True,exist_ok=True);temporary=None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent,prefix=path.name+'.',suffix='.pending',delete=False)as stream:
            temporary=Path(stream.name);stream.write(data)
        temporary.chmod(0o644);temporary.replace(path)
    finally:
        if temporary is not None:temporary.unlink(missing_ok=True)
def put(path,value):atomic_bytes(path,(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode())
def mesh_shape(spec):
    kind=spec['kind'];center=spec.get('centerMm',[0,0,0])
    if kind=='compound':return cq.Workplane('XY').newObject([cq.Compound.makeCompound([shape(child).val()for child in spec['children']])])
    if kind=='rod':
        start=np.asarray(spec['startMm'],float);delta=np.asarray(spec['endMm'],float)-start
        return cq.Workplane('XY').newObject([cq.Solid.makeCylinder(spec['radiusMm'],float(np.linalg.norm(delta)),cq.Vector(*start),cq.Vector(*delta))])

    if kind=='box':
        q=cq.Workplane('XY').box(*spec['sizeMm'])
        if spec.get('radiusMm'):q=q.edges('|Z').fillet(spec['radiusMm'])
    elif kind=='cylinder':
        q=cq.Workplane('XY').circle(spec['radiusMm']).extrude(spec['heightMm']).translate((0,0,-spec['heightMm']/2))
        if spec.get('edgeRadiusMm'):q=q.edges('%Circle').fillet(spec['edgeRadiusMm'])
    elif kind=='sphere':q=cq.Workplane('XY').sphere(spec['radiusMm'])
    elif kind=='revolved-profile':
        points=spec['pointsRZ'];assert len(points)>=3 and all(p[0]>=0 for p in points),'Revolved radial coordinates must be nonnegative'
        q=cq.Workplane('XZ').polyline(points).close().revolve(360,(0,0),(0,1))
    elif kind=='rectangular-loft':
        sections=spec['sections'];assert len(sections)>=2 and all(s['widthMm']>0 and s['heightMm']>0 for s in sections)
        assert all(b['zMm']>a['zMm']for a,b in zip(sections,sections[1:])),'Loft sections must increase inZ'
        q=cq.Workplane('XY');last=0
        for s in sections:q=q.workplane(offset=s['zMm']-last).rect(s['widthMm'],s['heightMm']);last=s['zMm']
        q=q.loft(ruled=True)
    elif kind=='torus':q=cq.Workplane('XY').newObject([cq.Solid.makeTorus(spec['majorRadiusMm'],spec['minorRadiusMm'])])
    elif kind=='hemisphere':q=cq.Workplane('XY').newObject([cq.Solid.makeSphere(spec['radiusMm'],angleDegrees1=0,angleDegrees2=90)])
    elif kind=='polygon':q=cq.Workplane('XY').polyline(spec['outlineMm']).close().extrude(spec['heightMm']).translate((0,0,-spec['heightMm']/2))
    else:raise ValueError('Unknown reviewed geometry '+kind)
    if spec.get('rotationDegrees'):
        for axis,degrees in zip([(1,0,0),(0,1,0),(0,0,1)],spec['rotationDegrees']):
            if degrees:q=q.rotate((0,0,0),axis,degrees)
    q=q.translate(tuple(center))
    for cut in spec.get('cuts',[]):q=q.cut(shape(cut))
    return q
def shape(spec):return mesh_shape(spec)
def triangulate(q,angular=.15):
    vertices,faces=q.val().tessellate(.035,angular)
    return trimesh.Trimesh(vertices=np.array([[v.x,v.y,v.z]for v in vertices]),faces=np.array(faces),process=False)
def transform(mesh,matrix):
    matrix=np.asarray(matrix,float);r=matrix[:3,:3]
    assert np.allclose(r.T@r,np.eye(3),atol=1e-7)and np.isclose(np.linalg.det(r),1),'Only rigid right-handed manufacturer transforms'
    return trimesh.Trimesh(vertices=mesh.vertices@r.T+matrix[:3,3],faces=mesh.faces,process=False)
def make_texture(base,out,spec):
    original=Image.open(base/spec['sourceFile']).convert('RGBA')
    if spec.get('rotationDegrees'):original=original.rotate(spec['rotationDegrees'],expand=True)
    if spec.get('includePolygon'):
        alpha=Image.new('L',original.size,0);draw=ImageDraw.Draw(alpha);draw.polygon([tuple(x)for x in spec['includePolygon']],fill=255)
        for hole in spec.get('excludePolygons',[]):draw.polygon([tuple(x)for x in hole],fill=0)
        original.putalpha(alpha)
    if 'quad' in spec:
        import cv2
        points=np.array(spec['quad'],dtype=np.float32);w,h=spec['pixels'];matrix=cv2.getPerspectiveTransform(points,np.array([[0,0],[w-1,0],[w-1,h-1],[0,h-1]],np.float32))
        alpha=Image.new('L',original.size,0);ImageDraw.Draw(alpha).polygon([tuple(x)for x in spec['quad']],fill=255)
        if spec.get('includePolygon'):
            from PIL import ImageChops
            alpha=ImageChops.multiply(original.getchannel('A'),alpha)
        original.putalpha(alpha)
        image=Image.fromarray(cv2.warpPerspective(np.asarray(original),matrix,(w,h),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)))
        conversion={'perspectiveMatrixRows':matrix.tolist(),'method':'Four explicit source paper corners, OpenCV Lanczos4. Original pixels only.'}
    else:
        if spec.get('excludeEllipses')or spec.get('excludeRects'):
            alpha=Image.new('L',original.size,255);draw=ImageDraw.Draw(alpha)
            for r in spec.get('excludeEllipses',[]):draw.ellipse(r,fill=0)
            for r in spec.get('excludeRects',[]):draw.rectangle(r,fill=0)
            original.putalpha(alpha)
        image=original.crop(spec['cropXYXY']);conversion={'method':'Fixed source-pixel paper crop and explicit masks; no invented print or background fill.'}
    if spec.get('inkOnlyThreshold') is not None:
        rgba=np.array(image);opaque=rgba[:,:,:3].max(2)<spec['inkOnlyThreshold'];rgba[:,:,3]=np.where(opaque,rgba[:,:,3],0);image=Image.fromarray(rgba)
        conversion['inkMask']='Original RGB retained; only pixels darker than the explicit threshold keep alpha. No plastic/background projected.'
    if spec.get('radiusPx'):
        mask=Image.new('L',image.size,0);ImageDraw.Draw(mask).rounded_rectangle([0,0,image.width-1,image.height-1],radius=spec['radiusPx'],fill=255)
        from PIL import ImageChops
        image.putalpha(ImageChops.multiply(image.getchannel('A'),mask))
    encoded=io.BytesIO();image.save(encoded,format=Image.registered_extensions()[Path(spec['file']).suffix.lower()],lossless=True);atomic_bytes(out/spec['file'],encoded.getvalue())
    return {**spec,**conversion,'sourceSha256':digest(base/spec['sourceFile']),'outputPixels':list(image.size)}
def build(id,out):
    base=ROOT/'web/platform/assets'/id;plan=json.loads((base/'model-plan.json').read_text());out.mkdir(parents=True,exist_ok=True)
    for source in plan['retainedInputs']:
        assert digest(base/source['file'])==source['sha256'],'Retained input changed: '+source['file']
        if out.resolve()!=base.resolve():atomic_bytes(out/source['file'],(base/source['file']).read_bytes())
    helper_spec=importlib.util.spec_from_file_location('cad_loader',ROOT/'tools/onboard-lane-01.py');helper=importlib.util.module_from_spec(helper_spec);helper_spec.loader.exec_module(helper)
    cache={};parts=[];buffers=[];offset=0;fidelity=[]
    for spec in plan['geometry']:
        if spec['kind'] in ['stl-component','step-components']:
            key=spec['file']
            if key not in cache:
                cache[key]=list(trimesh.load(base/key,process=True).split(only_watertight=False))if spec['kind']=='stl-component'else helper.load_parts(base/key)
            indices=[spec['component']]if spec['kind']=='stl-component'else spec['components']
            source=[cache[key][i]for i in indices]
            if 'triangleIndices' in spec:
                assert len(source)==1,'Triangle selection is component-local'
                chosen=spec['triangleIndices'];assert len(chosen)==len(set(chosen))and all(isinstance(i,int)and 0<=i<len(source[0].faces)for i in chosen)
                source=[source[0].submesh([chosen],append=True,repair=False)]
            mesh=trimesh.util.concatenate([transform(m,spec['matrixRows'])for m in source])
        else:mesh=triangulate(shape(spec['shape']),spec.get('angularTolerance',.15))
        # Source triangles and rigid coordinates are retained. Derived solids
        # have explicit parameters and evidence, not an untraceable mesh import.
        normals=mesh.face_normals;corners=np.asarray([[*mesh.vertices[v],*normals[i]]for i,face in enumerate(mesh.faces)for v in face],dtype='<f4');raw=corners.tobytes()
        part={k:v for k,v in spec.items()if k not in ['kind','shape','file','component','components','matrixRows','triangleIndices']};part.update(byteOffset=offset,vertexCount=len(corners),boundsMm=[corners[:,:3].min(0).tolist(),corners[:,:3].max(0).tolist()]);parts.append(part);buffers.append(raw);offset+=len(raw)
        if spec['kind'] in ['stl-component','step-components']:
            error=float(np.abs(corners[:,:3]-mesh.vertices[mesh.faces].reshape(-1,3)).max());fidelity.append(dict(name=spec['name'],errorMm=error,toleranceMm=.05,passed=error<=.05));assert error<=.05
    atomic_bytes(out/'geometry.bin.gz',gzip.compress(b''.join(buffers),compresslevel=9,mtime=0))
    if (out/'geometry.bin').exists():(out/'geometry.bin').unlink()
    textures=[make_texture(base,out,spec)for spec in plan['textureSources']]
    if out.resolve()!=base.resolve():atomic_bytes(out/'model-plan.json',(base/'model-plan.json').read_bytes())
    artifacts={p.name:digest(p)for p in sorted(out.iterdir(),key=lambda p:p.name)if p.name in ['geometry.bin.gz','model-plan.json']+[x['file']for x in plan['retainedInputs']]+[t['file']for t in textures]}
    meta=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin.gz',binaryCompression='gzip',strideFloats=6,parts=parts,derivedParts=plan['derivedParts'],dimensions=plan['dimensions'],presentation=plan['presentation'],referencePhotos=plan['referencePhotos'],textures=textures,provenance=plan['provenance'],limitations=plan['limitations'],artifacts=artifacts,connectorAnchors={'status':'unverified','allowConnections':False,'notes':'No per-port mating orientation or electrical route is inferred from visual geometry.'})
    for field in ['sourceCaseDimensionsMm','photoCalibration','sourceTrianglePartitions','completeness','omittedComponents','manufacturerModuleDimensions','inspectionLayoutEnvelopeMm','subassemblies']:
        if field in plan:meta[field]=plan[field]
    coverage=[]
    for group in plan.get('sourceTrianglePartitions',[]):
        count=len(cache[group['file']][group['component']].faces);selected=[i for part in plan['geometry']if part['name']in group['parts']for i in part.get('triangleIndices',range(count))]
        assert count==group['expectedTriangles']and len(selected)==count and sorted(selected)==list(range(count)),'Native source triangle partition incomplete'
        coverage.append(dict(file=group['file'],component=group['component'],sourceTriangles=count,representedTriangles=len(selected),duplicates=0,omissions=0))
    put(out/'model.json',meta);put(out/'numeric-check.json',dict(id=id,modelSha256=digest(out/'model.json'),manufacturerFidelity=fidelity,sourceTriangleCoverage=coverage,sourceTrianglePreservation='passed',scope='Export source fidelity only; complete Three assembly and photo review are separate.'))
    return meta
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('ids',nargs='+');ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
    for id in a.ids:
        if not __import__('re').fullmatch(r'[a-z0-9][a-z0-9-]{0,79}',id):raise SystemExit('Invalid catalog ID')
        model=build(id,a.output/id);expected=ROOT/'web/platform/assets'/id/'model.json';same=not expected.exists()or expected.read_bytes()==(a.output/id/'model.json').read_bytes();print(json.dumps(dict(id=id,parts=len(model['parts']),rebuildMatches=same)))
        if not same:raise SystemExit('Rebuild differs: '+id)
