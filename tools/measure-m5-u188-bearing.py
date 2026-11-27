#!/usr/bin/env python3
"""Repeatable local photo edge measurement; never treats photo estimates as CAD."""
import hashlib,json,pathlib
import cv2
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];A=R/'web/platform/assets/m5stack-unit-rollercan-lite-u188';E=R/'docs/platform/evidence/m5stack-unit-rollercan-lite-u188/bearing-correction';f=A/'reference-front-photo.jpg';g=cv2.cvtColor(cv2.imread(str(f)),cv2.COLOR_BGR2GRAY);x0,y0,x1,y1=295,300,510,510;edges=cv2.Canny(g[y0:y1,x0:x1],50,130);contours,_=cv2.findContours(edges,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE);rows=[]
for contour in contours:
 if len(contour)<50:continue
 (cx,cy),axes,angle=cv2.fitEllipse(contour)
 if min(axes)>130 and max(axes)<190:rows.append({'contourPoints':len(contour),'centerPx':[cx+x0,cy+y0],'axesPx':list(axes),'angleDegrees':angle})
inner=next(p for p in rows if p['contourPoints']==426);outer=next(p for p in rows if p['contourPoints']==498);ratios=[12.6*outer['axesPx'][i]/inner['axesPx'][i]for i in range(2)];h=cv2.HoughCircles(g,cv2.HOUGH_GRADIENT,1,100,param1=100,param2=30,minRadius=82,maxRadius=92)[0][0];data={'sourceSha256':hashlib.sha256(f.read_bytes()).hexdigest(),'opencv':cv2.__version__,'cropXYXY':[x0,y0,x1,y1],'cannyThresholds':[50,130],'contourMode':'RETR_LIST/CHAIN_APPROX_NONE','ellipseSelection':'426-point inner lip and498-point outer lip are visually selected edges, not automatically certified bearing boundaries. Other nearby contours retained for challenge.','candidates':rows,'selectedInner':inner,'selectedOuter':outer,'axisMatchedOuterDiameterFrom12_6BoreMm':ratios,'conservativeCrossAxisRangeMm':[12.6*min(outer['axesPx'])/max(inner['axesPx']),12.6*max(outer['axesPx'])/min(inner['axesPx'])],'hough':{'dp':1,'minDist':100,'param1':100,'param2':30,'minRadius':82,'maxRadius':92,'centerRadiusPx':h.tolist()},'chosenVisibleOuterDiameterMm':15,'uncertaintyMm':.5,'scope':'Two photograph edge identities may be affected by perspective, rounded edges and reflections. The independent12.6(+.1/0) shaft-bore drawing supplies scale, not a bearing OD/partnumber. Rounded15±.5 and support-pocket/depth estimates remain partial display reconstruction.'};(E/'photo-measurement.json').write_text(json.dumps(data,indent=2)+'\n')
im=Image.open(f).convert('RGB');d=ImageDraw.Draw(im);d.rectangle((x0,y0,x1,y1),outline='#ff00dd',width=2)
for row,color in [(inner,'#00ffdd'),(outer,'#ffff00')]:
 points=cv2.ellipse2Poly(tuple(round(p)for p in row['centerPx']),tuple(round(p/2)for p in row['axesPx']),round(row['angleDegrees']),0,360,2);d.line([tuple(p)for p in points],fill=color,width=2)
im.crop((285,285,520,525)).resize((470,480)).save(E/'source-lip-measurement.webp',quality=95,method=6)
print('Photo axes matches',ratios,'conservative',data['conservativeCrossAxisRangeMm'])
