#!/usr/bin/env python3
"""Whole actualThree cavity rays including native case, texture alpha and face side.

Historical outside-window failures remain negative evidence. Only a finite,
source-constrained mouth grid counts toward the current display cavity checks.
"""
import argparse,gzip,hashlib,json,subprocess
from pathlib import Path
import numpy as np
import trimesh
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];ID='m5stack-unit-roller485-lite-u182lite'
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--before-scenes',type=Path,required=True);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--before-ref',required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();images={}
sha=lambda b:hashlib.sha256(b).hexdigest();base=ROOT/'web/platform/assets'/ID
old=lambda p:subprocess.check_output(['git','show',a.before_ref+':'+str(p.relative_to(ROOT))],cwd=ROOT)
def load(folder):
 s=json.loads((folder/(ID+'.json')).read_text());gs={g['id']:g for g in s['geometry']};meshes=[]
 for p in s['variants']['original']:
  if not p['visible']:continue
  g=gs[p['id']];v=np.array(g['vertices']).reshape(-1,3);m=np.array(p['matrixWorld']).reshape(4,4).T;v=v @ m[:3,:3].T+m[:3,3];f=np.array(g['index']).reshape(-1,3)if g['index']else np.arange(len(v)).reshape(-1,3);uv=np.array(g['uv']).reshape(-1,2)if g['uv']else None;meshes.append((p,v[f],uv[f]if uv is not None else None))
 return s,meshes
