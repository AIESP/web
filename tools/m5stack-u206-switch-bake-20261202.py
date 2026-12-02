#!/usr/bin/env python3
"""Source-visible U206 switch casing envelope + real white support perimeter, not contacts."""
import argparse,json,math,hashlib
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon
p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
def rounded(w,r,n=10):
 q=[]
 for cx,cy,start in [(w/2-r,w/2-r,0),(-w/2+r,w/2-r,90),(-w/2+r,-w/2+r,180),(w/2-r,-w/2+r,270)]:
  for t in np.linspace(start,start+90,n,endpoint=False):q.append([cx+r*math.cos(math.radians(t)),cy+r*math.sin(math.radians(t))])
 return np.array(q)
def loft(w0,w1,z0,z1,r=.7):
 b=rounded(w0,r);t=rounded(w1,r);n=len(b);v=np.vstack([np.column_stack([b,np.full(n,z0)]),np.column_stack([t,np.full(n,z1)]),[0,0,z0],[0,0,z1]]);f=[]
 for i in range(n):
  j=(i+1)%n;f.extend([[i,j,n+j],[i,n+j,n+i],[2*n,j,i],[2*n+1,n+i,n+j]])
 m=trimesh.Trimesh(vertices=v,faces=f);assert m.is_watertight and m.volume>0;return m
outer=loft(14.5,10,19.3,24);inner=loft(13.35,8.65,19.25,24.05,r=.3);body=trimesh.boolean.difference([outer,inner],engine='manifold');outline=Polygon(rounded(15.6,.9),[rounded(12.1,.8)[::-1]]);base=trimesh.creation.extrude_polygon(outline,height=.8,engine='earcut');base.apply_translation([0,0,18.5]);assert body.is_watertight and base.is_watertight
parts=[]
for name,m in [('key-switch-stem',body),('key-switch-base-frame',base)]:
 arr=np.concatenate([m.triangles,np.repeat(m.face_normals[:,None,:],3,axis=1)],axis=2).astype('<f4').reshape(-1,6);raw=arr.tobytes();(a.out/(name+'.bin')).write_bytes(raw);parts.append({'name':name,'vertices':len(arr),'boundsMm':m.bounds.tolist(),'watertight':bool(m.is_watertight),'volumeMm3':float(m.volume),'sha256':hashlib.sha256(raw).hexdigest()})
r={'sourceIds':['u206-photo-0-recheck-20261202','u206-photo-5-recheck-20261202','u206-doc-photo-05-recheck-20261202','u206-dimensions-recheck-20261202'],'sourceFrontBodyPixels':[349,575,850,961],'bodyWidthMm':23.9,'sourceTransparentBaseXRange':[450,752],'sourceTransparentTopXRange':[493,707],'sourceWhiteBaseXRange':[439,765],'sourceMeasuredClearBaseWidthMm':302*23.9/501,'sourceMeasuredClearTopWidthMm':214*23.9/501,'sourceMeasuredWhiteBaseWidthMm':326*23.9/501,'chosenClearBaseWidthMm':14.5,'chosenClearTopWidthMm':10,'chosenWhiteBaseWidthMm':15.6,'whiteBaseInnerOpeningMm':12.1,'whiteBaseInnerOpeningBasis':'Own official12.1mm switchopening; align existing reconstructedcap hole, not electricalcontact socketstandard.','whiteBaseZmm':[18.5,19.3],'clearBodyZmm':[19.3,24],'retainedRedCapBottomZmm':24,'caseUpperTopZmm':18.5,'gapsMm':{'caseToWhiteBase':0,'baseToClearBody':0,'clearBodyToRedCap':0},'uncertainty':'Source-widths±0.7mm for softedges/perspective; unseenYsectionassumedbounded square from own oblique/backviews±0.8mm; wall~0.6mm and0.8mm baseheight estimated±0.3mm; sourceouterenvelope only, not hotswapcontacts/measuredmating.','whiteBaseIsSourceVisiblePlasticRetainerNotSealOrFiller':True,'blueSliderAndMetalContactsStillUnmodeled':True,'parts':parts};(a.out/'switch-envelope-check.json').write_text(json.dumps(r,indent=2)+'\n');print(r)
