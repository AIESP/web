#!/usr/bin/env python3
"""Deterministic original U032 paper rectification. No generated lettering."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--sources',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);w,h=540,870;rows=[]
for name,source,quad in [('front-label','photo-front.webp',[[129,377],[230,315],[363,455],[261,516]]),('back-label','photo-back.webp',[[94,224],[239,108],[474,320],[319,447]])]:
 raw=(a.sources/source).read_bytes();im=Image.open(a.sources/source).convert('RGB');mat=[];target=[]
 for(x,y),(u,v)in zip([[0,0],[w-1,0],[w-1,h-1],[0,h-1]],quad):mat.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);target.extend([u,v])
 coefficients=np.linalg.solve(np.array(mat),np.array(target));rectified=im.transform((w,h),Image.Transform.PERSPECTIVE,coefficients,Image.Resampling.BICUBIC);file=name+'.webp';rectified.save(a.out/file,lossless=True);rows.append({'file':file,'source':source,'sourceSha256':hashlib.sha256(raw).hexdigest(),'sourceQuadPixels':quad,'outputPixels':[w,h],'outputToSourceHomography':coefficients.tolist()+[1.0],'sha256':hashlib.sha256((a.out/file).read_bytes()).hexdigest(),'notes':'Paper corners measured from original exact U032 photo. Physical18x29mm footprint estimate, no synthetic text. Lens/lighting retained.'})
(a.out/'texture-recipe.json').write_text(json.dumps(rows,indent=2)+'\n');print('rectified',len(rows),'exact original photo labels')
