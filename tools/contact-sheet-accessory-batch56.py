#!/usr/bin/env python3
"""Tail056 actual CPU-render/photo sheets: eleven complete views plus references.
Includes opposite oblique/end views for fitted RF, terminal and socket mouths.
Run --scenes SCENE_DIR --renders RENDER_DIR --output SHEETS_DIR after the actual
Three exporter and render-accessory-batch46-review.py CPU workflow.
"""
import argparse,json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--scenes',type=Path,required=True);p.add_argument('--renders',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14)
views=['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back','expanded-front','expanded-back','original-opposite-oblique','original-opposite-port','original-db9-ht-port','original-dc-port']
for path in sorted(a.scenes.glob('m5stack-*.json')):
 data=json.load(open(path));used=[v for v in views if data.get('expanded')or not v.startswith('expanded-')]+([]if data.get('expanded')else['original-back-oblique','purple-back-oblique']);files=[(q['view']+' photo',Path(data['sourceModelFile']).parent/q['file'])for q in data['referencePhotos'][:3]]+[(v,a.renders/(data['id']+'-'+v+'.png'))for v in used];assert all(f.is_file()for _,f in files);sheet=Image.new('RGB',(1120,50+((len(files)+3)//4)*310),'#182026');draw=ImageDraw.Draw(sheet);draw.text((12,8),data['id']+' - CPU QUALITATIVE REVIEW (not photo-fit/browser acceptance)',fill='white',font=font)
 for i,(title,f)in enumerate(files):
  x=i%4*280;y=40+i//4*310;image=ImageOps.contain(Image.open(f).convert('RGB'),(268,272));sheet.paste(image,(x+(280-image.width)//2,y+23+(272-image.height)//2));draw.text((x+8,y+2),title,fill='white',font=font)
 sheet.save(a.output/(data['id']+'.jpg'),quality=92);print(data['id'])
