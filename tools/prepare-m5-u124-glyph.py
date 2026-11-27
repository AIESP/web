#!/usr/bin/env python3
"""Decode retained WebP alpha/color and independent source SCL ink pixels for Three."""
from pathlib import Path
import json,hashlib,gzip
import numpy as np
import cv2
from PIL import Image
R=Path(__file__).resolve().parents[1];A=R/'web/platform/assets/m5stack-unit-id-u124';E=R/'docs/platform/evidence/m5stack-unit-id-u124/glyph-fix';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
im=np.array(Image.open(A/'reference-back-photo.jpg').convert('RGB'));crop=im[280:312,260:323];mask=(crop.max(2)<110).astype('uint8');n,lab,stats,_=cv2.connectedComponentsWithStats(mask,8);components=sorted([(i,q.tolist())for i,q in enumerate(stats)if i and q[4]>15],key=lambda x:x[1][0]);assert len(components)==3;glyphs=[]
for letter,(index,(x,y,w,h,area))in zip('SCL',components):
 points=np.argwhere(lab==index);glyphs.append(dict(letter=letter,sourceBoundsXYWH=[x+260,y+280,w,h],pixels=[[int(q[1]+260),int(q[0]+280)]for q in points]))
(E/'source-glyphs.json').write_text(json.dumps(dict(schemaVersion='1',sourceSha256=sha(A/'reference-back-photo.jpg'),sourceROI=[260,280,323,312],method='IndependentoriginalJPEGROI,RGBmax<110,8connectedcomponents area>15; all3letters retained, sourcepixels not regeneratedglyphs.',glyphs=glyphs),indent=2)+'\n')
for name,path in [('baseline',E/'baseline-back-port-print.webp'),('final',A/'back-port-print.webp')]:
 tex=Image.open(path).convert('RGBA');data=np.asarray(tex).tobytes();(E/(name+'-texture-rgba.gz')).write_bytes(gzip.compress(data,mtime=0));(E/(name+'-texture-decoding.json')).write_text(json.dumps(dict(file=path.name,sourceSha256=sha(path),dimensionsPixels=list(tex.size),format='row-majorRGBA8',rgbaGzipFile=name+'-texture-rgba.gz',rgbaSha256=hashlib.sha256(data).hexdigest()),indent=2)+'\n')
print([(x['letter'],len(x['pixels']))for x in glyphs])
