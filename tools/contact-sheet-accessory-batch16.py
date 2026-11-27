#!/usr/bin/env python3
"""Batch016 actual CPU-render/photo sheets, including the single welded CardKB.
No fake exploded views are synthesized when no removable cover is present.
Run --scenes SCENE_DIR --renders RENDER_DIR --output SHEETS_DIR after existing
export-accessory-review.mjs and render-accessory-review.py CPU workflow.
"""
import argparse,json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--scenes',type=Path,required=True);p.add_argument('--renders',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14)
views=['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back','expanded-front','expanded-back']
for path in sorted(a.scenes.glob('m5stack-unit-*.json')):
 data=json.load(open(path));bare='cardkb'in data['id'];files=[(q['view']+' photo',Path(data['sourceModelFile']).parent/q['file'])for q in data['referencePhotos'][:3]]+[(v,a.renders/(data['id']+'-'+v+'.png'))for v in views if not(bare and v.startswith('expanded'))];assert all(f.is_file()for _,f in files);sheet=Image.new('RGB',(1120,980),'#182026');draw=ImageDraw.Draw(sheet);draw.text((12,8),data['id']+' - CPU QUALITATIVE REVIEW (not photo-fit/browser acceptance)',fill='white',font=font)
 for i,(title,f)in enumerate(files):
  x=i%4*280;y=40+i//4*310;image=ImageOps.contain(Image.open(f).convert('RGB'),(268,272));sheet.paste(image,(x+(280-image.width)//2,y+23+(272-image.height)//2));draw.text((x+8,y+2),title,fill='white',font=font)
 if bare:draw.multiline_text((572,720),'Single soldered board assembly.\nNo removable cover or fake\nexploded state.\n\nUNKNOWN is author annotation;\nphotographed PCB art is not\nengineering-layout validation.',fill='white',font=font,spacing=8)
 sheet.save(a.output/(data['id']+'.jpg'),quality=92);print(data['id'])
