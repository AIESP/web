#!/usr/bin/env python3
"""Check M032's PCB-plane crop against independent official mounting-hole pitch.

The actual photo has white image margins. These must map outside the PCB, while
four board hole centers map to +/-22mm. This validates the retained projection,
not camera optics, drilled-hole accuracy or complete 1:1 model fit.
"""
import argparse,hashlib,json,pathlib
import numpy as np
import cv2
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-proto132-m032';A=R/'web/platform/assets'/ID
p=argparse.ArgumentParser();p.add_argument('--write',action='store_true');a=p.parse_args();plan=json.loads((A/'model-plan.json').read_text());meta=json.loads((A/'model.json').read_text());cal=plan['frontPhoto']['landmarkCalibration'];src=np.asarray(cal['imageCentersPx'],np.float32);expected=np.asarray([[-22,22],[22,22],[22,-22],[-22,-22]],np.float32)
# Model texture bounds are checked independently of the photo fit recipe.
face=next(p for p in meta['parts'] if p['name']=='pcb-front-photo');assert face['texture']['boundsMm']==[-25,-25,25,25];assert face['texture']['projection']=='xy';assert face['texture']['side']=='front'
quad=np.asarray(plan['frontPhoto']['perspectiveQuad'],np.float32);H=cv2.getPerspectiveTransform(quad,np.asarray([[-25,25],[25,25],[25,-25],[-25,-25]],np.float32));projected=cv2.perspectiveTransform(src[None],H)[0];errors=np.linalg.norm(projected-expected,axis=1);assert float(errors.max())<.01
margin=cv2.perspectiveTransform(np.asarray([[[400,40]]],np.float32),H)[0,0];assert margin[1]>25,'Image margin leaked into the physical board crop'
texture=np.asarray(Image.open(A/'pcb-front.webp').convert('RGBA'));region=texture[65:190,60:600];valid=region[:,:,3]>245;dark=(region[:,:,:3].min(2)<100)&valid;ink=float(dark.sum()/valid.sum());assert ink>.10,'Top board region lost the photographed drill-grid/M5 ink'
old=cv2.getPerspectiveTransform(np.asarray(cal['oldIncorrectQuad'],np.float32),np.asarray([[-25,25],[25,25],[25,-25],[-25,-25]],np.float32));oldErrors=np.linalg.norm(cv2.perspectiveTransform(src[None],old)[0]-expected,axis=1)
report={'schemaVersion':'1','productId':ID,'method':'Source mounting-hole centers matched to separately documented 44mm hole pitch; verify final renderer XY texture bounds and exported homography. A white source-image margin point must be outside PCB, and the upper PCB ink/grid region must retain source detail.','sourceSha256':hashlib.sha256((A/'reference-front-photo.jpg').read_bytes()).hexdigest(),'planSha256':hashlib.sha256((A/'model-plan.json').read_bytes()).hexdigest(),'modelSha256':hashlib.sha256((A/'model.json').read_bytes()).hexdigest(),'textureSha256':hashlib.sha256((A/'pcb-front.webp').read_bytes()).hexdigest(),'sourceHoleCentersPx':src.tolist(),'expectedHoleCentersMm':expected.tolist(),'projectedHoleCentersMm':projected.tolist(),'projectionErrorMm':errors.tolist(),'oldIncorrectProjectionErrorMm':oldErrors.tolist(),'imageMarginPointPx':[400,40],'mappedMarginPointMm':margin.tolist(),'upperRegionDarkInkFraction':ink,'pass':True,'limits':'Landmarks partly occluded; source center uncertainty about1.5px. This checks crop/UV and nominal scale only, not independent optical calibration or manufacturing precision.'}
print(json.dumps(report,indent=2))
if a.write:(R/'docs/platform/evidence'/ID/'pcb-calibration-check.json').write_text(json.dumps(report,indent=2)+'\n')
