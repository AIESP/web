#!/usr/bin/env python3
"""Measure actual Three exposed annulus overlap, radial hits and narrow scope."""
import argparse,gzip,hashlib,json,subprocess
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];ID='m5stack-unit-roller485-lite-u182lite'
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--before-scenes',type=Path,required=True);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--before-ref',required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
base=ROOT/'web/platform/assets'/ID;sha=lambda raw:hashlib.sha256(raw).hexdigest()
def old(path):return subprocess.check_output(['git','show',a.before_ref+':'+str(path.relative_to(ROOT))],cwd=ROOT)
before=json.loads(old(base/'model.json'));after=json.loads((base/'model.json').read_text())
oldplan=json.loads(old(base/'model-plan.json'));plan=json.loads((base/'model-plan.json').read_text())
assert before['dimensions']==after['dimensions']and before['presentation']==after['presentation']
for key in ['derivedParts','textures','provenance','connectorAnchors','sourceCaseDimensionsMm']:
    if key in before:assert before[key]==after[key],key
for ref0,ref1 in zip(before['referencePhotos'],after['referencePhotos']):assert {k:v for k,v in ref0.items()if k!='view'}=={k:v for k,v in ref1.items()if k!='view'}
knowledge=ROOT/'web/platform/knowledge'/(ID+'.json');assert old(knowledge)==knowledge.read_bytes(),'Entire knowledge must be byte-identical'
oldbuffer=gzip.decompress(old(base/'geometry.bin.gz'));newbuffer=gzip.decompress((base/'geometry.bin.gz').read_bytes())
unchanged=[];oparts={p['name']:p for p in before['parts']}
for part in after['parts']:
    if part['name']=='motor-outer-rotor':continue
    prior=oparts[part['name']]
    def payload(buffer,p):return buffer[p['byteOffset']:p['byteOffset']+p['vertexCount']*24]
    assert payload(oldbuffer,prior)==payload(newbuffer,part),part['name']
    unchanged.append(dict(name=part['name'],vertices=part['vertexCount'],vertexNormalBytesSha256=sha(payload(newbuffer,part))))
for file,digest in before['artifacts'].items():
    if file not in ['model-plan.json','geometry.bin.gz']:assert sha((base/file).read_bytes())==digest
def scene(path,digest):
    s=json.loads((path/(ID+'.json')).read_text());assert s['modelSha256']==digest
    geos={g['id']:g for g in s['geometry']};result={}
    for part in s['variants']['original']:
        g=geos[part['id']];v=np.array(g['vertices']).reshape(-1,3);m=np.array(part['matrixWorld']).reshape(4,4).T;v=v@m[:3,:3].T+m[:3,3];faces=np.array(g['index']).reshape(-1,3)if g['index']else np.arange(len(v)).reshape(-1,3)
        result[part['name']]=v[faces]
    return s,result
bscene,bmeshes=scene(a.before_scenes,sha(old(base/'model.json')));ascene,meshes=scene(a.scenes,sha((base/'model.json').read_bytes()))
def top_area(triangles,z):
    polys=[]
    for t in triangles:
        if np.max(abs(t[:,2]-z))>1e-6:continue
        normal=np.cross(t[1]-t[0],t[2]-t[0])
        if normal[2]<=1e-10:continue
        p=Polygon(t[:,:2])
        if p.area>1e-10:polys.append(p)
    return unary_union(polys)
