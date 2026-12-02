#!/usr/bin/env python3
"""Orthographic depth-field evidence of original related lower face asymmetry, no geometry edit."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);m=json.loads((a.before/'model.json').read_bytes());raw=(a.before/'geometry.bin').read_bytes();part=next(x for x in m['parts']if x['name']=='shell-lower');arr=np.frombuffer(raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],'<f4').reshape(-1,3,6);out=Image.new('RGB',(1300,440),'white');draw=ImageDraw.Draw(out)
for col,sign in enumerate([-1,1]):
 im=Image.new('RGB',(650,400),'#eeeeee');d=ImageDraw.Draw(im);tris=[x for x in arr if sign*x[:,4].mean()>.05];tris.sort(key=lambda x:sign*x[:,1].mean())
 for tri in tris:
  v=tri[:,:3];shade=int(np.clip(80+160*(abs(v[:,1].mean())-11.75)/.2,0,255));xy=[(float(((-sign*x)+6.5)/13*650),float((11-z)/8*400))for x,y,z in v];d.polygon(xy,fill=(shade,shade,shade))
 out.paste(im,(col*650,40));draw.text((col*650+10,12),'Original '+('-Y'if sign<0 else'+Y')+' face: light=11.95 outer, dark=11.75 recess',fill='black')
out.save(a.out/'native-lower-original-face-depth.png');r={'sourceBeforeModelSha256':hashlib.sha256((a.before/'model.json').read_bytes()).hexdigest(),'sourcePart':part['name'],'method':'Depth-coded orthographic XZ projection of outward native triangles, painter depth order for each±Y face. No source paper/image overlay, lighting or CAD mutation.','plot':'native-lower-original-face-depth.png','plotSha256':hashlib.sha256((a.out/'native-lower-original-face-depth.png').read_bytes()).hexdigest(),'regionMm':{'x':[-6.5,6.5],'z':[3,11]},'depthCodingYmm':[11.75,11.95]};(a.out/'native-asymmetry-check.json').write_text(json.dumps(r,indent=2)+'\n')
