#!/usr/bin/env python3
"""Record source-visible M134 rear support/10vents/2heads and M005 brass color.
This is a new correction to checkpoint36575, whose negative CPU is retained in Git.
"""
import hashlib,json,pathlib
import cv2,numpy as np
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];p=R/'docs/platform/research/m5-accessory-batch51-rebuild-plan.json';d=json.loads(p.read_bytes());x=next(x for x in d['items']if x['sku']=='M134');A=R/'web/platform/assets'/x['id'];D=R/'docs/platform/evidence'/x['id'];im=cv2.imread(str(A/'reference-back-photo.jpg'),0);n,l,stats,centers=cv2.connectedComponentsWithStats((im[510:575,195:280]<60).astype('uint8'));pixels=[]
for stat,center in zip(stats[1:],centers[1:]):
 if 30<stat[4]<150:pixels.append((center+[195,510]).tolist())
assert len(pixels)==10
# Same-plane lower mounting holes supply independent44mm distance; almost normal view.
left=[194.8,609.7];right=[607.3,609.5];scale=44/(right[0]-left[0]);cx=(left[0]+right[0])/2;cy=(left[1]+right[1])/2
world=lambda px,py:[(cx-px)*scale,(cy-py)*scale-22]
x['newRearSupport']={'sourceId':'back-photo','sourceSha256':hashlib.sha256((A/'reference-back-photo.jpg').read_bytes()).hexdigest(),'sourceLowerMountCentersPixels':[left,right],'independentMountDistanceMm':44,'pixelsToMm':scale,'projection':'Source near-normal rearphoto, +X mirrored; sameplane mountscale, isotropicYZ assumption bounded bysourceangle/edge comparison. Not boardCAD.','positionUncertaintyMm':.4,'thicknessMm':1.2,'thicknessUncertaintyMm':.5,'backFaceZ':0,'thicknessBasis':'Photo/drawing-constrained partial backing web inside the4mm frame; hiddenprofile exact thickness unknown.','vents':{'count':10,'sourcePixelCenters':pixels,'centersMm':[world(*v)for v in pixels],'diameterMm':1.1,'diameterUncertaintyMm':.2,'detection':'ROI x195..280,y510..575, grayscale<60, 30<componentArea<150px; sourceobserved3/4/3, no gridcount inference'},'sensorClearanceCutMm':[35.4,38.4,-7.5,5],'sensorClearanceUnknownMm':.2,'usbBayCutMm':[12,17.5,17,-1.25],'usbGuardCutMm':[12.4,17.4,19,16.5],'scope':'Only source-visible rearbacking web, lower10vents, andapproxphoto-boundedclearance. No hiddenbracket/circuit/airflow behavior.'}
H=cv2.getPerspectiveTransform(np.array([[435,344],[635,344],[635,539],[435,539]],np.float32),np.array([[-5,6],[-25,6],[-25,-14],[-5,-14]],np.float32));pix=np.array([[[458,365],[612,520]]],np.float32);xy=cv2.perspectiveTransform(pix,H)[0]
x['newFanCoverHeads']={'sourcePixels':pix[0].tolist(),'physicalCentersMm':xy.tolist(),'diameterMm':2.2,'heightMm':.2,'backFaceZ':-8.3,'uncertaintyMm':.4,'hiddenThreadLengthMm':None,'count':2,'scope':'Two actuallyvisiblefan-covercrossheadexteriors; approximate shallowcrossrecess, no installed thread/standardcertification.'}
x['newRearLegend']={'quadPixels':[[303,602],[503,602],[503,632],[303,632]],'centerMm':[-.8,-22.8],'sizeMm':[21.3,3.2],'backFaceZ':-.016,'scope':'Source-visible coloredpinlegend only on actualgraybackingweb. Pin1/mating remainsunverified.'}
ann=Image.open(A/'reference-back-photo.jpg').convert('RGB');dr=ImageDraw.Draw(ann)
for i,(u,v)in enumerate(pixels):dr.ellipse((u-8,v-8,u+8,v+8),outline='red',width=2);dr.text((u+6,v-12),str(i+1),fill='red')
for u,v in pix[0]:dr.ellipse((u-14,v-14,u+14,v+14),outline='blue',width=3)
ann.save(D/'rear-source-vent-head-landmarks.png');p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
negative={'schemaVersion':'1','revision':'36575b59c0e4e0bb3ed8ed1ea5f63ea5a8115bb4','modelSha256':'d9878a8519060b1b842eab0c32412a65096cf28f9c11ae472c28468c11c4a74b','geometrySha256':'a87ff209a9c4842af751dd50a128093a6ff4891e850699420e138266a89be991','negativeFinding':'Source rear shows continuousgraybackingweb with10vents and2fan-coverheads; checkpoint hasgreenPCBexposed andplainfanpatch. Existingperimeter isnot the sourceweb.','oldContactSha256':'9accab220bd3347f576f3a755705617446278a6a78ddf3ca799924e1a8ecb6cc','correctiveSource':x['newRearSupport'],'visibleHeadReview':x['newFanCoverHeads'],'effect':'Addsource-visiblepartialweb/holes/headexteriors. No hiddeninternals, newpin1/fit/runtimeclaims.'};(D/'rear-support-negative.json').write_text(json.dumps(negative,indent=2)+'\n');print('Recorded10 individuallysourceobserved vents +2heads, retained36575negative.')
