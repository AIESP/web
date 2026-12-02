#!/usr/bin/env python3
import argparse,hashlib,json,math
from pathlib import Path
import numpy as np
from PIL import Image
ap=argparse.ArgumentParser();ap.add_argument('--captures',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);args=ap.parse_args();D=args.captures;source=D/'cn-gallery-5.jpg';raw=source.read_bytes();assert hashlib.sha256(raw).hexdigest()=='6e70ce03019736d6ff101707f18edfa7fa7140abfa6c18a283f4db795a5b9c8c';im=np.asarray(Image.open(source));H,W=im.shape[:2]
def components(mask,minimum=150):
 remaining=set(map(tuple,np.argwhere(mask)));groups=[]
 while remaining:
  seed=remaining.pop();todo=[seed];pts=[]
  while todo:
   y,x=todo.pop();pts.append([x,y])
   for p in[(y-1,x),(y+1,x),(y,x-1),(y,x+1)]:
    if p in remaining:remaining.remove(p);todo.append(p)
  if len(pts)>=minimum:groups.append(np.array(pts))
 return sorted(groups,key=lambda p:-len(p))
def summary(p):return {'pixelCount':len(p),'pixelCentroid':p.mean(0).tolist(),'pixelBounds':[p.min(0).tolist(),p.max(0).tolist()]}
holeWorld=np.array([[18.5,17],[-18.5,17],[18.5,-17],[-18.5,-17]],float);holePixels=np.array([[459.5,563.5],[715.5,238.5],[895,742],[1140,403.5]],float);A=np.linalg.lstsq(np.c_[holeWorld,np.ones(4)],holePixels,rcond=None)[0].T;a,b=A[0,:2];d,e=A[1,:2];dd=d*d+e*e-a*a-b*b;kk=-(a*d+b*e);fz=math.sqrt((-dd+math.sqrt(dd*dd+4*kk*kk))/2);vz=np.array([kk/fz,fz]);backPixels=np.array([[244,257],[556,257],[244,545],[556,545]],float);rows=[];values=[]
for (x,y),(u,v) in zip(backPixels,holePixels):rows +=[[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]];values +=[u,v]
M=np.r_[np.linalg.solve(np.array(rows),np.array(values)),1].reshape(3,3);checks=[]
for name,original,observed in [('SPKmagenta',[294.94,401.94],[721.4,595.74]),('TFgreen',[503.69,403.47],[892.21,375.45])]:
 p=M @ np.r_[original,1];p=p[:2]/p[2];q=M @ np.array([800-original[0],original[1],1]);q=q[:2]/q[2];checks.append({'feature':name,'originalRearPixel':original,'observedGallery5Pixel':observed,'projectedPixel':p.tolist(),'residualPx':float(np.linalg.norm(p-observed)),'horizontalMirrorCounterexamplePixel':q.tolist(),'mirrorResidualPx':float(np.linalg.norm(q-observed))})
mask=(im.max(2)-im.min(2)<20)&(im.max(2)<225);roi=mask.copy();roi[:650]=False;roi[810:]=False;roi[:,:1040]=False;roi[:,1140:]=False;usb=components(roi)[0];origin=A @ np.array([0,-23,1]);usbXZ=(usb-origin) @ np.linalg.inv(np.column_stack([A[:,0],vz])).T;usbXZ[:,1]-=22.5
roi=mask.copy();roi[:690]=False;roi[820:]=False;roi[:,:550]=False;roi[:,730:]=False;slots=sorted(components(roi,150),key=lambda p:p.mean(0)[0]);slotRows=[]
for p in slots:
 yz=(p-A @ np.array([23,0,1])) @ np.linalg.inv(np.column_stack([A[:,1],vz])).T;yz[:,1]-=22.5;slotRows.append({**summary(p),'worldYZDarkBoundsMm':[yz.min(0).tolist(),yz.max(0).tolist()],'worldYZDarkCentroidMm':yz.mean(0).tolist()})
