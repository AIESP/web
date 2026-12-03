#!/usr/bin/env python3
"""Only originalDeck PCB printing and actual elevated componentfaces, no flatrearphoto."""
import argparse,base64,gzip,hashlib,io,json
from pathlib import Path
import numpy as np
from PIL import Image
from shapely import contains_xy
from shapely.geometry import Polygon,box,LineString
from shapely.ops import unary_union
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;d=r/'draft-payload/web/platform/assets/lilygo-t-deck';m=json.loads((d/'model.json').read_text());reg=json.loads((r/'source-photo-registration.json').read_text());H=np.array(reg['back']['assemblyToPhotoHomography']);bounds=[-34.3,-51,33.3,49];lo=np.array(bounds[:2]);hi=np.array(bounds[2:]);w,h=np.ceil((hi-lo)*22).astype(int);U,V=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h);X=lo[0]+U*(hi[0]-lo[0]);Y=hi[1]-V*(hi[1]-lo[1]);q=np.stack([X,Y,np.ones_like(X)],-1)@H.T;px=q[:,:,0]/q[:,:,2];py=q[:,:,1]/q[:,:,2];source=r/'sources/reference-t-deck-1.jpg';im=np.array(Image.open(source).convert('RGB'));rgb=im[np.clip(np.rint(py).astype(int),0,len(im)-1),np.clip(np.rint(px).astype(int),0,im.shape[1]-1)];records=[]
def save(name,rgba):
 stream=io.BytesIO();Image.fromarray(np.fliplr(rgba)).save(stream,format='PNG');p=d/name;p.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><image width="{w}" height="{h}" href="data:image/png;base64,{base64.b64encode(stream.getvalue()).decode()}"/></svg>');m['artifacts'][name]=hashlib.sha256(p.read_bytes()).hexdigest();return name
def bind(part,file,z):
 p=next(q for q in m['parts']if q['name']==part);p['texture']={'file':file,'projection':'xy','side':'back','mode':'decal','boundsMm':bounds,'zPlanesMm':[z],'zToleranceMm':.00001,'minNormalZ':.99}
rois=[[867,319,887,376],[889,432,906,477],[528,532,562,620],[573,740,623,761],[635,741,705,764],[542,766,695,796],[555,800,695,825],[709,768,744,790],[750,745,774,794],[735,720,771,745],[891,582,913,665]];mask=np.zeros((h,w),bool)
for xa,ya,xb,yb in rois:mask|=(px>=xa)&(px<=xb)&(py>=ya)&(py<=yb)
# Entireactualrearcomponentprojection is excluded, including Copper and estimated heights.
exclude=[]
for p in m['parts']:
 if p['name'].startswith('back-')or p['name']=='source-visible-seven-back-copper':
  (x0,y0,_),(x1,y1,_)=p['boundsMm']
  if p['name'].startswith('back-photo-speaker-wire-'):
   # Visiblecurvedtube doesnotocclude its entire rectangularboundingbox.
   iv=np.linalg.inv(H);route=[[730,511],[730,495],[703,495],[682,503],[667,526],[657,555],[658,592],[668,632],[677,667],[690,704],[695,733],[694,752],[683,757]];q=np.c_[route,np.ones(len(route))]@iv.T;exclude.append(LineString(q[:,:2]/q[:,2,None]).buffer(.9))
  else:exclude.append(box(x0,y0,x1,y1).buffer(.15))
mask&=~contains_xy(unary_union(exclude),X,Y);lum=rgb.astype(float)@np.array([.2126,.7152,.0722]);alpha=np.clip((lum-80)/30,0,1);alpha[(rgb.max(2).astype(int)-rgb.min(2).astype(int))>75]=0;alpha[~mask]=0;ink=np.zeros((h,w,4),np.uint8);ink[:,:,:3]=[213,216,205];ink[:,:,3]=np.rint(alpha*255);f=save('observed-rear-pcb-printing-only.svg',ink);bind('pcb-source-profile-with-visible-holes',f,-.5);records.append({'file':f,'actualPhotoRoisPx':rois,'allBackPartsExcludedWithCurvedWireSilhouetteRatherThanFullAabb':True,'sourceRgbComponentsNotCopiedToPcb':True,'retainedInkPixels':int((ink[:,:,3]>0).sum())})
# RGB belongs only to the observed raisedcover/inductor/flex faces, never PCB.
faceDefs=[('back-esp32-metal-cover',[675,299,772,403],-3.5),('back-lora-photo-metal-cover',[793,727,870,806],-3.4),('back-photo-inductor',[588,576,614,601],-2.1)];faceMask=np.zeros((h,w),bool)
for part,roi,z in faceDefs:
 xa,ya,xb,yb=roi;faceMask|=(px>=xa)&(px<=xb)&(py>=ya)&(py<=yb)
flex=Polygon([[769,576],[798,576],[811,583],[811,600],[835,607],[837,657],[829,676],[817,694],[803,687],[784,662],[769,638]]);faceMask|=contains_xy(flex,px,py);rgba=np.dstack([rgb,(faceMask*255).astype(np.uint8)]);f=save('observed-raised-rear-component-faces.svg',rgba)
for part,roi,z in faceDefs:bind(part,f,z)
bind('back-photo-occupied-gold-flex',f,-1.1);records.append({'file':f,'actualRaisedFaces':faceDefs,'flexActualPhotoPolygonPx':list(map(list,flex.exterior.coords)),'onlyOwnFaceRgbNotBoardOrFoldDepthProof':True})
m['textures']=[q for q in m['textures']if q.get('file')not in ['observed-rear-pcb-printing-only.svg','observed-raised-rear-component-faces.svg']]
for q in records:q.update(sha256=m['artifacts'][q['file']],bytes=(d/q['file']).stat().st_size,sourceIds=['photo-9bfa157f998f'],sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),uvMirror='BackXY selector uses1-u; atlas is horizontallymirrored to preserve actual source orientation.');m['textures'].append({'file':q['file'],'sourceId':'photo-9bfa157f998f','sourceFile':source.name,'method':'Actualsource printing only onPCB, RGB only onown elevated observedcover/inductor/flex faces; affineframe fromnative/DXF; hiddenheights estimated.'})
(d/'model.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');(r/'source-back-surface-printing.json').write_text(json.dumps({'records':records,'geometrySha256':hashlib.sha256((d/'geometry.bin.gz').read_bytes()).hexdigest(),'physicalGeometryUnchanged':True,'denseSmallBomValuesLayersRoutingUnknown':True,'noWholeRearPhotoFacade':True},indent=2)+'\n');print('Deck rear actualprinting onPCB andownraisedfaces; no flattened componentphoto')
