#!/usr/bin/env python3
"""Source-photo/renderer comparison; image registration never changes CAD.
Fit four measured PTH endpoints, retain20other pad-centre residuals and all limits.
"""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from scipy import ndimage
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;data=json.loads((r/'browser/captures.json').read_text());photo=r/'sources/store-gallery-0.jpg';source=np.array(Image.open(photo).convert('RGB'));records=[]
for side,x in [('high-x',125),('low-x',452)]:
 for n in range(1,13):
  y=227+(n-1)*(628-227)/11;left=int(round(x))-11;top=int(round(y))-11;crop=source[top:top+23,left:left+23];yy,xx=np.mgrid[:23,:23];mask=(crop.min(2)>220)&((xx-11)**2+(yy-11)**2<9**2);labels,count=ndimage.label(mask);candidates=[]
  for k in range(1,count+1):
   iy,ix=np.where(labels==k)
   if len(ix)>30:candidates.append((len(ix),float(ix.mean()+left),float(iy.mean()+top)))
  assert candidates,(side,n);pixels,cx,cy=max(candidates);id='gpio-pad-row-'+side+'-12p:top-order-%02d'%n;render=next(q for q in data['registration']if q['id']==id);records.append({'id':id,'sourcePx':[cx,cy],'sourceBrightPixels':pixels,'renderPx':render['canvasPx'],'localMm':render['localMm'],'fitEndpoint':n in[1,12]})
def homography(rows):
 matrix=[];rhs=[]
 for q in rows:
  x,y=q['renderPx'];u,v=q['sourcePx'];matrix.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);rhs.extend([u,v])
 return np.r_[np.linalg.solve(np.array(matrix),np.array(rhs)),1].reshape(3,3)
h=homography([q for q in records if q['fitEndpoint']]);inverse=np.linalg.inv(h);inverse/=inverse[2,2];errors=[]
for q in records:
 p=h@np.r_[q['renderPx'],1];p=p[:2]/p[2];q['registeredRenderPx']=p.tolist();q['residualPx']=float(np.linalg.norm(p-q['sourcePx']));
 if not q['fitEndpoint']:errors.append(q['residualPx'])
assert len(errors)==20;assert max(errors)<4,max(errors);render=Image.open(r/'browser/assembled-front.png').convert('RGB');registered=render.transform((1000,1000),Image.Transform.PERSPECTIVE,inverse.reshape(-1)[:8],resample=Image.Resampling.BICUBIC);cropbox=(95,103,486,890);left=Image.fromarray(source).crop(cropbox);right=registered.crop(cropbox);scale=1.;width=left.width;height=left.height;figure=Image.new('RGB',(width*2+36,height+70),'white');figure.paste(left,(8,35));figure.paste(right,(width+28,35));draw=ImageDraw.Draw(figure);draw.text((10,10),'LILYGO current source photo',fill='black');draw.text((width+30,10),'Actual renderer (image registration only)',fill='black');draw.text((10,height+48),'4 PTH endpoints fitted;20 held-out centres checked. No CAD scale fitting.',fill='black');figure.save(r/'photo-render-comparison.jpg',quality=91);out={'sourcePhotoId':'ttgo-display-store-gallery-0','sourcePhotoSha256':hashlib.sha256(photo.read_bytes()).hexdigest(),'actualRendererGeometrySha256':data['geometrySha256'],'sourcePixelSelection':'Threshold>220 in independent±9pixel circular neighborhoods of current manufacturerfrontphotograph, nominalcentres126/452and227..628; each physicalpad counted once. About±2px source-selection/photograph uncertainty.','fourEndpointImageTransform':h.tolist(),'noCadGeometryOrCameraAdjustedToPhoto':True,'heldOutPadCentreCount':20,'heldOutRmsPx':float(np.sqrt(np.mean(np.square(errors)))),'heldOutMaxPx':float(max(errors)),'all24SourceAndRenderCentres':records,'sourceBoardDimensionDrawing':'store-description-1.jpg labels51.49×25.09, rowspacing22.86; actualCAD51.485×25.192 and22.9108 remain unscaled, source differences retained.','aaLimit':'Current off-black active boundary not independently measurable. Nominal1.14in/135:240 gives14.20×25.24±.4estimate. Historical whitepromotional pixels are not a trustworthy independent AA drawing and were not fitted.','appearanceLimits':'Source photographicIC/revision/branding variants retained; currentgalleryshows24terminalQFN andLILYGO print, nativeSOP10gullwings rejected. CAD library text is not certified actual partmarking; unseen circuitry, solderfillets and exactmaterials unknown.','resetExtentMeasurement':'negative-early-reset-extent.json, front/back8/9px outsidePCB plus nativebodyinset motivates1.5±.3mm frombodyedge.','figureRegistrationIsDiagnosticNotManufacturingCalibration':True};(r/'photo-comparison-method.json').write_text(json.dumps(out,indent=2)+'\n');print('PHOTO20holdout RMS',out['heldOutRmsPx'],'max',out['heldOutMaxPx'],'noCADscale fit')
