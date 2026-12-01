#!/usr/bin/env python3
"""Actual full-scene M135 UV/alpha support and finite source-owned opening probes."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image
import trimesh
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
class World:
 def __init__(self,data,variant):
  self.parts={p['name']:p for p in variant if p.get('visible',True)};gs={g['id']:g for g in data['geometry']};self.meshes={};self.uvs={};self.images={};self.cached={}
  for name,p in self.parts.items():
   g=gs[p['id']];v=np.array(g['vertices']).reshape(-1,3);f=np.array(g['index']).reshape(-1,3)if g['index']else np.arange(len(v)).reshape(-1,3);m=trimesh.Trimesh(v,f,process=False);m.apply_transform(np.array(p['matrixWorld']).reshape(4,4).T);self.meshes[name]=m;t=m.triangles;self.cached[name]=(t[:,0],t[:,1]-t[:,0],t[:,2]-t[:,0],m.bounds);self.uvs[name]=np.array(g['uv']).reshape(-1,2)if g['uv']else None;tx=p['material'].get('map')
   if tx:
    path=a.scenes/'textures'/(tx['id']+'.png');self.images[name]=Image.open(path if path.exists()else tx['sourceFile']).convert('RGBA')
 def alpha(self,name,uv):
  tx=self.parts[name]['material'].get('map')
  if not tx:return 1.
  mat=np.array(tx['uvMatrix']).reshape(3,3).T;u,v=(mat @ np.array([*uv,1.]))[:2];im=self.images[name];x=max(0,min(im.width-1,int(u*im.width)));y=max(0,min(im.height-1,int((1-v if tx.get('flipY',True)else v)*im.height)));return im.getpixel((x,y))[3]/255.
 def hit(self,origin,direction,names=None,ignore=(),max_distance=np.inf,cull=True):
  hits=[]
  for name in names if names is not None else self.parts:
   if name in ignore:continue
   p=self.parts[name]
   if p['material'].get('opacity',1)<=.01:continue
   m=self.meshes[name];v0,e1,e2,bounds=self.cached[name];valid=True;lo,hi=0.,max_distance
   for axis in range(3):
    if abs(direction[axis])<1e-12:
     if origin[axis]<bounds[0,axis]-1e-7 or origin[axis]>bounds[1,axis]+1e-7:valid=False;break
    else:
     ts=sorted((bounds[:,axis]-origin[axis])/direction[axis]);lo=max(lo,ts[0]);hi=min(hi,ts[1])
     if hi+1e-7<lo:valid=False;break
   if not valid:continue
   h=np.cross(direction,e2);d=np.einsum('ij,ij->i',e1,h);side=p['material'].get('side',0);facing=(d>1e-10)if side==0 else(d< -1e-10)if side==1 else abs(d)>1e-10
   if not cull:facing=abs(d)>1e-10
   inv=np.divide(1.,d,out=np.zeros_like(d),where=abs(d)>1e-10);s=origin-v0;u=np.einsum('ij,ij->i',s,h)*inv;q=np.cross(s,e1);v=q @ direction*inv;tt=np.einsum('ij,ij->i',e2,q)*inv;ids=np.flatnonzero(facing&(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(tt>=-1e-7)&(tt<=max_distance))
   for i in ids[np.argsort(tt[ids])]:
    if self.uvs[name]is not None and name in self.images:
     uv=np.array([1-u[i]-v[i],u[i],v[i]]) @ self.uvs[name][m.faces[i]]
     if self.alpha(name,uv)<max(.001,p['material'].get('alphaTest',0)):continue
    hits.append((float(tt[i]),name));break
  return min(hits)if hits else None
 def opaque_samples(self,name,n):
  m=self.meshes[name];samples=[]
  for ids in m.faces:
   for i in range(n):
    for j in range(n-i):
     w=np.array([(i+1/3)/n,(j+1/3)/n,1-(i+j+2/3)/n]);uv=w @ self.uvs[name][ids]
     if self.alpha(name,uv)>=.5:samples.append(w @ m.vertices[ids])
  return samples

path=a.scenes/'m5stack-module-gnss-m135.json';data=json.loads(path.read_text());mp=Path(data['sourceModelFile']);assert sha(mp)==data['modelSha256'],'Stale actual scene';world=World(data,data['variants']['original']);meta=json.loads(mp.read_text());reg=meta['photoCalibration']['sourceRegistration'];checks=[]
for name in world.parts:
 support=None
 if name.startswith('pcb-known-'):support='pcb-main'
 if name=='gnss-side-paper':support='main-body-shell'
 if name=='neo-source-face':support='neo-m9n'
 if name=='backup-source-face':support='backup-capacitor'
 if name.endswith('-source-face') and name not in['neo-source-face','backup-source-face']:support=name.removesuffix('-source-face')
 if '-unknown-'in name:support=name.split('-unknown-')[0]
 if not support:continue
 assert support in world.meshes,(name,support);m=world.meshes[name];normal=m.face_normals[0];assert np.allclose(m.face_normals,normal,atol=1e-6);points=world.opaque_samples(name,18 if 'paper'in name or'unknown'in name else 6);bad=[];ds=[]
 for i,point in enumerate(points):
  hit=world.hit(point+normal*.0001,-normal,[support],max_distance=.1001,cull=False)
  if hit:ds.append(hit[0])
  else:bad.append({'sample':i,'pointMm':point.tolist()})
 checks.append(dict(id=name,support=support,samples=len(points),maxDistanceMm=max(ds)if ds else None,bad=bad,status='passed'if points and not bad else'review-required'))
def cavity(label,points,direction,min_depth):
 rows=[];bad=[]
 for p in points:
  hit=world.hit(np.array(p,float),np.array(direction,float));row=dict(pointMm=list(p),firstPart=hit[1]if hit else None,distanceMm=hit[0]if hit else None);rows.append(row)
  if not hit or hit[0]<min_depth:bad.append(row)
 checks.append(dict(id=label,method='Every original mesh with its actual face side and UV alpha participates. No chosen-port-only scene.',minimumOpenDepthMm=min_depth,samples=len(points),firstHits=rows,bad=bad,status='passed'if not bad else'review-required'))
# Each own measured lower source-column mean is independent from model pose.
xs=reg['back']['contactObservation']['projectedColumnMeansXmm'];cavity('M135-thirty-lower-wells-own-source-X',[[x,(i-7)*2.54,.4]for x in xs for i in range(15)],[0,0,1],3.5)
cavity('M135-SMA-annular-open-space',[[7+.9*np.cos(t),40,3.3+.9*np.sin(t)]for t in np.arange(16)*np.pi/8],[0,-1,0],3.5)
# UNKNOWN is observed from the outside of the complete original back, not only support.
name='pcb-main-unknown-back';points=world.opaque_samples(name,20);normal=world.meshes[name].face_normals[0];rows=[];bad=[]
for point in points[::max(1,len(points)//96)]:
 hit=world.hit(point+normal*40,-normal);row=dict(pointMm=point.tolist(),firstPart=hit[1]if hit else None,distanceMm=hit[0]if hit else None);rows.append(row)
 if not hit or hit[1]!=name:bad.append(row)
checks.append(dict(id='UNKNOWN-whole-scene-visibility',samples=len(rows),firstHits=rows,bad=bad,status='passed'if rows and not bad else'review-required'))
report=dict(schemaVersion='1',id=data['id'],modelSha256=data['modelSha256'],geometrySha256=meta['artifacts'][meta['binary']],method='Fresh actual createManufacturerModel full worldgeometry/UV/matrices/materialside/alpha; support, whole openings and glyphvisibility are distinct finite checks. Not GPU/browser, calibrated camera, physical mating, electrical/RF or guest acceptance.',checks=checks);a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n')
for c in checks:print(c['id'],c['samples'],c['status'],len(c['bad']))
assert all(c['status']=='passed'for c in checks),'Unresolved whole-scene/support findings retained'
