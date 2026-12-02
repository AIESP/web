#!/usr/bin/env python3
"""Independent four native mount registration to exact Supreme SKU images, no CAD scaling."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root
raw=np.array([[14.365,-47.68],[-14.285,-47.68],[14.285,47.55],[-14.365,47.57]])
photo=np.array([[214.,164.],[447.,164.],[214.,936.],[447.,936.]])
def homography(p,q):
 A=[];b=[]
 for(x,y),(u,v)in zip(p,q):A.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);b.extend([u,v])
 return np.r_[np.linalg.solve(A,b),1].reshape(3,3)
def project(H,p):
 v=np.c_[p,np.ones(len(p))]@H.T;return v[:,:2]/v[:,2:]
H=homography(raw,photo);inv=np.linalg.inv(H);world=np.diag([-1.,-1.,1.,1.]);reg={'sourceBracketMemberSha256':'090fbc3f1b529f712b01492f72f3d492d735037675f8c19ea78801c3f6c185df','photoSourceId':'lilygo-t-beam-supreme-official-photo-0','photoSha256':hashlib.sha256((r/'sources/lilygo-t-beam-supreme-official-photo-0.jpg').read_bytes()).hexdigest(),'fourNativeHoleXYMm':raw.tolist(),'fourObservedPhotoHoleCentresPx':photo.tolist(),'photoPointUncertaintyPx':1.5,'nativeXYToPhotoHomography':H.tolist(),'photoToNativeXYHomography':inv.tolist(),'nativeToAssemblyMatrixRows':world.tolist(),'transformBasis':'Proper rigid Rz180 only: image upper OLED/RF becomes assembly +Y; source geometry dimensions/triangles not scaled. Native +Z is component/display side. Photo U and downward V are not a left-handed 3D transform.','nativeMountResidualPixels':np.linalg.norm(project(H,raw)-photo,axis=1).tolist(),'heldOutCentreMount':{'sourceBracketCylinderFace':72,'nativeMm':[13.295,16.83],'observedPhotoPx':[220.8,689.0],'predictedPhotoPx':project(H,[[13.295,16.83]])[0].tolist(),'residualPx':float(np.linalg.norm(project(H,[[13.295,16.83]])[0]-[220.8,689.])), 'uncertainty':'Bracket support hole versus photographed screw-head centre and depth parallax; held out from four-corner fit.'},'photoObservedBoardCornersPx':[[199.,144.],[464.,144.],[464.,963.],[199.,963.]],'photoObservedSmaTipAndPcbTailPx':[[411.,36.],[331.,963.]],'independentManufacturerEnvelopeMm':[114.6,33,28],'envelopeSourceId':'lilygo-t-beam-supreme-official-photo-2','envelopeScope':'Annotated complete stock product, excludes detachable flexible external antenna and 18650 cell; not a command to scale individual CAD or PCB.'}
for field in ['photoObservedBoardCornersPx','photoObservedSmaTipAndPcbTailPx']:
 q=project(inv,reg[field]);reg[field.replace('Px','NativeMm')]=q.tolist();reg[field.replace('Px','AssemblyMm')]=(-q).tolist()
reg['photoOuterPcbDimensionEstimateMm']=np.ptp(np.array(reg['photoObservedBoardCornersAssemblyMm']),axis=0).tolist();reg['photoEstimatedSmaToPcbTailLengthMm']=float(np.ptp(np.array(reg['photoObservedSmaTipAndPcbTailAssemblyMm'])[:,1]));reg['sourceBracketKeptEntireNoMirrorOrScale']=True;reg['estimateNotManufacturingCalibration']=True;(r/'source-photo-native-registration.json').write_text(json.dumps(reg,indent=2)+'\n');print('4-native-hole fit; holdout',reg['heldOutCentreMount']['residualPx'],'px; PCBphoto',reg['photoOuterPcbDimensionEstimateMm'],'SMA-to-tail',reg['photoEstimatedSmaToPcbTailLengthMm'],'mm')
