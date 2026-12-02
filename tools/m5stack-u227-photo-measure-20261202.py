#!/usr/bin/env python3
"""Measure own target photos, keep canonical registration independent from sibling models."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import label,find_objects
p=argparse.ArgumentParser();p.add_argument('--captures',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);rows={}
def load(id):
 p=a.captures/('u227-'+id+'.webp');im=Image.open(p).convert('RGB');return p,im,np.asarray(im)
def biggest(mask):
 l,n=label(mask);s=np.bincount(l.ravel());s[0]=0;k=s.argmax();ys,xs=np.where(l==k);return list(map(int,[xs.min(),ys.min(),xs.max()+1,ys.max()+1]))
def body(arr):
 mask=(arr.min(2)<245);mask[:300]=False;mask[:,:200]=False;mask[:,1400:]=False;return biggest(mask)
for id in['photo-3','photo-8','photo-5','photo-6']:
 p,im,arr=load(id);b=body(arr);x0,y0,x1,y1=b;S=24/(x1-x0);cx=(x0+x1)/2
 if id!='photo-3':
  mask=(arr.min(2)<245);counts=mask[:,int(x0+50):int(x1-50)].sum(1);ys=np.where(counts>(x1-x0-100)*.90)[0];ys=ys[(ys>300)&(ys<1400)];y0=int(ys.min());y1=int(ys.max()+1);b=[int(x0),y0,int(x1),y1]
 features={}
 if id in['photo-3','photo-8']:
  mask=np.zeros(arr.shape[:2],bool);xa,xb=int(cx-80),int(cx+80)
  if id=='photo-3':ya,yb=int(b[3]-220),int(b[3]+2)
  else:ya,yb=y0,min(y0+220,y1)
  mask[ya:yb,xa:xb]=arr[ya:yb,xa:xb].mean(2)<130;f=biggest(mask);features['frontRGBdark']={'pixelBox':list(map(int,f)),'sizeMm':[(f[2]-f[0])*S,(f[3]-f[1])*S]}
  if id=='photo-8':features['frontRGBdark']['zBoundsMmFromBodyBottom']=[(y1-f[3])*S,(y1-f[1])*S]
 if id=='photo-6':
  mask=np.zeros(arr.shape[:2],bool);xa,xb=int(cx-240),int(cx+240);ya,yb=y0,min(y0+210,y1);mask[ya:yb,xa:xb]=arr[ya:yb,xa:xb].mean(2)<150;f=biggest(mask);features['endObservedGray']={'pixelBox':list(map(int,f)),'sizeMm':[(f[2]-f[0])*S,(f[3]-f[1])*S],'centerZmm':(y1-(f[1]+f[3])/2)*S}
 d=ImageDraw.Draw(im);d.rectangle(b,outline='red',width=3)
 for f in features.values():d.rectangle(f['pixelBox'],outline='blue',width=3)
 im.thumbnail((1000,1000));im.save(a.out/(id+'-registration.png'));rows[id]={'sourceSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bodyPixelBox':b,'bodyWidthNominalMm':24,'mmPerPixel':S,'features':features}
(a.out/'u227-own-photo-measurements.json').write_text(json.dumps({'items':rows,'method':'Largest central non-white component minRGB<245; body side rows exclude knob using90% cross-section occupancy. Dark feature thresholds explicitly bounded to own source ROI. Numeric thresholds are a reproducible estimate, visual overlays must be reviewed.','uncertainty':'Authored photograph XY/Z registration approximately±.4mm; these are not manufacturer tolerances.'},indent=2)+'\n');print(json.dumps(rows,indent=2))
