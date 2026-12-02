#!/usr/bin/env python3
"""Fit four source mounts; hold out26actual clear-hole centres and inspect CAD pad voids."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import label
from shapely.geometry import Polygon
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;source=r/'sources/reference-v12-no-oled.jpg';im=np.array(Image.open(source).convert('RGB'));mask=im.min(2)>225;labs,n=label(mask);components=[]
for k in range(1,n+1):
 yy,xx=np.where(labs==k);area=len(xx)
 if 5<=area<=400:components.append({'x':float(xx.mean()),'y':float(yy.mean()),'areaPx':area,'widthPx':int(np.ptp(xx)+1),'heightPx':int(np.ptp(yy)+1)})
mounts=[]
for lo,hi in[((178,112),(202,137)),((400,112),(424,137)),((178,869),(202,896)),((400,869),(424,896))]:
 c=[q for q in components if lo[0]<q['x']<hi[0]and lo[1]<q['y']<hi[1]and q['areaPx']>80];assert len(c)==1,c;mounts.append(c[0])
source_profile=json.loads((r/'native-v1x-pcb-cross-section.json').read_text());census=[]
for i,loop in enumerate(source_profile['loopPointXYRawMm']):
 poly=Polygon(loop);census.append({'loop':i,'areaMm2':poly.area,'centreRawXY':[poly.centroid.x,poly.centroid.y],'sizeXYMm':np.ptp(loop,axis=0).tolist(),'isValid':poly.is_valid})
(r/'native-pcb-loop-census.json').write_text(json.dumps(census,indent=2)+'\n');native_mounts=sorted([q['centreRawXY']for q in census if abs(q['areaMm2']-np.pi)<.001 and(q['centreRawXY'][1]>95 or q['centreRawXY'][1]<3)],key=lambda q:(-round(q[1],4),q[0]));assert len(native_mounts)==4;A=[]
for(x,y),p in zip(native_mounts,mounts):
 u,v=p['x'],p['y'];A.extend([[-x,-y,-1,0,0,0,u*x,u*y,u],[0,0,0,-x,-y,-1,v*x,v*y,v]])
_,_,V=np.linalg.svd(A);H=V[-1].reshape(3,3);H/=H[2,2]
def project(p):
 v=H@np.r_[p,1];return v[:2]/v[2]
def scale(p):
 c=project(p);return(float(np.linalg.norm(project(np.array(p)+[1,0])-c))+float(np.linalg.norm(project(np.array(p)+[0,1])-c)))/2
checks=[]
for lo,hi,xbound in[(193,211,-20),(392,414,-10)]:
 points=sorted([q for q in components if lo<q['x']<hi and 149<q['y']<415 and q['areaPx']<100],key=lambda q:q['y']);assert len(points)==13,(len(points),points);native=sorted([q for q in census if abs(q['sizeXYMm'][0]-1.8)<.001 and(q['centreRawXY'][0]<xbound if xbound==-20 else q['centreRawXY'][0]>xbound)],key=lambda q:-q['centreRawXY'][1]);assert len(native)==13
 for i,(q,p)in enumerate(zip(native,points)):
  predicted=project(q['centreRawXY']);measured=np.array([p['x'],p['y']]);s=scale(q['centreRawXY']);checks.append({'sourceLoop':q['loop'],'sourceCadCentreRawMm':q['centreRawXY'],'predictedPx':predicted.tolist(),'actualClearHoleComponent':p,'residualPx':float(np.linalg.norm(predicted-measured)),'localScalePxPerMm':s,'whiteClearAreaEquivalentRadiusMm':float(np.sqrt(p['areaPx']/np.pi)/s),'sourceCadCutoutRadiusMm':.9,'side':'left'if xbound==-20 else'right','topToBottomIndex':i})
maxres=max(q['residualPx']for q in checks);median=float(np.median([q['whiteClearAreaEquivalentRadiusMm']for q in checks]));assert maxres<3.0,(maxres,checks);assert median<.65;out={'sourceId':'photo-angle','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'fixedMountOnlyFit':True,'nativeFourMountCentresRawMm':native_mounts,'actualFourMountComponents':mounts,'rawCadToPhotoHomography':H.tolist(),'heldOut26PadCentreChecks':checks,'heldOutMaxResidualPx':maxres,'heldOutMedianResidualPx':float(np.median([q['residualPx']for q in checks])),'sourceCadGeometryNotScaledOrMovedToPass':True,'independentClearHoleMedianEquivalentRadiusMm':median,'sourceCadHeaderVoidRadiusMm':.9,'nativeCadHeaderVoidsNotAcceptedAsActualDrilledHoles':'CAD holes match outer pad/clearance profile, actual white aperture is substantially smaller. Rebuild actual drill/copper from same-SKU photo; do not preserve wrong source1.8mm through hole or invent thick metal filler.','whiteThresholdAndQuantizationUncertainty':'minRGB225; JPEG/shadows/threshold bound radius estimate, not manufacturer drill drawing or metrology. Radius choice in final model must retain estimate uncertainty.','oledFourPadHeaderIsSharedSubset':'Source SCL/SDA annotations are printed beside existing right-row GPIO pads, not a second inner4hole row. Do not fabricate four extra holes. Existing21/22 catalog mapping stays, physical subgroup uses actual shared pads.','sourceCadLoops47Census':{'outer':1,'mounts':4,'gpioPadVoidOutlines':26,'wireHole':1,'sideSwitchPostDrills':6,'usbPostCutouts':4,'smaPostDrills':5},'currentV12PcbThicknessAndCoveredMountFootprintsStillConditional':True};(r/'source-v12-photo-cad-registration.json').write_text(json.dumps(out,indent=2)+'\n');drawing=Image.fromarray(im);d=ImageDraw.Draw(drawing)
for q in checks:
 x,y=q['predictedPx'];d.ellipse([x-7,y-7,x+7,y+7],outline='red',width=1)
for q in mounts:d.ellipse([q['x']-11,q['y']-11,q['x']+11,q['y']+11],outline='blue',width=1)
drawing.save(r/'source-v12-mount-fit-26-heldout-pads.png');print('V1.2 actual4mount fit/26heldout max',maxres,'px; white-hole Rmedian',median,'vs CADvoid R.9; OLEDsharesrightrow, no extra4holes')
