#!/usr/bin/env python3
"""Observed planar ink and selected package top appearances, no flattened components.

Rear registration uses a second independent four-mount fit and26held-out pads.
923MHz/NEO6 labels are deliberately excluded: target RF/GNSSidentity is unchanged.
"""
import argparse,base64,hashlib,io,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import label
from shapely.geometry import Polygon
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;dest=r/'draft-payload/web/platform/assets/lilygo-t-beam-v1-2';model=json.loads((dest/'model.json').read_text());original=json.loads((r/'sources/original-model.json').read_text());reg=json.loads((r/'source-v12-photo-cad-registration.json').read_text());src=r/'sources/reference-v12-no-oled.jpg';rgb=np.array(Image.open(src).convert('RGB'));T=np.array([16.4465,-50.0634]);census=json.loads((r/'native-pcb-loop-census.json').read_text());lab,n=label(rgb.min(2)>225);components=[]
for k in range(1,n+1):
 yy,xx=np.where(lab==k)
 if 5<=len(xx)<=400:components.append({'x':float(xx.mean()),'y':float(yy.mean()),'areaPx':len(xx)})
mounts=[]
for x0,y0,x1,y1 in[(800,115,825,140),(580,115,605,140),(800,872,825,900),(580,872,605,900)]:
 q=[p for p in components if x0<p['x']<x1 and y0<p['y']<y1 and p['areaPx']>80];assert len(q)==1,q;mounts.append(q[0])
AA=[]
for(x,y),p in zip(reg['nativeFourMountCentresRawMm'],mounts):
 u,v=p['x'],p['y'];AA.extend([[-x,-y,-1,0,0,0,u*x,u*y,u],[0,0,0,-x,-y,-1,v*x,v*y,v]])
_,_,V=np.linalg.svd(AA);H=V[-1].reshape(3,3);H/=H[2,2];checks=[]
for lo,hi,negative in[(791,810,True),(598,603,False)]:
 pp=sorted([p for p in components if lo<p['x']<hi and 150<p['y']<415 and 20<=p['areaPx']<100],key=lambda q:q['y']);assert len(pp)==13,(len(pp),pp);cc=sorted([q for q in census if abs(q['sizeXYMm'][0]-1.8)<.001 and(q['centreRawXY'][0]<-20 if negative else q['centreRawXY'][0]>-10)],key=lambda q:-q['centreRawXY'][1]);assert len(cc)==13
 for p,q in zip(pp,cc):
  z=H@np.r_[q['centreRawXY'],1];pred=z[:2]/z[2];checks.append({'sourceLoop':q['loop'],'actualPhotoPx':[p['x'],p['y']],'predictedPx':pred.tolist(),'residualPx':float(np.linalg.norm(pred-[p['x'],p['y']]))})
assert max(q['residualPx']for q in checks)<3.0
back={'sourceId':'photo-angle','sourceSha256':hashlib.sha256(src.read_bytes()).hexdigest(),'side':'back','actualFourMountComponents':mounts,'rawCadToPhotoHomography':H.tolist(),'heldOut26Pads':checks,'heldOutMaxResidualPx':max(q['residualPx']for q in checks),'rearImageReversesXInProductFrame':True,'sourceGeometryNotScaledOrMoved':True};(r/'source-v12-rear-photo-registration.json').write_text(json.dumps(back,indent=2)+'\n')
bounds=[-16.4465,-50.0634,16.4465,50.0634];lo=np.array(bounds[:2]);hi=np.array(bounds[2:]);w,h=np.ceil((hi-lo)*24).astype(int);U,V=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h);records=[]
def write_svg(name,rgba):
 im=Image.fromarray(rgba);b=io.BytesIO();im.save(b,format='PNG');height,width=rgba.shape[:2];p=dest/name;p.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}"><image width="{width}" height="{height}" href="data:image/png;base64,{base64.b64encode(b.getvalue()).decode()}"/></svg>');model['artifacts'][name]=hashlib.sha256(p.read_bytes()).hexdigest();return p
