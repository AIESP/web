#!/usr/bin/env python3
"""Independent native/reconstructed paper and PCB-photo support checks.
No browser/GPU, physical fitting, guest, audio or optical acceptance.
"""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np
from PIL import Image
from shapely.geometry import Point,Polygon
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-8servos2-i2c-u222','m5stack-unit-scales-u108','m5stack-addon-display-in-poe-p4-u220','m5stack-atomic-dtu-lorawan-eu868-a152','m5stack-atomic-dtu-nbiot2-v11-a106-v21']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def hits(t,x,y):
 a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=abs(den)>1e-10;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(x-c[ok,0])+(c[ok,0]-b[ok,0])*(y-c[ok,1]))/den[ok];v[ok]=((c[ok,1]-a[ok,1])*(x-c[ok,0])+(a[ok,0]-c[ok,0])*(y-c[ok,1]))/den[ok];m=ok&(u>=-1e-5)&(v>=-1e-5)&(u+v<=1+1e-5);return t[m,0,2]*u[m]+t[m,1,2]*v[m]+t[m,2,2]*(1-u[m]-v[m])
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--write',action='store_true');a=ap.parse_args();out=[]
 for id in IDS:
  d=ROOT/'web/platform/assets'/id;m=json.load(open(d/'model.json'));buf=(d/'geometry.bin').read_bytes();meshes={p['name']:np.frombuffer(buf,dtype='<f4',count=p['vertexCount']*6,offset=p['byteOffset']).reshape(-1,6)[:,:3].reshape(-1,3,3)for p in m['parts']};checks=[]
  for p in [x for x in m['derivedParts']if x['kind']=='label'or(x['kind']=='photo-surface'and (x['id']=='front-paper'or x['id'].startswith('pcb-')or x['id']=='visible-pcb-face'))]:
   g=p['geometry'];w,h=g.get('sizeMm',next((q['physicalSizeMm']for q in m['textures']if q['file']==p['texture']),None));cx,cy,cz=g['centerMm'];rot=g.get('rotation',[0,0,0]);im=Image.open(d/p['texture']).convert('RGBA');alpha=np.asarray(im)[:,:,3];front=p['id']=='front-paper'or p['id'].startswith('pcb-front')or p['id']=='visible-pcb-face';support=('shell-top-cover'if id.startswith('m5stack-atomic')else'shell-front')if p['id']=='front-paper'else'pcb-main'if p['kind']=='photo-surface'else'shell-back';t=meshes.get(support);pcb=next((q for q in m['derivedParts']if q['id']=='pcb-main'),None);miss=[];penetrations=[];gaps=[];zs=[]
   for u in np.linspace(.01,.99,25):
    for v in np.linspace(.01,.99,39):
     # Linear texture sample at normalized UV texel centers; nearest-pixel
     # lookup can misclassify a sub-pixel rounded corner by about0.05mm.
     ix=np.clip(u*im.width-.5,0,im.width-1);iy=np.clip(v*im.height-.5,0,im.height-1);x0=int(ix);y0=int(iy);fx=ix-x0;fy=iy-y0
     av=(1-fy)*((1-fx)*alpha[y0,x0]+fx*alpha[y0,min(x0+1,im.width-1)])+fy*((1-fx)*alpha[min(y0+1,im.height-1),x0]+fx*alpha[min(y0+1,im.height-1),min(x0+1,im.width-1)])
     if av<127.5:continue
     lx=(u-.5)*w;ly=(.5-v)*h
     if p['kind']=='photo-surface':
      point=Point(lx,ly)
      if not Polygon(g['outlineMm']).covers(point)or any(Polygon(q).covers(point)for q in g.get('holesMm',[])):continue
     x=cx+lx*(-1 if rot[1]==math.pi else 1);y=cy+ly
     if t is not None:z=hits(t,x,y)
     else:
      pg=pcb['geometry'];px,py,pz=pg['centerMm'];pw,ph,pd=pg['sizeMm'];boundary=Polygon(pg.get('outlineMm',[[-pw/2,-ph/2],[pw/2,-ph/2],[pw/2,ph/2],[-pw/2,ph/2]]));point=Point(x-px,y-py);inside=boundary.covers(point)and not any(Polygon(q).covers(point)for q in pg.get('holesMm',[]));z=np.array([pz-pd/2,pz+pd/2])if inside else np.array([])
     if not len(z):miss.append([float(x),float(y)]);continue
     s=float(max(z)if front else min(z));gap=cz-s if front else s-cz;gaps.append(gap);zs.append(s)
     if gap<-.004:penetrations.append([float(x),float(y),s])
   bridge=False;ok=not penetrations and(bridge or(not miss and max(gaps,default=999)<.04));checks.append(dict(id=p['id'],support=support,sourceIds=p['sourceIds'],opaqueSamples=len(gaps)+len(miss),missingNativeWindowSamples=len(miss),gapRangeMm=[min(gaps,default=999),max(gaps,default=999)],surfaceRangeZmm=[min(zs,default=999),max(zs,default=999)],penetrations=penetrations[:20],allPenetrationCount=len(penetrations),sourceConfirmedBridge=bridge,bridgeScope='No paper bridge inferred; every opaque sample must have explicit exact-CAD or reconstructed support',**{'pass':ok}))
  r=dict(id=id,modelSha256=sha(d/'model.json'),method=__doc__,checks=checks,**{'pass':all(q['pass']for q in checks)});out.append(r)
  if a.write:
   p=ROOT/'docs/platform/evidence'/id/'source-surface-check.json';p.parent.mkdir(exist_ok=True,parents=True);p.write_text(json.dumps(r,indent=2)+'\n')
 print(json.dumps(out,indent=2));assert all(q['pass']for q in out),'Review rejected placements before acceptance'
if __name__=='__main__':main()
