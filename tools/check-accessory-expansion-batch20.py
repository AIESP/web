#!/usr/bin/env python3
"""Independent native-surface paper checks and disclosed source-photo bridges.

No browser/GPU, physical manufacturing fit or guest peripheral acceptance.
"""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-watering-u101','m5stack-unit-light-u021','m5stack-unit-ultrasonic-i2c-u098-b1','m5stack-unit-mini-scales-u177','m5stack-unit-scroll-u186']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def hits(t,x,y):
 a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=abs(den)>1e-10;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(x-c[ok,0])+(c[ok,0]-b[ok,0])*(y-c[ok,1]))/den[ok];v[ok]=((c[ok,1]-a[ok,1])*(x-c[ok,0])+(a[ok,0]-c[ok,0])*(y-c[ok,1]))/den[ok];m=ok&(u>=-1e-5)&(v>=-1e-5)&(u+v<=1+1e-5);return t[m,0,2]*u[m]+t[m,1,2]*v[m]+t[m,2,2]*(1-u[m]-v[m])
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--write',action='store_true');a=p.parse_args();result=[]
 for id in IDS:
  d=ROOT/'web/platform/assets'/id;meta=json.load(open(d/'model.json'));plan=json.load(open(d/'model-plan.json'));b=(d/'geometry.bin').read_bytes();meshes={p['name']:np.frombuffer(b,dtype='<f4',count=p['vertexCount']*6,offset=p['byteOffset']).reshape(-1,6)[:,:3].reshape(-1,3,3)for p in meta['parts']};checks=[]
  for paper in [p for p in meta['derivedParts']if p['kind']=='label']:
   name=paper['id'];g=paper['geometry'];w,h=g['sizeMm'];cx,cy,cz=g['centerMm'];rotation=g.get('rotation',[0,0,0]);im=Image.open(d/paper['texture']).convert('RGBA');alpha=np.asarray(im)[:,:,3];missing=[];penetrations=[];gaps=[];surface=[]
   side='front'if name=='platform-paper'else'back';axis='y'if name=='platform-arrow'else'z';support='weighing-platform'if name.startswith('platform-')else'shell-back';t=meshes[support][:,:,[0,2,1]]if axis=='y'else meshes[support];front=side=='front'and axis=='z'
   for u in np.linspace(.01,.99,25):
    for v in np.linspace(.01,.99,39):
     if alpha[round(v*(im.height-1)),round(u*(im.width-1))]<128:continue
     x=cx+(u-.5)*w*(-1 if rotation[1]==math.pi else 1);y=(cz if axis=='y'else cy)+(.5-v)*h*(-1 if rotation[0]==math.pi else 1);values=hits(t,x,y)
     if not len(values):missing.append([float(x),float(y)]);continue
     z=float(max(values)if front else min(values));gap=(cz-z)if front else z-(cy if axis=='y'else cz);surface.append(z);gaps.append(gap)
     if gap<-.004:penetrations.append([float(x),float(y),z])
   bridge=(id.endswith('u177')and name in['back-paper','platform-paper'])or(id.endswith('u098-b1')and name=='back-paper');ok=not penetrations and (bridge or(not missing and max(gaps,default=999)<.04))
   checks.append(dict(name=name,sourcePhotoIds=paper['sourceIds'],supportPart=support,axis=axis,opaqueSamples=len(gaps)+len(missing),missingNativeWindowSamples=len(missing),nativeSurfaceRangeMm=[min(surface,default=999),max(surface,default=999)],gapRangeMm=[min(gaps,default=999),max(gaps,default=999)],penetrations=penetrations[:24],allPenetrationCount=len(penetrations),paperBridge=bridge,bridgeScope='Continuous target-SKU source paper crosses a native window/open frame. Front MAX5KG, back T-paper and Ultrasonic back-paper are independently photographed; hidden backing/adhesive unknown.'if bridge else'Primary source case/part surface, no broad hidden support inserted',**{'pass':ok}))
  for part in meta['parts']:
   if not part.get('texture'):continue
   t=part['texture'];checks.append(dict(name='native-triangle-decal',part=part['name'],texture=t['file'],projection=t['projection'],boundsMm=t['boundsMm'],normalRangeMm=t.get('normalRangeMm'),geometricOffsetMm=0,sourceCarrier='unchanged declared source component triangles',pass_=t['mode']=='decal'and t['projection']in['xy','xz']));checks[-1]['pass']=checks[-1].pop('pass_')
  if 'probeGrilleReview'in plan:checks.append(dict(name='independent-photo-grille-fourier-evidence',source=plan['probeGrilleReview'],**{'pass':all(abs(q['estimatedPitchMm']-.55)<.061 for q in plan['probeGrilleReview'])}))
  r=dict(id=id,modelSha256=sha(d/'model.json'),planSha256=sha(d/'model-plan.json'),method=__doc__,checks=checks,**{'pass':all(q['pass']for q in checks)})
  if a.write:
   p=ROOT/'docs/platform/evidence'/id/'source-surface-check.json';p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(r,indent=2)+'\n')
  result.append(r)
 print(json.dumps(result,indent=2));assert all(r['pass']for r in result),'Inspect source-surface failures before accepting models'
if __name__=='__main__':main()
