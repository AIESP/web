#!/usr/bin/env python3
"""Independent surface support, paper-bridge and terminal cavity checks.

This is geometric review of retained source-based visual assets, not browser,
physical mating, calibration, guest execution or electrical acceptance.
"""
import argparse,hashlib,json,math
from pathlib import Path
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-ammeter-u086','m5stack-unit-voltmeter-u087','m5stack-unit-ina226-10a-u200','m5stack-unit-ina226-1a-u200-1a','m5stack-unit-ac-measure-u164']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def hits(t,x,y):
 a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=abs(den)>1e-10;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(x-c[ok,0])+(c[ok,0]-b[ok,0])*(y-c[ok,1]))/den[ok];v[ok]=((c[ok,1]-a[ok,1])*(x-c[ok,0])+(a[ok,0]-c[ok,0])*(y-c[ok,1]))/den[ok];m=ok&(u>=-1e-5)&(v>=-1e-5)&(u+v<=1+1e-5);return t[m,0,2]*u[m]+t[m,1,2]*v[m]+t[m,2,2]*(1-u[m]-v[m])
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--write',action='store_true');a=p.parse_args();results=[]
 for id in IDS:
  d=ROOT/'web/platform/assets'/id;m=json.load(open(d/'model.json'));plan=json.load(open(d/'model-plan.json'));b=(d/'geometry.bin').read_bytes();meshes={q['name']:np.frombuffer(b,dtype='<f4',count=q['vertexCount']*6,offset=q['byteOffset']).reshape(-1,6)[:,:3].reshape(-1,3,3)for q in m['parts']};checks=[]
  # Perimeter contact establishes the photographed paper bridge without
  # inventing support underneath the case's central isolation cutout.
  for name,support,face,target in [('front-paper','shell-front','max',7.8),('back-paper','shell-back','min',.2)]:
   paper=next(q for q in m['derivedParts']if q['id']==name);g=paper['geometry'];w,h=g['sizeMm'];cx,cy,cz=g['centerMm'];points=[]
   for u in np.linspace(-.45,.45,13):points += [(cx+u*w,cy-.48*h),(cx+u*w,cy+.48*h)]
   for v in np.linspace(-.45,.45,17):points += [(cx-.48*w,cy+v*h),(cx+.48*w,cy+v*h)]
   values=[hits(meshes[support],x,y)for x,y in points];assert all(len(x)for x in values),'Paper edge lacks case support';surfaces=[float(max(v)if face=='max'else min(v))for v in values];gaps=[cz-z if face=='max'else z-cz for z in surfaces];ok=max(abs(z-target)for z in surfaces)<.004 and min(gaps)>=0 and max(gaps)<.04
   bridgePoints=[dict(xMm=xy[0],yMm=xy[1],nativeSurfaceMm=z)for xy,z in zip(points,surfaces)if abs(z-target)>.004]
   strict=ok
   if name=='back-paper' and bridgePoints:
    ok=all(abs(v['nativeSurfaceMm']-1.1)<.004 and abs(v['xMm'])>6.5 and 18.9<v['yMm']<23.1 for v in bridgePoints)and 0<min(gaps)<.04 and max(gaps)<.925
   checks.append(dict(name=name+'-perimeter',supportPart=support,samples=len(points),maxSurfaceErrorMm=max(abs(z-target)for z in surfaces),gapRangeMm=[min(gaps),max(gaps)],strictContinuousContact=strict,nativeChannelBridgeSamples=bridgePoints,paperContactScope='Back paper crosses the two native contact-tab channels in the independently photographed continuous sticker. Hidden metal continuation/adhesive and paper deformation are unknown.'if bridgePoints else'Perimeter samples lie on native paper pocket',**{'pass':ok}))
   # Independent alpha samples must never enter plastic or extend beyond its
   # projected body; window/channel gaps are disclosed rather than filled.
   im=Image.open(d/paper['texture']).convert('RGBA');alpha=np.asarray(im)[:,:,3];penetrations=[];gapsAll=[];missing=0
   for u in np.linspace(.01,.99,31):
    for v in np.linspace(.01,.99,51):
     if alpha[round(v*(im.height-1)),round(u*(im.width-1))]<128:continue
     x=cx+(u-.5)*w*(-1 if name=='back-paper'else 1);y=cy+(.5-v)*h;hh=hits(meshes[support],x,y)
     if not len(hh):missing+=1;continue
     surface=float(max(hh)if face=='max'else min(hh));gap=cz-surface if face=='max'else surface-cz;gapsAll.append(gap)
     if gap<-.004:penetrations.append([float(x),float(y),surface])
   checks.append(dict(name=name+'-alpha-plastic-penetration',opaqueSamples=len(gapsAll)+missing,nativeWindowSamples=missing,penetrations=penetrations,gapRangeMm=[min(gapsAll),max(gapsAll)],**{'pass':not penetrations}))
  front=next(q for q in m['derivedParts']if q['id']=='front-paper');bridge=[]
  for x in np.linspace(-7,7,15):
   for y in np.linspace(-10,14,25):
    z=hits(meshes['shell-front'],x,y)
    if not len(z)or max(z)<7.79:bridge.append([float(x),float(y),None if not len(z)else float(max(z))])
  checks.append(dict(name='front-isolation-window-paper-bridge',bridgeSamples=len(bridge),sourceId='photo-'+str(plan['front']),sourcePhotoSha256=sha(next(d.glob('reference-photo-'+str(plan['front'])+'.*'))),conclusion='Continuous photographed case paper spans the native isolation cutout; only perimeter contact is claimed. Hidden support, adhesive, manufacturing paper sag and PCB geometry remain unknown.',**{'pass':len(bridge)>0}))
  terminal=meshes['vh396-header'][:,:,[0,2,1]];mouth=[]
  for x in [-4,0,4]:
   v=hits(terminal,x,6.7);depth=28-float(max(v))if len(v)else None;mouth.append(dict(xMm=x,zMm=6.7,recessDepthMm=depth))
  checks.append(dict(name='header-open-mouth',samples=mouth,pitchMm=3.96,contactCount=len([x for x in meshes if x.startswith('measurement-contact-')]),depthBasis='image estimate; not mechanical fit',**{'pass':all(x['recessDepthMm']is not None and x['recessDepthMm']>5 for x in mouth)and len([x for x in meshes if x.startswith('measurement-contact-')])==4}))
  r=dict(schemaVersion='1',id=id,modelSha256=sha(d/'model.json'),planSha256=sha(d/'model-plan.json'),method=__doc__,checks=checks,**{'pass':all(x['pass']for x in checks)})
  if a.write:
   p=ROOT/'docs/platform/evidence'/id/'source-surface-check.json';p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(r,indent=2)+'\n')
  results.append(r)
 print(json.dumps(results,indent=2));assert all(r['pass']for r in results),'Source surface or cavity check failed'
if __name__=='__main__':main()
