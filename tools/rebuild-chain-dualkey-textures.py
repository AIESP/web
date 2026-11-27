#!/usr/bin/env python3
"""Offline C147 print crops; keep manufacturer pixels and record every mask."""
import hashlib,json,sys
from pathlib import Path
from PIL import Image,ImageDraw

ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'web/platform/assets/m5stack-c147'
out=Path(sys.argv[1]) if len(sys.argv)>1 else ASSETS
out.mkdir(parents=True,exist_ok=True)
sources={s['id']:s for s in json.loads((ROOT/'docs/platform/evidence/chain-dualkey/sources.json').read_text())}
recipes=[
 {'file':'key-print.png','sourceFile':'source-top.webp','sourceId':'top-photo','cropPx':[306,562,416,635],
  'inkMask':'R > 180, B < 125; alpha = clamp((80-G)/20, 0, 1). Preserve the original ink RGB.',
  'notes':'Only the central red M5 print; no photographed holes, switches or reflected cap edges.'},
 {'file':'switch-label.png','sourceFile':'source-switch.webp','sourceId':'front-photo','cropPx':[489,706,714,826]},
 {'file':'rear-label.png','sourceFile':'source-rear.webp','sourceId':'rear-photo','cropPx':[308,414,884,793],
  'maskPolygonPx':[[1,1],[419,1],[420,55],[432,87],[453,102],[575,108],[575,275],[452,279],[431,294],[420,321],[419,378],[1,378]],
  'notes':'Paper only: exclude the two large holes, sockets and surrounding molded plastic.'},
]
for recipe in recipes:
 source=ASSETS/recipe['sourceFile'];raw=source.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=sources[recipe['sourceId']]['sha256']:raise ValueError('Source hash changed: '+source.name)
 image=Image.open(source).convert('RGBA').crop(recipe['cropPx'])
 if 'inkMask' in recipe:
  pixels=image.load();values=[]
  for y in range(image.height):
   for x in range(image.width):
    r,g,b,a=pixels[x,y];values.append((r,g,b,round(255*max(0,min(1,(80-g)/20))) if r>180 and b<125 else 0))
  image.putdata(values)
 if 'maskPolygonPx' in recipe:
  alpha=Image.new('L',image.size,0);ImageDraw.Draw(alpha).polygon([tuple(p) for p in recipe['maskPolygonPx']],fill=255);image.putalpha(alpha)
 image.save(out/recipe['file'],compress_level=9)
 recipe['sourceSha256']=hashlib.sha256(raw).hexdigest()
 recipe['sha256']=hashlib.sha256((out/recipe['file']).read_bytes()).hexdigest()
 recipe['sizePx']=list(image.size)
(out/'texture-recipe.json').write_text(json.dumps({'builder':'tools/rebuild-chain-dualkey-textures.py','recipes':recipes},indent=2)+'\n')
