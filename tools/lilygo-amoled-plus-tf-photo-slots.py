#!/usr/bin/env python3
"""Measure six actual visible TF roof slots against same-source native card pads.
Photo values remain estimates; this is not net order or mating certification.
"""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
ap=argparse.ArgumentParser();ap.add_argument('--photo',type=Path,required=True);ap.add_argument('--styles',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();assert hashlib.sha256(a.photo.read_bytes()).hexdigest()=='54ba4f9b185fc675ce65a93bde88ab2f946f12680305e193308340b15a6dbd07';im=np.array(Image.open(a.photo).convert('RGB'));x0,y0,x1,y1=1170,942,1450,1005;pixels=im[y0:y1,x0:x1];labels,count=ndimage.label(pixels.max(2)<100);holes=[]
for k in range(1,count+1):
 y,x=np.where(labels==k)
 if len(x)>50 and 10<x.max()-x.min()<30 and 20<y.max()-y.min()<60:holes.append({'boundsImagePx':[int(x.min()+x0),int(y.min()+y0),int(x.max()+x0),int(y.max()+y0)],'centerImagePx':[float((x.max()+x.min())/2+x0),float((y.max()+y.min())/2+y0)],'darkPixels':len(x)})
holes.sort(key=lambda x:x['centerImagePx'][0]);assert len(holes)==6;styles=json.loads(a.styles.read_text());card_indices=[41,40,39,36,35,34];xx=np.array([np.array(styles[i]['exactBoundsMm'])[:,0].mean()for i in card_indices]);image=np.array([q['centerImagePx']for q in holes]);design=np.column_stack([xx,np.ones(6)]);fit=np.linalg.lstsq(design,image,rcond=None)[0];residual=np.linalg.norm(design@fit-image,axis=1);assert residual.max()<1
for i,q,x in zip(card_indices,holes,xx):q.update(referenceNativeCardPadPart=i,estimatedSlotCenterRawMm=[float(x),35.8,2.8],estimatedWidthMm=.6,estimatedLengthMm=1.3,estimateToleranceMm={'x':.08,'y':.15,'width':.1,'length':.15})
out={'sourceIds':['amoled-plus-description-1','amoled-plus-native-cad'],'photoSha256':hashlib.sha256(a.photo.read_bytes()).hexdigest(),'actualPhotoSlots':holes,'nativeEightCardContactPitchMm':1.1,'sixVisiblePositionPattern':'three at one side, skip two middle contacts, three at other side; physical source card pad geometry only, no pad-number/net certification','sourceCardRawXToPhotoXYLeastSquares':fit.tolist(),'maximumFitResidualPx':float(residual.max()),'slotYEstimation':'Approximate metal roof photo Y bounds896..1050 registered to source roofY38.4114..33.1614; centre around975 maps35.8±.15. Not exact optical calibration.','shape':'Round-ended inspection slot .6×1.3, from actual dark component16–17px wide/33–34px long; axis scales≈27–29px/mm. Thickness/cavity remain source roof shape.','allowConnections':False,'electricalPin1Certified':False,'physicalMatingCertified':False};a.evidence_root.mkdir(parents=True,exist_ok=True);(a.evidence_root/'tf-photo-inspection-slots.json').write_text(json.dumps(out,indent=2)+'\n');print('PASS6 actual photo slots, source-pad-position fit residual',residual.max(),'px')
