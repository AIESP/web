#!/usr/bin/env python3
"""OwnSKU PCB-hole plane fit and explicit manual visible-envelope samples; not 3D metrology."""
import argparse,pathlib,json,hashlib,math,importlib.util
import numpy as np
from PIL import Image
parser=argparse.ArgumentParser();parser.add_argument('--pcb',type=pathlib.Path,required=True);parser.add_argument('--photo',type=pathlib.Path,required=True);parser.add_argument('--output',type=pathlib.Path,required=True);args=parser.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(args.pcb)=='3c1286b5a55b7bd63a3c5f6d82555cb3aab8bd277d1460d128e459cee68d36a2';spec=importlib.util.spec_from_file_location('pcb',W/'tools/derive-seeed-pcb-plans.py');pcb=importlib.util.module_from_spec(spec);spec.loader.exec_module(pcb);tree=pcb.parse(args.pcb.read_text());photo=np.array(Image.open(args.photo).convert('RGB'));h,w=photo.shape[:2]
holes=[g for g in pcb.elems(tree,'gr_circle')if pcb.one(g,'layer')==['Edge.Cuts']];assert len(holes)==4;actual={tuple(map(float,pcb.one(g,'center'))):g for g in holes};pairs=[([79.814633,173.56],[710,333]),([79.814633,98.656669],[1632,333]),([116.02,98.656669],[1632,778]),([116.02,173.56],[710,778])];observations=[]
for center,seed in pairs:
 assert tuple(center)in actual
 g=actual[tuple(center)];end=list(map(float,pcb.one(g,'end')));radius=math.dist(center,end);assert abs(radius-1.25)<1e-9
 sx,sy=seed;x0,x1=sx-21,sx+22;y0,y1=sy-21,sy+22;rgb=photo[y0:y1,x0:x1];mask=(rgb.min(2)>180)&((rgb.max(2)-rgb.min(2))<35);seen=set();components=[]
 for yy,xx in zip(*np.where(mask)):
  point=(int(xx),int(yy))
  if point in seen:continue
  seen.add(point);todo=[point];component=[]
  while todo:
   x,y=todo.pop();component.append((x,y))
   for qx,qy in[(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
    if 0<=qx<mask.shape[1]and 0<=qy<mask.shape[0]and mask[qy,qx]and(qx,qy)not in seen:seen.add((qx,qy));todo.append((qx,qy))
  if len(component)>100:components.append(np.array(component,dtype=float)+[x0,y0])
 assert components,(center,seed)
 component=min(components,key=lambda a:np.linalg.norm(a.mean(0)-seed));pixel=component.mean(0);assert np.linalg.norm(pixel-seed)<8
 observations.append({'sourcePCBcenterMm':center,'sourceHoleDiameterMm':2*radius,'seedPixel':seed,'actualWhiteComponentPixels':len(component),'pixelCentroid':pixel.tolist()})
XY=np.array([o['sourcePCBcenterMm']for o in observations]);UV=np.array([o['pixelCentroid']for o in observations]);affine=np.linalg.lstsq(np.c_[XY,np.ones(4)],UV,rcond=None)[0];residual=np.linalg.norm(np.c_[XY,np.ones(4)] @ affine-UV,axis=1);A=[];B=[]
for(x,y),(u,v)in zip(XY,UV):A.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);B.extend([u,v])
H=np.r_[np.linalg.solve(np.array(A),np.array(B)),1].reshape(3,3);inverse=np.linalg.inv(H)
def source_point(p):
 v=inverse @ np.r_[p,1];return(v[:2]/v[2]).tolist()
features=[]
for name,points in [('outerClipSpan',[[802,780],[1164,780]]),('whiteFrontBarSpan',[[807,797],[1157,797]]),('blackRearBarSpan',[[815,746],[1146,746]]),('apparentBodyDepth',[[980,741],[980,800]])]:
 src=[source_point(p)for p in points];features.append({'name':name,'manualPixelEndpoints':points,'projectedSourcePCBpointsMm':src,'planeProjectedLengthMm':math.dist(*src),'endpointSelection':'Explicit producer pixel selection; elevated object parallax/perspective and feature semantic identity not calibrated.'})
report={'schemaVersion':1,'pcbSha256':sha(args.pcb),'photoSha256':sha(args.photo),'photoDimensionsPx':[w,h],'fourActualHoleObservations':observations,'sourcePCBToPixelHomographyRows':H.tolist(),'affinePlaneResidualPx':residual.tolist(),'affinePlaneRmsPx':float(np.sqrt((residual**2).mean())),'features':features,'limits':'Fourmountinghole fit is boardplane only; 4point projective fit has no independent residual degrees of freedom. Affine residual is diagnostic, not 3Daccuracy. Manual elevatedconnector feature widths retain +/-0.5mm visual estimate; different envelope/material features may explain F.Fab28.6 vsdescription29.4, not proven exact geometry identity or manufacturerrevision. No pin1/mating/firmware claim.'};args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'affineRmsPx':report['affinePlaneRmsPx'],'features':[{k:r[k]for k in['name','planeProjectedLengthMm']}for r in features]}))
