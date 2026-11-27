#!/usr/bin/env python3
"""Check the actual Three-exported U024-C profile and narrow revision boundary."""
import argparse,gzip,hashlib,importlib.util,json,subprocess
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
ID='m5stack-unit-joystick-v11-u024c'
ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('--scenes',type=Path,required=True)
ap.add_argument('--before-ref',required=True)
ap.add_argument('--output',type=Path,required=True)
a=ap.parse_args()
base=ROOT/'web/platform/assets'/ID
sha=lambda raw:hashlib.sha256(raw).hexdigest()
canonical=lambda value:json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()
def prior(path):return subprocess.check_output(['git','show',a.before_ref+':'+str(path.relative_to(ROOT))],cwd=ROOT)
before=json.loads(prior(base/'model.json'));after=json.loads((base/'model.json').read_text())
oldplan=json.loads(prior(base/'model-plan.json'));plan=json.loads((base/'model-plan.json').read_text())
changed=['joystick-lower-dome','joystick-thumb-cap']
oldspecs={p['name']:p for p in oldplan['geometry']};specs={p['name']:p for p in plan['geometry']}
assert oldspecs.keys()==specs.keys()
assert [n for n in specs if specs[n]!=oldspecs[n]]==changed
for key in oldplan:
    if key not in ['geometry','limitations']:assert oldplan[key]==plan[key],key
assert plan['limitations'][:len(oldplan['limitations'])]==oldplan['limitations']
unchanged=[]
oldbuffer=gzip.decompress(prior(base/'geometry.bin.gz'))
newbuffer=gzip.decompress((base/'geometry.bin.gz').read_bytes())
oldparts={p['name']:p for p in before['parts']};parts={p['name']:p for p in after['parts']}
for name,p in parts.items():
    if name in changed:continue
    op=oldparts[name]
    assert {k:v for k,v in op.items()if k!='byteOffset'}=={k:v for k,v in p.items()if k!='byteOffset'}
    def raw(buffer,part):return buffer[part['byteOffset']:part['byteOffset']+part['vertexCount']*24]
    assert raw(oldbuffer,op)==raw(newbuffer,p),name
    unchanged.append(dict(name=name,vertexCount=p['vertexCount'],vertexNormalBytesSha256=sha(raw(newbuffer,p))))
for key in before:
    if key not in ['parts','limitations','artifacts']:assert before[key]==after[key],key
sourcechecks=[]
for file,digest in before['artifacts'].items():
    if file in ['geometry.bin.gz','model-plan.json']:continue
    assert sha((base/file).read_bytes())==digest
    sourcechecks.append(dict(file=file,sha256=digest))
knowledge=ROOT/'web/platform/knowledge'/(ID+'.json')
assert prior(knowledge)==knowledge.read_bytes(),'Knowledge, including all facts, must be unchanged'
scene=json.loads((a.scenes/(ID+'.json')).read_text())
assert scene['modelSha256']==sha((base/'model.json').read_bytes()),'Stale actual-Three export'
geometries={p['id']:p for p in scene['geometry']};sceneParts={p['name']:p for p in scene['variants']['original']}
def vertices_and_faces(name):
    part=sceneParts[name];g=geometries[part['id']]
    v=np.array(g['vertices']).reshape(-1,3);m=np.array(part['matrixWorld']).reshape(4,4).T
    v=v@m[:3,:3].T+m[:3,3]
    faces=np.array(g['index']).reshape(-1,3)if g['index']else np.arange(len(v)).reshape(-1,3)
    return v,faces
def top(name,r):
    v,f=vertices_and_faces(name);tri=v[f];v0=tri[:,0];e1=tri[:,1]-v0;e2=tri[:,2]-v0
    direction=np.array([0.,0.,-1.]);h=np.cross(direction,e2);det=np.einsum('ij,ij->i',e1,h)
    inv=np.divide(1.,det,out=np.zeros_like(det),where=np.abs(det)>1e-10)
    s=np.array([r,5.,40.])-v0;u=np.einsum('ij,ij->i',s,h)*inv;q=np.cross(s,e1)
    w=(q@direction)*inv;t=np.einsum('ij,ij->i',e2,q)*inv
    valid=(np.abs(det)>1e-10)&(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7)&(t>=0)
    assert valid.any(),(name,r)
    return float(40-t[valid].min())
cap=[dict(radiusMm=r,topZMm=top('joystick-thumb-cap',r))for r in [.25,2,4,6,7,8,8.8]]
assert cap[4]['topZMm']-cap[0]['topZMm']>1.3,'Dish must be actual mesh, not flat shading'
assert cap[4]['topZMm']>cap[-1]['topZMm']+.8,'Rounded outside rim must curve down'
v,_=vertices_and_faces('joystick-thumb-cap')
assert np.allclose([v[:,0].min(),v[:,0].max(),v[:,2].min(),v[:,2].max()],[-9,9,28,32],atol=.035)
skirt=[dict(radiusMm=r,topZMm=top('joystick-lower-dome',r))for r in [5.1,6,8,10,12.3]]
slopes=[(y['topZMm']-x['topZMm'])/(y['radiusMm']-x['radiusMm'])for x,y in zip(skirt,skirt[1:])]
assert max(slopes)-min(slopes)>.3,'Skirt must have a curved, not conical, profile'
spec=importlib.util.spec_from_file_location('refinement',ROOT/'tools/refine-accessory-joystick-u024c.py');helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
for part in helper.profile_specs():assert specs[part['name']]==part,'Frozen plan and authoring helper differ'
report=dict(schemaVersion='1',id=ID,beforeRef=a.before_ref,
    beforeModelSha256=sha(prior(base/'model.json')),modelSha256=sha((base/'model.json').read_bytes()),
    geometrySha256=after['artifacts']['geometry.bin.gz'],changedParts=changed,
    unchangedVertexNormalPayloads=unchanged,unchangedRetainedInputsAndTextures=sourcechecks,
    knowledgeSha256=sha(knowledge.read_bytes()),knowledgeAndFacts='byte-identical',
    sourceDrawing=dict(file='technical-image-12.png',sha256=sha((base/'technical-image-12.png').read_bytes()),
        curveStrokeMidpointPixels=helper.TRACE_XY,radialOriginPixel=2212.5,radialPixelsPerMm=29.44,
        approximateZOriginPixel=1022,approximateZPixelsPerMm=29.59375,
        method='Quadratic least-squares outline fit, then explicitly estimated height registration18.8–24.0mm;0.55mm shell. Only diameter25 and whole height32 are manufacturer labels. Cap18×4/rim2/dish1.4 are photo/drawing-profile estimates, not separately labeled dimensions.'),
    actualThreeCapSection=cap,actualThreeSkirtSection=skirt,actualThreeSkirtSecantSlopes=slopes,
    status='passed',limitations=['No browser/GPU, hardware, calibrated1:1 photo fit, hidden mechanical geometry, physical mating or joystick guest behavior acceptance.','Other034 models are outside this narrow check; historical evidence remains unchanged.'])
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(ID,'profile and narrow revision boundary passed')
