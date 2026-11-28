#!/usr/bin/env python3
"""Context-recovered actual mesh/UV/alpha supports and whole-scene openings.

Requires new exported assets. No historical report/hash/negative is recreated.
Finite display probes do not establish physical/electrical fit or runtime.
"""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image
import trimesh
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--ids',default='');a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();selected=set(a.ids.split(','))if a.ids else None
mbus_path=Path(__file__).resolve().parents[1]/'docs/platform/research/accessory-batch54-mbus-source-register.json';mbus_source=json.loads(mbus_path.read_text())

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

def support_for(name):
 if name=='engine-processor-known-face':return'engine-processor-package'
 if name.startswith('pcb-known-')or name in['fan-front-pin-paper','qr-front-printed-film','qr-front-dc-print']:return'pcb-main'
 if name.startswith('engine-known-back'):return'pcb-engine'
 if name.endswith('-known-face'):return name.removesuffix('-known-face')
 if name.endswith('-ic-source-face'):return name.removesuffix('-source-face')
 if '-known-front'in name and name.startswith('adapter-'):return name.split('-known-front')[0]+'-pcb'
 return {'blower-hub-label':'blower-hub','fan-side-paper':'main-body-shell','lan-side-paper':'main-body-shell','engine-known-back':'pcb-engine','engine-fpc-source-print':'engine-fpc-ribbon-1','qr-scan-paper':'engine-front-faceplate','qr-dc-paper':'main-body-shell','qr-port-strip-paper':'main-body-shell','xlr5-female-source-face':'xlr5-female-insert','xlr5-male-source-face':'xlr5-male-insert','xlr5-female-push-source':'xlr5-female-push-latch','dmx-terminal-paper':'main-body-shell','dmx-dc-paper':'main-body-shell','dmx-family-paper':'main-body-shell','adapter-3pin-switch-print':'adapter-3pin-termination-switch'}.get(name)