roundRows=[]
for name,box,wall in[('round-speaker-front',[455,740,505,780],'X'),('round-speaker-rear',[830,780,875,825],'X'),('round-corner-rear',[955,765,995,810],'corner')]:
 roi=mask.copy();x0,y0,x1,y1=box;roi[:y0]=False;roi[y1:]=False;roi[:,:x0]=False;roi[:,x1:]=False;p=components(roi,100)[0];pixel=p.mean(0)
 if wall=='X':
  yz=np.linalg.solve(np.column_stack([A[:,1],vz]),pixel-A @ np.array([23,0,1]));position=[23,float(yz[0]),float(yz[1]-22.5)];normal=[1,0,0]
 else:
  q=np.array([17.58,-19.75],float)
  for unused in range(6):
   phi=(q[0]-17.2)/5.8;world=np.array([17.2+5.8*math.sin(phi),-17.2-5.8*math.cos(phi),q[1]]);project=A @ np.r_[world[:2],1]+vz*(world[2]+22.5);J=np.column_stack([A[:,0]*math.cos(phi)+A[:,1]*math.sin(phi),vz]);q-=np.linalg.solve(J,project-pixel)
  phi=(q[0]-17.2)/5.8;position=[17.2+5.8*math.sin(phi),-17.2-5.8*math.cos(phi),float(q[1])];normal=[math.sin(phi),-math.cos(phi),0]
 roundRows.append({'id':name,**summary(p),'estimatedWorldPositionMm':position,'estimatedOutwardNormal':normal,'function':'unknown','positionUncertaintyMm':1.5,'sizeUncertaintyMm':.7,'notAnElectricalEndpoint':True})
result={'source':{'file':'cn-gallery-5.jpg','sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'imagePixels':[W,H],'receipt':next(r for r in json.loads((D/'cn-gallery-receipts.json').read_text())if r['archiveName']=='cn-gallery-5.jpg')},'sourceVariantLimit':'SameSKU photo5 rear holes show recessed/empty state unlike retained straight rear photo metal heads; do not rewrite frozen fourhead state. No hiddenBOM/version identity inferred.','registration':{'holeWorldXYmm':holeWorld.tolist(),'observedHolePixels':holePixels.tolist(),'holePixelUncertainty':5,'rearPlaneZmm':-22.5,'affinePixelXY':A.tolist(),'inferredPixelZ':vz.tolist(),'fitResidualPx':np.linalg.norm(np.c_[holeWorld,np.ones(4)] @ A.T-holePixels,axis=1).tolist(),'independentAsymmetricFeatureChecks':checks,'orthographicInferenceNotIndependentCameraCalibration':True},'usb':{**summary(usb),'worldWallYmm':-23,'fullOutwardNormal':[0,-1,0],'worldXZDarkBoundsMm':[usbXZ.min(0).tolist(),usbXZ.max(0).tolist()],'worldXZDarkCentroidMm':usbXZ.mean(0).tolist(),'proposedCaseAccessOnly':{'centerWorldMm':[.4,-23,-10.1],'widthMm':9.6,'heightMm':3.8,'radiusMm':1.7,'positionalUncertaintyMm':1.5,'sizeUncertaintyMm':.7},'metalReceptacleCarrierContactPoseUnknown':True,'noElectricalInterfaceOrWiringPermission':True},'speakerSlots':{'visibleDarkComponents':len(slots),'wallXmm':23,'slots':slotRows,'countsAndContoursOnlyNoManufacturingFit':True},'visibleUnidentifiedRoundApertures':roundRows,'sourceMeasurementOnly':True,'newModelOrCatalogWrites':False};args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'usbWorldDarkBoundsMm':result['usb']['worldXZDarkBoundsMm'],'speakerSlotComponents':len(slots),'featureResidualPx':[c['residualPx']for c in checks],'mirrorCounterexampleResidualPx':[c['mirrorResidualPx']for c in checks],'sourceMeasurementOnly':True}))
