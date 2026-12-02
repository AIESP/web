#!/usr/bin/env python3
"""Four actual CAD mount axes versus exact-S3 stock photo; all42 pads are held out."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;receipt=next(q for q in json.loads((r/'sources/receipts.json').read_text())if q['id']=='lilygo-t-eth-lite-official-photo-0');source=r/'sources'/receipt['file'];assert hashlib.sha256(source.read_bytes()).hexdigest()==receipt['sha256'];rgb=np.array(Image.open(source).convert('RGB'));mask=rgb.min(2)>220;labels,_=ndimage.label(mask);blobs=[]
for i,s in enumerate(ndimage.find_objects(labels),1):
 if s is None:continue
 yl,xl=s;h=yl.stop-yl.start;w=xl.stop-xl.start;area=int((labels[s]==i).sum())
 if not(20<=area<=1800 and 4<=min(w,h)and max(w,h)<=45 and abs(w-h)<=8):continue
 cy,cx=ndimage.center_of_mass(mask,labels,i)
 if not(95<cy<875 and(100<cx<480 or 520<cx<900)):continue
 blobs.append({'centrePx':[float(cx),float(cy)],'areaPx':area,'bboxPx':[xl.start,yl.start,xl.stop,yl.stop]})
faces=next(q['faces']for q in json.loads((r/'source-selected-faces.json').read_text())if q['sourceComponent']==0);mounts=[q for q in faces if abs(q.get('radiusMm',0)-1.27)<1e-7];assert len(mounts)==4;top=sorted(mounts,key=lambda q:q['axisPointMm'][1],reverse=True)[:2];bottom=sorted(mounts,key=lambda q:q['axisPointMm'][1])[:2];order=sorted(top,key=lambda q:q['axisPointMm'][0])+sorted(bottom,key=lambda q:q['axisPointMm'][0]);raw=np.array([q['axisPointMm'][:2]for q in order])
def homography(p,q):
 A=[];b=[]
 for(x,y),(u,v)in zip(p,q):A.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);b.extend([u,v])
 return np.r_[np.linalg.solve(A,b),1].reshape(3,3)
def project(H,p):
 z=np.c_[p,np.ones(len(p))] @ H.T;return z[:,:2]/z[:,2:]
records=[];pads=np.array([p['centreRawMm']for row in json.loads((r/'source-pad-profiles.json').read_text())['rows']for p in row['pads']])
for side,lo,hi,reverse in[('front',100,480,False),('back',520,900,True)]:
 candidates=[q for q in blobs if lo<q['centrePx'][0]<hi];big=[q['centrePx']for q in candidates if q['areaPx']>800];assert len(big)==4;top=sorted(big,key=lambda q:q[1])[:2];bottom=sorted(big,key=lambda q:q[1],reverse=True)[:2];observed=np.array(sorted(top,key=lambda q:q[0],reverse=reverse)+sorted(bottom,key=lambda q:q[0],reverse=reverse));H=homography(raw,observed);inv=np.linalg.inv(H);holes=[q for q in candidates if q['areaPx']<250];predicted=project(H,pads);held=[];used=set()
 for native,px in zip(pads,predicted):
  n=min(range(len(holes)),key=lambda i:np.linalg.norm(np.array(holes[i]['centrePx'])-px));assert n not in used;used.add(n);actual=np.array(holes[n]['centrePx']);residual=float(np.linalg.norm(actual-px));assert residual<3.;held.append({'nativeDxfPadCentreMm':native.tolist(),'predictedPx':px.tolist(),'observedWhiteHoleCentrePx':actual.tolist(),'residualPx':residual,'localProjectedResidualMm':float(np.linalg.norm(project(inv,[actual])[0]-native))})
 records.append({'side':side,'nativeFourMountCentreMm':raw.tolist(),'sourceFourWhiteMountCentresPx':observed.tolist(),'nativeToPhotoHomography':H.tolist(),'photoToNativeHomography':inv.tolist(),'fitMountMaxResidualPx':float(np.linalg.norm(project(H,raw)-observed,axis=1).max()),'heldOut42PadObservations':held,'heldOutMaxResidualPx':max(q['residualPx']for q in held),'heldOutMaxProjectedResidualMm':max(q['localProjectedResidualMm']for q in held),'noPortsOrComponentEnvelopeUsedForFit':True})
style=json.loads((r/'native-step-styles.json').read_text())[0];c=np.mean(np.array(style['exactBoundsMm']),axis=0);T=np.eye(4);T[:2,3]=-c[:2];report={'photoSourceId':receipt['id'],'photoSha256':receipt['sha256'],'sourceWhiteHoleDetection':{'thresholdMinRgb':220,'whiteAreaRangePx':[20,1800],'mountAreaGreaterThanPx':800,'sourcePixelMeasurementUncertaintyPx':1.5},'nativeMountCylinderFaces':[q['face']for q in order],'records':records,'nativeToAssemblyMatrixRows':T.tolist(),'sourceUnits':'mm','noCadScaleMirrorOrFittingOfGeometry':True,'nativePCBThicknessMm':style['exactBoundsMm'][1][2]-style['exactBoundsMm'][0][2],'legacyReference1And2AreEsp32WroverVariantNotTargetS3Geometry':True,'nominal28x59x11FromLegacyEsp32PhotoNotAppliedAsS3Envelope':True};(r/'source-photo-registration.json').write_text(json.dumps(report,indent=2)+'\n');print('ETH fournative mount/photo fit;84heldoutpad maxpx',[(q['side'],q['heldOutMaxResidualPx'])for q in records],'no CAD scale')
