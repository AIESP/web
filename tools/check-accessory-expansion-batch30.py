#!/usr/bin/env python3
"""Independent native paper-support checks, with explicit source-photo bridges.
No browser/GPU, physical fitting, guest, audio or optical acceptance.
"""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np
from PIL import Image
from shapely.geometry import Point,Polygon
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-asr-u194','m5stack-unit-lcd-u120','m5stack-unit-lorae220-433-u170-433','m5stack-unit-thermal2-u149','m5stack-unit-op90-u057']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def hits(t,x,y):
 a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=abs(den)>1e-10;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(x-c[ok,0])+(c[ok,0]-b[ok,0])*(y-c[ok,1]))/den[ok];v[ok]=((c[ok,1]-a[ok,1])*(x-c[ok,0])+(a[ok,0]-c[ok,0])*(y-c[ok,1]))/den[ok];m=ok&(u>=-1e-5)&(v>=-1e-5)&(u+v<=1+1e-5);return t[m,0,2]*u[m]+t[m,1,2]*v[m]+t[m,2,2]*(1-u[m]-v[m])
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--write',action='store_true');a=ap.parse_args();out=[]
 for id in IDS:
  d=ROOT/'web/platform/assets'/id;m=json.load(open(d/'model.json'));buf=(d/'geometry.bin').read_bytes();meshes={p['name']:np.frombuffer(buf,dtype='<f4',count=p['vertexCount']*6,offset=p['byteOffset']).reshape(-1,6)[:,:3].reshape(-1,3,3)for p in m['parts']};checks=[]
  for p in [x for x in m['derivedParts']if x['kind']=='label'or(x['kind']=='photo-surface'and x['id']=='front-paper')]:
   g=p['geometry'];w,h=g.get('sizeMm',next((q['physicalSizeMm']for q in m['textures']if q['file']==p['texture']),None));cx,cy,cz=g['centerMm'];rot=g.get('rotation',[0,0,0]);im=Image.open(d/p['texture']).convert('RGBA');alpha=np.asarray(im)[:,:,3];front=p['id']=='front-paper';support='shell-front'if front else'shell-back';t=meshes[support];miss=[];penetrations=[];gaps=[];zs=[]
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
     x=cx+lx*(-1 if rot[1]==math.pi else 1);y=cy+ly;z=hits(t,x,y)
     if not len(z):miss.append([float(x),float(y)]);continue
     s=float(max(z)if front else min(z));gap=cz-s if front else s-cz;gaps.append(gap);zs.append(s)
     if gap<-.004:penetrations.append([float(x),float(y),s])
   bridge=(front and id.endswith('u194'))or(not front and id.endswith('u120'));ok=not penetrations and(bridge or(not miss and max(gaps,default=999)<.04));checks.append(dict(id=p['id'],support=support,sourceIds=p['sourceIds'],opaqueSamples=len(gaps)+len(miss),missingNativeWindowSamples=len(miss),gapRangeMm=[min(gaps,default=999),max(gaps,default=999)],surfaceRangeZmm=[min(zs,default=999),max(zs,default=999)],penetrations=penetrations[:20],allPenetrationCount=len(penetrations),sourceConfirmedBridge=bridge,bridgeScope='Only independently photographed continuous ASR paper over native vents / LCD back paper at inner edge of access windows. No invented backing.'if bridge else'Native paper pocket',**{'pass':ok}))
  r=dict(id=id,modelSha256=sha(d/'model.json'),method=__doc__,checks=checks,**{'pass':all(q['pass']for q in checks)});out.append(r)
  if a.write:
   p=ROOT/'docs/platform/evidence'/id/'source-surface-check.json';p.parent.mkdir(exist_ok=True,parents=True);p.write_text(json.dumps(r,indent=2)+'\n')
 print(json.dumps(out,indent=2));assert all(q['pass']for q in out),'Review rejected placements before acceptance'
if __name__=='__main__':main()