def intersections(t,o,d,side=2):
 q0=t[:,0];e=t[:,1]-q0;f=t[:,2]-q0;h=np.cross(d,f);det=np.einsum('ij,ij->i',e,h);valid=abs(det)>1e-10 if side==2 else det>1e-10 if side==0 else det< -1e-10;iv=np.divide(1.,det,out=np.zeros_like(det),where=valid);s=o-q0;u=np.einsum('ij,ij->i',s,h)*iv;q=np.cross(s,e);v=q @ d*iv;dist=np.einsum('ij,ij->i',f,q)*iv;idx=np.where(valid&(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(dist>1e-6))[0];return idx,dist,u,v
def hits(meshes,o,d):
 hs=[]
 for p,t,uv in meshes:
  idx,dist,u,v=intersections(t,np.array(o,float),np.array(d,float),p['material']['side'])
  for k in idx:
   tex=p['material'].get('map');alpha=1.
   if tex and tex.get('sourceFile')and uv is not None:
    f=tex['sourceFile']
    if f not in images:images[f]=np.array(Image.open(f).convert('RGBA'))
    im=images[f];xy=uv[k,0]*(1-u[k]-v[k])+uv[k,1]*u[k]+uv[k,2]*v[k];tm=np.array(tex['uvMatrix']).reshape(3,3).T;xy=(tm @ np.array([*xy,1]))[:2];x=int(round(np.clip(xy[0],0,1)*(im.shape[1]-1)));y=int(round(np.clip(1-xy[1]if tex['flipY']else xy[1],0,1)*(im.shape[0]-1)));alpha=im[y,x,3]/255
   if alpha<max(p['material'].get('alphaTest',0),1/255):continue
   hs.append((float(dist[k]),p['name']))
 hs.sort();return hs
bs,bm=load(a.before_scenes);s,meshes=load(a.scenes);assert bs['modelSha256']==sha(old(base/'model.json'));assert s['modelSha256']==sha((base/'model.json').read_bytes());assert bs['boundsMm']==s['boundsMm']
plan=json.loads((base/'model-plan.json').read_text());before=json.loads(old(base/'model.json'));after=json.loads((base/'model.json').read_text());oldbin=gzip.decompress(old(base/'geometry.bin.gz'));newbin=gzip.decompress((base/'geometry.bin.gz').read_bytes());unchanged=[]
for p in before['parts']:
 n=next(v for v in after['parts']if v['name']==p['name']);ob=oldbin[p['byteOffset']:p['byteOffset']+p['vertexCount']*24];nb=newbin[n['byteOffset']:n['byteOffset']+n['vertexCount']*24];assert ob==nb,p['name'];unchanged.append(dict(name=p['name'],vertexNormalBytesSha256=sha(nb),vertices=n['vertexCount']))
assert old(ROOT/'web/platform/knowledge'/(ID+'.json'))==(ROOT/'web/platform/knowledge'/(ID+'.json')).read_bytes()
for k in['textures','provenance','referencePhotos','presentation','dimensions','connectorAnchors','sourceCaseDimensionsMm']:assert before[k]==after[k],k
assert [p for p in before['derivedParts']if p['id']!='grove-main']==after['derivedParts']
for f,digest in before['artifacts'].items():
 if f not in['model-plan.json','geometry.bin.gz']:assert sha((base/f).read_bytes())==digest
historical=[]
for port,pts,d in [('grove-old-grid',[[-21,y,z]for y in[-3,0,3]for z in[6.1,8.1]],[1,0,0]),('ht396-old-grid',[[x,-21,z]for x in[-5,0,5]for z in[1.7,4.2,6.7]],[0,1,0])]:
 for o in pts:
  bh=hits(bm,o,d);ah=hits(meshes,o,d);outside=o[2]>7.45 if port.startswith('grove')else o[2]<2.05
  if outside:assert ah[0][1].startswith('housing-'),'Historical outside-window point remains a negative boundary test'
  historical.append(dict(port=port,point=o,beforeFirst=bh[0]if bh else None,afterFirst=ah[0]if ah else None,classification='outside-native-window; expected case occlusion, not a passing cavity sample'if outside else'within-source-window; see dedicated current grid',oldPointPassClaim=False if outside else None))
current=[]
def add(port,pts,d,allowed,min_depth=0):
 for o in pts:
  hs=hits(meshes,o,d);assert hs and allowed(hs[0][1]),(port,o,hs[:4]);assert hs[0][0]>=min_depth,(port,o,hs[:2]);current.append(dict(port=port,point=o,direction=d,firstHit=hs[0],nextHits=hs[1:3],status='passed',scope='Whole scene, exact FrontSide/BackSide/DoubleSide and original texture alpha; display opening only'))
add('grove-real-mouth',[[-21,y,z]for y in[-3.3,-3,-2,-1,0,1,2,3,3.3]for z in[3.25,4.4,6.55]],[1,0,0],lambda n:n=='grove-main',4.5)
add('grove-four-pins',[[-21,y,4.75]for y in[3,1,-1,-3]],[1,0,0],lambda n:n.startswith('socket-pin-'),2.4)
add('ht396-real-mouth',[[x,-21,z]for x in[-5,0,5]for z in[2.3,4.2,6.7]],[0,1,0],lambda n:n.startswith('pwr485-'),7)
# Exterior of the new source-constrained socket cannot lie inside the closed native shell.
# Finite interior body samples; cavity removed analytically, no opaque-box shortcut.
gray=[t for p,t,uv in meshes if p['name']in['housing-upper','housing-back']]
for t in gray:
 assert trimesh.Trimesh(t.reshape(-1,3),np.arange(len(t)*3).reshape(-1,3),process=True).is_watertight,'Parity check requires closed native housing meshes'
direction=np.array([.898,.267,.349]);direction/=np.linalg.norm(direction);solid_samples=[]
for x in[-19.9,-19.0,-17.0,-15.3]:
 for y in[-5.0,-4.8,-4.4,0,4.4,4.8,5.0]:
  for z in[2.45,2.8,4.9,7.0,7.35]:
   # Independent body box minus open axial channel and bottom key entry.
   cavity=(-20.95<x<-15.65 and -4.3<y<4.3 and 3.1<z<6.7)or(-20.3<x<-18.1 and -2.1<y<2.1 and 2.2<z<3.2)
   if cavity:continue
   o=np.array([x,y,z]);inside=[]
   for t in gray:
    idx,dist,_,_=intersections(t,o,direction,2);ds=sorted(dist[idx]);unique=[]
    for v in ds:
     if not unique or v-unique[-1]>1e-5:unique.append(v)
    inside.append(len(unique)%2==1)
   assert not any(inside),('Socket sample penetrates native case',o.tolist())
   solid_samples.append(o.tolist())
native_grid=[]
for port,us,direction,point in [('grove',[-4,-3,0,3,4],[1,0,0],lambda u,z:[-21,u,z]),('ht396',[-6,-5,0,5,6],[0,1,0],lambda u,z:[u,-21,z])]:
 for u in us:
  opened=[]
  for z in np.arange(.5,10.001,.05):
   hs=hits([(p,t,uv)for p,t,uv in meshes if p['name']in['housing-upper','housing-back']],point(u,float(z)),direction)
   if not hs or hs[0][0]>2.5:opened.append(round(float(z),3))
  intervals=[]
  for z in opened:
   if not intervals or z-intervals[-1][-1]>.051:intervals.append([z,z])
   else:intervals[-1][-1]=z
  if port=='grove':assert intervals==[[2.3,7.45]],intervals
  else:assert intervals[0][0]==2.05,intervals
  native_grid.append(dict(port=port,transverseMm=u,openZIntervalsMm=intervals,stepMm=.05,criterion='Native case only; no occlusion within first2.5mm. Outside-bodyZ0..0.2 deliberately excluded.'))
report=dict(schemaVersion='1',id=ID,beforeRef=a.before_ref,beforeModelSha256=bs['modelSha256'],modelSha256=s['modelSha256'],geometrySha256=after['artifacts'][after['binary']],wholeBoundsMm=s['boundsMm'],knowledgeSha256=sha((ROOT/'web/platform/knowledge'/(ID+'.json')).read_bytes()),knowledge='byte-identical',unchangedSolidPayloads=unchanged,allPriorDerivedExceptSocket='byte-identical',sourceInputsAndTextures='byte-identical',nativeCase='unchanged, no cuts or scale; both native housing meshes independently watertight for parity sampling',historicalBoundaryNegatives=historical,currentWholeSceneProbes=current,nativeCasePenetrationInteriorSamples=solid_samples,nativeCaseOnlyGrid=native_grid,nativeCadSha256=after['artifacts']['cad-0.stl'],sourceWindow=dict(groveZMm=[2.30,7.45],ht396LowerZMm=2.05,nativeGridStepMm=.05,sourcePhoto='photo-5 lower-half red Grove; not a precision pixel-aligned fit'),socket=dict(centerZMm=4.9,heightMm=5.0,outerZMm=[2.4,7.4],cavityZMm=[3.1,6.7],fourPinPitchMm=2),status='passed',limitations=['CPU actualThree geometric rays; no WebGL/GPU/browser/real cable mating/electrical acceptance.','HistoricalGrove highZ8.1 andHTlowZ1.7 remain blocked outside native windows, not recategorized as passing openings.','Finite socket volume samples do not certify all continuous surfaces or supplier molding tolerance.','Existing bearing-seat radial proof belongs to precedingd4d212 model hash; this delta changes only socket geometry, prior motor/ring vertex-normal payloads are identical.'])
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print('Whole scene probes',len(current),'historical',len(historical),'native-case penetration samples',len(solid_samples))