rotor='motor-outer-rotor';ring='motor-visible-bearing-ring'
barea=top_area(bmeshes[rotor],40).intersection(top_area(bmeshes[ring],40)).area
area=top_area(meshes[rotor],40).intersection(top_area(meshes[ring],40)).area
assert barea>20,'Historical actual mesh must reproduce the exposed overlap'
assert area<=1e-8,'Exposed black rotor and metal lip may not share any top area'
def first_z(triangles,xy):
    v0=triangles[:,0];e1=triangles[:,1]-v0;e2=triangles[:,2]-v0;direction=np.array([0.,0.,-1.]);h=np.cross(direction,e2);det=np.einsum('ij,ij->i',e1,h);iv=np.divide(1.,det,out=np.zeros_like(det),where=abs(det)>1e-10);s=np.array([*xy,44.])-v0;u=np.einsum('ij,ij->i',s,h)*iv;q=np.cross(s,e1);v=(q@direction)*iv;t=np.einsum('ij,ij->i',e2,q)*iv;ok=(abs(det)>1e-10)&(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(t>=0)
    return float(44-t[ok].min())if ok.any()else None
samples=[]
for radius in [4.9,5.05,5.25,5.45,5.54,5.7]:
    for theta in np.arange(32)*2*np.pi/32:
        xy=[float(radius*np.cos(theta)),float(radius*np.sin(theta))];rz=first_z(meshes[rotor],xy);mz=first_z(meshes[ring],xy)
        if radius<=5.45:assert abs(mz-40)<1e-6 and abs(rz-39)<1e-6
        elif radius==5.54:assert mz is None and abs(rz-39)<1e-6
        else:assert mz is None and abs(rz-40)<1e-6
        samples.append(dict(radiusMm=radius,angleRad=float(theta),xyMm=xy,rotorFirstZMm=rz,metalFirstZMm=mz,uniqueUpperSurface='metal-lip'if mz is not None else'rotor-seat-floor'if radius==5.54 else'outer-rotor-top'))
centres=[]
for radius in [0.,2.,4.5]:
    xy=[radius,0.];assert first_z(meshes[rotor],xy)is None and first_z(meshes[ring],xy)is None
    hits=[dict(part=n,zMm=z)for n,t in meshes.items()if(z:=first_z(t,xy))is not None];hits.sort(key=lambda h:h['zMm'],reverse=True);assert not hits or hits[0]['zMm']<39
    centres.append(dict(xyMm=xy,rotorHit=None,lipHit=None,wholeAssemblyFirst=hits[0]if hits else None,scope='Open rotor/lip bore only; lower base may legitimately be visible. No claim of a through-hole through the entire unit.'))
ringSpec=next(g for g in plan['geometry']if g['name']==ring);priorRing=next(g for g in oldplan['geometry']if g['name']==ring);assert ringSpec['shape']==priorRing['shape']
rotorSpec=next(g for g in plan['geometry']if g['name']==rotor);priorRotor=next(g for g in oldplan['geometry']if g['name']==rotor);seat=dict(kind='cylinder',radiusMm=5.58,heightMm=1.25,centerMm=[0,0,39.625]);expected={**priorRotor['shape'],'cuts':[*priorRotor['shape']['cuts'],seat]};assert rotorSpec['shape']==expected
assert ascene['boundsMm']==bscene['boundsMm'],'Whole source height/bounds unchanged'
report=dict(schemaVersion='1',id=ID,beforeRef=a.before_ref,beforeModelSha256=bscene['modelSha256'],modelSha256=ascene['modelSha256'],geometrySha256=after['artifacts']['geometry.bin.gz'],knowledgeSha256=sha(knowledge.read_bytes()),knowledge='byte-identical',wholeBoundsMm=ascene['boundsMm'],exposedTopPlaneZMm=40,beforeCoplanarOverlapAreaMm2=float(barea),afterCoplanarOverlapAreaMm2=float(area),seat=dict(radiusMm=5.58,floorZMm=39,lipBottomZMm=39,lipTopZMm=40,radialClearanceMm=.08,depthMm=1,interpretation='Finite1mmstructuralpocket. Buriedlipbottom/floorcontactisintentional; exposedupperannulus haszerooverlap. Allseat/clearance dimensions are display estimates, not supplierfit.'),radialSamples=samples,centreSamples=centres,unchangedSolidPayloads=unchanged,sourceVariant='Photo0 openbore/thinlip selected;photo10centralappearance differs, assembly/revision unresolved; bothoriginalskept.',status='passed',limitations=['ActualThreeworldtriangles/UV/assembly; no GPU/WebGL, hardware, realbearingload/fit orcalibrated1:1 photoacceptance.','No hiddenbearing/magnet/winding/shaft/kinematics orguestbehavior inferred. Other039modelsoutside thisnarrowdelta.'])
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print('Exposed overlap mm2:',barea,'->',area,'radial samples',len(samples),'centre samples',len(centres))