results=[]
for path in sorted(a.scenes.glob('m5stack-*.json')):
 if selected and path.stem not in selected:continue
 data=json.loads(path.read_text());mp=Path(data['sourceModelFile']);assert sha(mp)==data['modelSha256'],'Stale scene';meta=json.loads(mp.read_text());plan=json.loads((mp.parent/'model-plan.json').read_text());world=World(data,data['variants']['original']);checks=[]
 for name in world.parts:
  support=support_for(name)
  if not support:continue
  assert support in world.parts,(name,support);m=world.meshes[name];assert np.allclose(m.face_normals,m.face_normals[0],atol=1e-6);points=world.opaque_samples(name,4 if 'known-'in name or name.endswith('-source-face')else 18);normal=m.face_normals[0];distances=[];bad=[]
  for i,point in enumerate(points):
   hit=world.hit(point+normal*.0001,-normal,[support],max_distance=.1001,cull=False)
   if hit:distances.append(hit[0])
   else:bad.append(dict(sample=i,pointMm=point.tolist()))
  checks.append(dict(surface=name,method='Actual UV/alpha opaque points to named supporting solid within0.1mm. Separate from whole-scene openings.',support=support,samples=len(points),maxSupportDistanceMm=max(distances)if distances else None,unresolvedSamples=bad,status='passed'if points and not bad else'review-required'))
 for name,p in world.parts.items():
  if not p.get('unknown')or not p['material'].get('map'):continue
  support=name.split('-unknown-')[0];assert support in world.parts;points=world.opaque_samples(name,24);normal=world.meshes[name].face_normals[0];bad=[]
  for i,point in enumerate(points):
   if not world.hit(point+normal*.0001,-normal,[support],max_distance=.1001,cull=False):bad.append(dict(sample=i,pointMm=point.tolist()))
  extent=np.ptp(np.array(points),axis=0).tolist()if points else[];checks.append(dict(surface=name+'-actual-glyph-support',support=support,samples=len(points),sampledGlyphExtentMm=extent,unresolvedSamples=bad,status='passed'if points and not bad else'review-required',limitation='Generated geometry status, not source silkscreen. Actual purple/inspection legibility separately reviewed by new current-hash CPU images.'))
 def cavity(label,points,direction,min_depth,required=True):
  direction=np.array(direction,dtype=float);hits=[];bad=[]
  for i,point in enumerate(points):
   hit=world.hit(np.array(point,dtype=float),direction);row=dict(sample=i,pointMm=list(point),firstMaterialDistanceMm=hit[0]if hit else None,firstPart=hit[1]if hit else None);hits.append(row)
   if(required and not hit)or(hit and hit[0]<min_depth):bad.append(row)
  checks.append(dict(surface=label,method='Complete original assembly, actual alpha and materialFrontSide/BackSide/DoubleSide.',samples=len(points),minimumOpenDepthMm=min_depth,firstHits=hits,unresolvedSamples=bad,status='passed'if not bad else'review-required',limitation='Finite displaygeometry only; approximate interior depth, physicalfit/pin1/route/runtime unverified.'))
 def grove(name,axis,face,center,heights):
  points=[]
  for z in heights:
   for offset in[-3,0,3]:points.append([face,center+offset,z]if axis=='x'else[center+offset,face,z])
  cavity(name+'-whole-open-channel',points,[1,0,0]if axis=='x'else[0,1,0],3.5)
 if'mbus-bottom-socket'in world.parts:
  z=next(g for g in plan['geometry']if g['name']=='mbus-bottom-socket')['shape']['centerMm'][2];reference=next(r for r in mbus_source['results']if r['id']==data['id']and r['side']=='back');xs=[c['projectedXMeanMm']for c in reference['columns']];cavity('thirty-whole-assembly-MBus-wells-independent-source-X-nominal-Y',[[x,(i-7)*2.54,z-3.5]for i in range(15)for x in xs],[0,0,1],3.5)
 if'rca-0-outer'in world.parts:
  cavity('three-RCA-female-receiver-holes',[[-35,y+.3*np.cos(t),6.45+.3*np.sin(t)]for y in[14,0,-14]for t in np.arange(4)*np.pi/2],[1,0,0],7);grove('RCA-GroveC','y',-29,-8.9,[9.0,11.5]);cavity('RCA-DC-annular-entry',[[1.4*np.cos(t),-29,9.7+1.4*np.sin(t)]for t in np.arange(4)*np.pi/2],[0,1,0],3.5);cavity('RCA-TRS-open-hole',[[11,-29,10.1]],[0,1,0],3.5)
 if'blower-hub'in world.parts:
  cavity('twenty-actual-case-grille-slots',[[-30,y,4.1]for y in np.linspace(-19,19,20)],[1,0,0],4.5,False);hits=[world.hit(np.array([-9.75+8.5*np.cos(t),1.25+8.5*np.sin(t),10]),np.array([0.,0.,-1.]))for t in np.arange(270)*2*np.pi/270];vanes=sum(h is not None and h[1].startswith('blower-vane-')for h in hits);passed=.18<=vanes/270<=.43;checks.append(dict(surface='blower-real-vane-open-gaps',samples=270,vaneFirstHits=vanes,openGapFirstHits=270-vanes,status='passed'if passed else'review-required',unresolvedSamples=[]if passed else[dict(vaneFraction=vanes/270)],limitation='Static27 estimated thinvanes, not airflow/rotation/thermalperformance.'))
 if'blower-hub'in world.parts or'qr-engine-body'in world.parts:
  isfan='blower-hub'in world.parts;h=6.6 if isfan else 13.2
  hit=world.hit(np.array([30.,30.,h/2]),np.array([-1.,-1.,0.])/np.sqrt(2));expected=(30-(22+5/np.sqrt(2)))*np.sqrt(2);ok=hit and hit[1]=='main-body-shell'and abs(hit[0]-expected)<.06
  checks.append(dict(surface='source-official-R5-outercorner-entire-scene',sourceIds=['reference-1','technical-image-0'],method='OfficialR5 drawing, independent analytic45degree outerboundary; actual entireassembly firsthit must be shell at sourcecurve, not an estimatedR3 rectangle.',samples=1,expectedDistanceMm=expected,firstHit=dict(distanceMm=hit[0],part=hit[1])if hit else None,unresolvedSamples=[]if ok else[dict(expectedDistanceMm=expected)],status='passed'if ok else'review-required'))
  xaxes=[-14,14]if isfan else[-16,16];zz=3.3 if isfan else 6.6
  for side in[-1,1]:
   cavity(('Fan'if isfan else'QR')+'-source-side-mount-holes-'+str(side),[[x,side*30,zz]for x in xaxes],[0,-side,0],4.5,False)
  if isfan:
   for side in[-1,1]:cavity('Fan-source-upper-U-guide-'+str(side),[[.8,side*30,5.8]],[0,-side,0],4.5,False)
 if'rj45-metal-shell'in world.parts:
  cavity('LAN-six-terminal-whole-cavity',[[-29,-6.5+(i-2.5)*3.96,13.8]for i in range(6)],[1,0,0],5);cavity('LAN-DC-annular-entry',[[-29,14+1.4*np.cos(t),13.5+1.4*np.sin(t)]for t in np.arange(4)*np.pi/2],[1,0,0],3.5);cavity('LAN-RJ45-whole-open-mouth',[[-3+x,-29,z]for x in[-3,0,3]for z in[12,15,17]],[0,1,0],6)
  for sub in meta['subassemblies'][1:]:
   name=sub['id']+'-pcb';spec=next(g for g in plan['derivedParts']if g['id']==name);holes=spec['geometry']['holesMm'];offset=sub['displayCenterMm'];cavity(name+'-whole-nine-open-pads',[[offset[0]+np.mean(np.array(h)[:,0]),offset[1]+np.mean(np.array(h)[:,1]),2]for h in holes],[0,0,-1],2.5,False)
 if'qr-engine-body'in world.parts:
  for name,center in[('port-c',14.3),('port-b',0),('port-a',-14.3)]:grove('QR-'+name,'x',-29,center,[9.1,11.8])
  cavity('QR-DC-annular-entry',[[-1+1.4*np.cos(t),-29,6.6+1.4*np.sin(t)]for t in np.arange(4)*np.pi/2],[0,1,0],3.5)
 if'qr-engine-body'in world.parts:
  visible=[];bad=[]
  for name,p in world.parts.items():
   if not p.get('unknown')or not p['material'].get('map'):continue
   points=world.opaque_samples(name,18);normal=world.meshes[name].face_normals[0]
   for point in points[::max(1,len(points)//96)]:
    hit=world.hit(point+normal*40,-normal);row=dict(glyphPart=name,pointMm=point.tolist(),firstPart=hit[1]if hit else None,distanceMm=hit[0]if hit else None);visible.append(row)
    if not hit or hit[1]!=name:bad.append(row)
  checks.append(dict(surface='QR-both-UNKNOWN-whole-scene-first-visible',method='Actual glyphalpha samples from40mm outside openback against ALL complete originalassembly meshes; supportalone is insufficient.',samples=len(visible),firstHits=visible,unresolvedSamples=bad,status='passed'if visible and not bad else'review-required'))
  hits=[];bad=[]
  for x,expected in[(0,'scan-lens-glass'),(7,'scan-secondary-window'),(-7,'scan-illumination-window')]:
   hit=world.hit(np.array([float(x),40.,9.3]),np.array([0.,-1.,0.]));row=dict(pointMm=[x,40,9.3],expected=expected,firstPart=hit[1]if hit else None,distanceMm=hit[0]if hit else None);hits.append(row)
   if not hit or hit[1]!=expected:bad.append(row)
  checks.append(dict(surface='QR-lens-and-two-windows-whole-scene-visible',method='Complete actual originalassembly source opticalcenters must see their own inactive lens/windows before engineframe or shell; no meshes hidden.',samples=3,firstHits=hits,unresolvedSamples=bad,status='passed'if not bad else'review-required',limitation='Static inactive optics; no image sensor/decoding/illumination simulation or calibratedopticalfit.'))
 if'xlr5-female-insert'in world.parts:
  row=meta['photoCalibration']['default5pin']['parts'][0];cavity('DMX-default-five-female-holes',[[35,4.8+y,14.7+z]for y,z in row['contactCentersLocalMm']],[-1,0,0],9);cavity('DMX-DC-upper-photo-configuration-annular-entry',[[-32,-12.3+1.4*np.cos(t),19.6+1.4*np.sin(t)]for t in np.arange(4)*np.pi/2],[1,0,0],4);cavity('DMX-four-terminal-whole-cavity',[[(i-1.5)*3.96,-29,23.5]for i in range(4)],[0,1,0],4);points=[]
  for i in range(3):
   center=world.meshes['adapter-3pin-female-contact-'+str(i)].bounds.mean(0);points.append([100,center[1],center[2]])
  cavity('DMX-supplied-three-female-holes',points,[-1,0,0],9)
 negative=[]
 if'rca-0-outer'in world.parts:
  h=world.hit(np.array([17.,-29.,10.]),np.array([0.,1.,0.]));negative.append(dict(label='Retained earlier draftTRS x17 source-invalid observation',pointMm=[17,-29,10],firstHit=dict(distanceMm=h[0],name=h[1])if h else None,status='retained-outside-aperture-negative-not-passing-mouth',explanation='Current independently measured orthographicsource TRSaxis is x11,z10.1. Oldx17 coordinate remains occluded; no claim that oldprobe passed.'))
 results.append(dict(id=data['id'],modelSha256=data['modelSha256'],checks=checks,negativeObservations=negative));a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(dict(inProgress=True,results=results),indent=2)+'\n');print(data['id'],'checked',len(checks),flush=True)
report=dict(schemaVersion='1',method='NEW actual createManufacturerModel worldgeometry/UV/matrices/originalalpha. Namedpaper/UNKNOWNsupport and whole-scene cavities are distinct. Context-recovered tool, not oldnegative/render receipt; no browser/GPU/hardware/physicalfit/pin1/guest acceptance.',results=results);a.output.write_text(json.dumps(report,indent=2)+'\n')
for row in results:
 for check in row['checks']:print(row['id'],check['surface'],check['status'],len(check['unresolvedSamples']))
assert all(c['status']=='passed'for r in results for c in r['checks']),'Review required; preserve unresolved samples'
