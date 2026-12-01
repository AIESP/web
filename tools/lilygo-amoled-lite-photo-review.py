#!/usr/bin/env python3
"""Curated official front/back comparison; manual crop, no claimed pixel accuracy."""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;source=Image.open(r/'sources/store-image-0.jpg').convert('RGB');canvas=Image.new('RGB',(1160,720),'white');d=ImageDraw.Draw(canvas);rows=[]
for index,(side,crop,rotation)in enumerate([('front',[121,146,499,856],Image.Transpose.ROTATE_270),('back',[504,146,878,856],Image.Transpose.ROTATE_90)]):
 ref=source.crop(crop).transpose(rotation);render=Image.open(r/f'browser/assembled-{side}.png').convert('RGB');v=np.asarray(render);background=np.array([220,227,230]);mask=(abs(v.astype(int)-background).max(2)>30);mask[:80]=False;ys,xs=np.where(mask);bounds=[int(xs.min()),int(ys.min()),int(xs.max()+1),int(ys.max()+1)];render=render.crop(bounds)
 for col,image in enumerate([ref,render]):
  image.thumbnail((540,280));canvas.paste(image,(20+col*580+(540-image.width)//2,60+index*330+(280-image.height)//2))
 d.text((20,index*330+30),f'Official photo {side} (crop/90deg rotation)',fill='black');d.text((600,index*330+30),f'Actual loader {side} (LIVE is synthetic)',fill='black');rows.append({'side':side,'sourceCropPx':crop,'rotation':'clockwise90'if side=='front'else'counterclockwise90','renderCropPx':bounds,'comparison':'Side-by-side orientation and package-position review; independent fit-to-panel resizes, no physical scale or pixel accuracy metric.'})
canvas.save(r/'photo-render-comparison.jpg',quality=90);(r/'photo-comparison-method.json').write_text(json.dumps({'sourceId':'amoled-lite-store-image-0','sourceShapePx':list(source.size),'comparisons':rows,'findings':['Board black, native CPU/Flash/passives/antenna and three white connector housings match visible layout; no optional soldered headers added.','Native PMMA ring with actual hole and recess retained; photo silver appearance estimated, not calibrated metal finish.','Two source TP square corners conflict with four photo-rounded corners; derive R3±.5mm using native opposite R3 and unchanged envelope/thickness.','CAD revision/copper silk/package detail and material optical properties remain uncalibrated; no silkscreen/route features invented.']},ensure_ascii=False,indent=2)+'\n')