for side,HH in [('front',np.array(reg['rawCadToPhotoHomography'])),('back',H)]:
 X=hi[0]-U*(hi[0]-lo[0])if side=='back'else lo[0]+U*(hi[0]-lo[0]);Y=hi[1]-V*(hi[1]-lo[1]);xx=X-T[0];yy=Y-T[1];z=np.stack([xx,yy,np.ones_like(xx)],-1)@HH.T;px=z[:,:,0]/z[:,:,2];py=z[:,:,1]/z[:,:,2];ix=np.clip(np.rint(px).astype(int),0,rgb.shape[1]-1);iy=np.clip(np.rint(py).astype(int),0,rgb.shape[0]-1);c=rgb[iy,ix];lum=c.astype(float)@np.array([.2126,.7152,.0722]);alpha=np.clip((lum-100)/110,0,1);alpha[(c.max(2).astype(int)-c.min(2).astype(int))>50]=0;masked=[]
 for p in model['parts']:
  if p['name'].startswith(('pcb-','gpio-')):continue
  b=np.array(p['boundsMm']);eligible=b[1,2]>.02 if side=='front'else b[0,2]<-1.51
  if not eligible:continue
  mask=(X>b[0,0]-.12)&(X<b[1,0]+.12)&(Y>b[0,1]-.12)&(Y<b[1,1]+.12);alpha[mask]=0;masked.append(p['name'])
 for q in census:
  if q['loop']==0:continue
  centre=np.array(q['centreRawXY'])+T;rad=max(q['sizeXYMm'])/2+.12;alpha[(X-centre[0])**2+(Y-centre[1])**2<rad**2]=0
 actual_rootfoil_rois=[]
 if side=='back':
  actual_rootfoil_rois=[[675,145,732,193],[673,804,733,861]]
  for xa,ya,xb,yb in actual_rootfoil_rois:alpha[(px>=xa)&(px<=xb)&(py>=ya)&(py<=yb)]=0
 rgba=np.zeros((h,w,4),np.uint8);rgba[:,:,:3]=[200,205,193];rgba[:,:,3]=np.rint(alpha*255);name='source-observed-'+side+'-pcb-ink.svg';p=write_svg(name,rgba);record={'file':name,'part':'pcb-v12-photo-qualified-outline','side':side,'projection':'xy','boundsMm':bounds,'zPlaneMm':0 if side=='front'else-1.5,'sha256':model['artifacts'][name],'bytes':p.stat().st_size,'sourceIds':['photo-angle'],'sourceSha256':hashlib.sha256(src.read_bytes()).hexdigest(),'rawCadToPhotoHomography':HH.tolist(),'maskedPhysicalParts':masked,'actualRootFoilComponentExclusionRoisPx':actual_rootfoil_rois,'all47SourceHoleProfilesMasked':True,'noOpaqueFullPCBPhotograph':True,'rgbVariantLabelsNotCopied':True,'retainedLightInkPixels':int((rgba[:,:,3]>0).sum())};records.append(record)
# Texture declaration is one per actual mesh. Back uses existing printedlabel
# contract, a source ink-only alpha-cutout plane on the actual back surface.
pcbpart=next(p for p in model['parts']if p['name']=='pcb-v12-photo-qualified-outline');front,backrec=records
pcbpart['texture']={'file':front['file'],'projection':'xy','side':'front','mode':'decal','boundsMm':bounds,'zPlanesMm':[0],'zToleranceMm':.00001,'minNormalZ':.99}
model['derivedParts']=[{'id':'pcb-observed-back-ink','kind':'label','texture':backrec['file'],'geometry':{'sizeMm':[32.893,100.1268],'centerMm':[0,0,-1.5],'rotation':[0,float(np.pi),0]},'sourceIds':['photo-angle'],'basis':'Only independently registered observed light ink, all47hole footprints and actual holder/patch masked; existingalphaTestlabelcontract at exactPCBbackplane, not a duplicatedphysicalboard or a wholeproductphotograph.'}];next(q for q in model['presentation']['inspectionGroups']if q['id']=='main-pcb')['parts'].append('pcb-observed-back-ink')
records[1]['appliedToModel']=True;records[1]['consumer']='Existing derivedParts label alphaTest surface on actual backplane; no duplicate physicalPCB volume.'
records[0]['appliedToModel']=True
# Actual antenna stamping/ESP package/crystal top appearances on their own raised bodies.
footprints=json.loads((r/'source-visible-footprint-measurements.json').read_text())['parts']
for q in footprints:
 if q['name']not in['wifi-antenna-observed-metal','esp32-photo-qfn','top-crystal-photo']:continue
 part=next(p for p in model['parts']if p['name']==q['name']);b=np.array(part['boundsMm']);ww,hh=np.ceil((b[1,:2]-b[0,:2])*40).astype(int);UU,VV=np.meshgrid((np.arange(ww)+.5)/ww,(np.arange(hh)+.5)/hh);X=b[0,0]+UU*(b[1,0]-b[0,0]);Y=b[1,1]-VV*(b[1,1]-b[0,1]);z=np.stack([X-T[0],Y-T[1],np.ones_like(X)],-1)@np.array(reg['rawCadToPhotoHomography']).T;px=np.clip(np.rint(z[:,:,0]/z[:,:,2]).astype(int),0,rgb.shape[1]-1);py=np.clip(np.rint(z[:,:,1]/z[:,:,2]).astype(int),0,rgb.shape[0]-1);rgba=np.dstack([rgb[py,px],np.full((hh,ww),255,np.uint8)]);name='observed-'+q['name']+'-top.svg';p=write_svg(name,rgba);part['texture']={'file':name,'projection':'xy','side':'front','mode':'decal','boundsMm':[*b[0,:2],*b[1,:2]],'zPlanesMm':[float(b[1,2])],'zToleranceMm':.00001,'minNormalZ':.99};records.append({'file':name,'part':q['name'],'sha256':model['artifacts'][name],'bytes':p.stat().st_size,'sourceIds':['photo-angle'],'sourceSha256':hashlib.sha256(src.read_bytes()).hexdigest(),'actualPartTopOnly':True,'appliedToModel':True,'currentProductionDieIdentityNotCertified':True})
(dest/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n');(r/'source-observed-surface-ink.json').write_text(json.dumps({'records':records,'binaryGeometryUnchanged':True,'radioAndGnssVariantLabelsNotTransferred':True,'backImageNotDuplicatedAsSolid':True},indent=2)+'\n');print('Beam sourcefaces:',len(records),'observedtextures; rear26heldoutmax',back['heldOutMaxResidualPx'],'px; backinklabel, no duplicatePCBsolid')
