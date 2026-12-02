#!/usr/bin/env python3
import json,hashlib
from pathlib import Path
from PIL import Image,ImageChops,ImageDraw
ROOT=Path(__file__).resolve().parents[2];P=ROOT/'output/playwright/native-label-depth-bias';O=ROOT/'target/native-label-depth-bias'
def diff(a,b):
 d=ImageChops.difference(Image.open(a).convert('RGB'),Image.open(b).convert('RGB'));hist=d.convert('RGB').getdata();return {'pixels':sum(any(c)for c in hist),'bbox':d.getbbox(),'maxChannel':max(max(c)for c in hist)}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
rows=json.loads((P/'causal.json').read_text());oracle=Image.open(P/'u234-target_oracle.png').convert('RGB');mask=Image.new('1',oracle.size);ImageDraw.Draw(mask).polygon([(x,y)for x,y,z in rows[0]['corners']],fill=1);ap=list(oracle.getdata());ink=[i for i,(c,m)in enumerate(zip(ap,mask.getdata()))if m and max(c)<80];roi=[i for i,m in enumerate(mask.getdata())if m];causal=[]
for r in rows:
 p=P/('u234-'+r['name']+'.png');bp=list(Image.open(p).convert('RGB').getdata());causal.append({'name':r['name'],'sha256':sha(p),'inkReference':len(ink),'missingInk':sum(min(bp[i])>120 for i in ink),'roiDifferenceAbove20':sum(max(abs(x-y)for x,y in zip(ap[i],bp[i]))>20 for i in roi),'geometrySignature':r['signature']})
matrix=[]
for pose in ['front','rear','oblique','grazing']:
 for j in [0,-.0005,.0005]:
  base=P/f'u234-matrix-{pose}-{j}-baseline.png'
  for mode in ['target_-8','shell_-16','all_-16']:
   cand=P/f'u234-matrix-{pose}-{j}-{mode}.png';matrix.append({'pose':pose,'jitterMm':j,'mode':mode,'difference':diff(base,cand)})
bounded=[]
for a in P.glob('*-front-baseline.png'):
 id=a.name.removesuffix('-front-baseline.png')
 if id.startswith('u234-matrix'):continue
 for pose in ['front','rear','oblique','grazing']:
  b=P/f'{id}-{pose}-baseline.png';c=P/f'{id}-{pose}-shell_-16.png';bounded.append({'id':id,'pose':pose,'difference':diff(b,c)})
r={'causal':causal,'restorePngByteEqual':(P/'u234-baseline.png').read_bytes()==(P/'u234-restore.png').read_bytes(),'geometrySignaturesIdentical':len(set(x['signature']for x in rows))==1,'rays':rows[0]['rays'],'u234BoundedVariants':matrix,'directRegression':bounded}
(O/'pixel-analysis.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'causal':causal,'directPairs':len(bounded),'directIdentical':sum(x['difference']['pixels']==0 for x in bounded),'u234Changed':matrix},indent=2))
