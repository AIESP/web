#!/usr/bin/env python3
"""Fit the exact UK photograph to a bounded standard-reference hypothesis.
The pin standard match is an appearance assumption, not proof of compliance.
No M012 dimensions or earlier normalized model coordinates are used.
"""
import argparse, json, hashlib
from pathlib import Path
import numpy as np
import cv2
p=argparse.ArgumentParser();p.add_argument('--photo',required=True);p.add_argument('--output',required=True);a=p.parse_args()
# Pixel landmarks are tip-face corner approximations; bevel/occlusion adds 6px uncertainty.
image=np.array([[930,785],[933,829],[960,826],[960,795],[937,925],[942,969],[965,969],[966,936],[1063,962],[1064,987],[1128,1013],[1128,986]],dtype=np.float64)
points=[]
for cx,cy,z,w,h in [(-11.115,0,17.7,6.35,3.975),(11.115,0,17.7,6.35,3.975),(0,22.23,22.73,3.975,7.925)]:
 for dx,dy in [(-1,-1),(1,-1),(1,1),(-1,1)]: points.append([cx+dx*w/2,cy+dy*h/2,z])
points=np.array(points,dtype=np.float64)
fits=[]
for focal in [700,900,1200,1600,2200,3000,4500,6000,9000]:
 K=np.array([[focal,0,750],[0,focal,750],[0,0,1]],dtype=float)
 try:
  ok,r,t=cv2.solvePnP(points,image,K,None,flags=cv2.SOLVEPNP_EPNP)
  ok,r,t=cv2.solvePnP(points,image,K,None,r,t,True,flags=cv2.SOLVEPNP_ITERATIVE)
  projected=cv2.projectPoints(points,r,t,K,None)[0].reshape(-1,2)
  err=np.linalg.norm(projected-image,axis=1)
  R=cv2.Rodrigues(r)[0]
  if np.min((points @ R.T+t.ravel())[:,2])<=0: continue
  # Front shell plane sits behind the cap by an unmeasured 6..12mm.
  # Raw landmarks deliberately remain explicit and do not claim sharp rounded corners.
  shell_pixels=np.array([[742,410],[1377,604],[1330,975],[736,759]],dtype=float)
  for cap in [6,8,10,12]:
   local=[]
   for u,v in shell_pixels:
    d=R.T @ np.linalg.inv(K) @ np.array([u,v,1.]); C=-R.T @ t.ravel(); s=(-cap-C[2])/d[2];local.append(C+s*d)
   q=np.array(local)
   # shell long axis is pin-y, shell width is pin-x.
   size=[float(np.mean([np.linalg.norm(q[1,:2]-q[0,:2]),np.linalg.norm(q[2,:2]-q[3,:2])])),float(np.mean([np.linalg.norm(q[3,:2]-q[0,:2]),np.linalg.norm(q[2,:2]-q[1,:2])]))]
   fits.append({'focalPixels':focal,'capDepthAssumptionMm':cap,'rmsPixels':float(np.sqrt(np.mean(err**2))),'maxPixels':float(err.max()),'shellLongWidthMm':size,'rvec':r.ravel().tolist(),'tvec':t.ravel().tolist(),'projectedPixels':projected.tolist(),'shellPlaneCornersMm':q.tolist()})
 except cv2.error: pass
best=min(fits,key=lambda x:x['rmsPixels'])
retained=[x for x in fits if x['rmsPixels']<=best['rmsPixels']+2]
result={'schemaVersion':1,'status':'ESTIMATION_HYPOTHESIS_NOT_MANUFACTURING_CALIBRATION','photoSha256':hashlib.sha256(Path(a.photo).read_bytes()).hexdigest(),'photoPixels':[1500,1500],'pinReference':{'source':'Globtek-hosted Intertek report 130700043SHA-001, physical PDF page16 / printed page22, BS1363-3 Figure4','scope':'standard geometry only; no M5 compliance claim','assumption':'Exact A024-D UK photograph uses this nominal layout. Tip bevel and hand landmarks are approximate. Standard identity is not certification.','nominalMm':{'halfPitch':11.115,'rowPitch':22.23,'shortProjection':17.7,'longProjection':22.73,'shortSection':[6.35,3.975],'longSection':[3.975,7.925]}},'landmarkUncertaintyPixels':6,'imageLandmarks':image.tolist(),'pinReferencePointsMm':points.tolist(),'bodyPlaneLandmarksPixels':[[742,410],[1377,604],[1330,975],[736,759]],'projectionModel':'pinhole camera, square pixels, principal point image centre, no distortion; focal length bounded sweep, model mismatch unmeasured','bestFit':best,'retainedFits':retained,'rangeOfRetainedShellLongWidthMm':[[min(x['shellLongWidthMm'][i] for x in retained),max(x['shellLongWidthMm'][i] for x in retained)]for i in range(2)],'limitations':['Rounded boundary points do not specify manufactured corners.','Cap-to-shell depth6..12mm is an explicit unmeasured hypothesis.','Lens distortion, perspective fitting degeneracy, tip bevel and source resizing prevent manufacturing calibration.','Shell thickness and wire length cannot be derived from these landmarks.','The 1.5A photographed revision is not established as the current 1A catalog shipment.']}
Path(a.output).parent.mkdir(parents=True,exist_ok=True);Path(a.output).write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({'bestRms':best['rmsPixels'],'bestMax':best['maxPixels'],'range':result['rangeOfRetainedShellLongWidthMm']}))
