#!/usr/bin/env python3
"""Build compact official-photo/offline-render review sheets; no photo alignment.

python3 accessory-review-contact-sheet.py --input SCENE_DIR --renders RENDERS_DIR --output OUTPUT_DIR
"""
import argparse, json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--input', type=Path, required=True)
parser.add_argument('--renders', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 14)
views = ['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back','expanded-front','expanded-back']
for path in sorted(args.input.glob('m5stack-*.json')):
    data = json.loads(path.read_text())
    files = [(photo.get('view','reference')+' photo',Path(data['sourceModelFile']).parent/photo['file']) for photo in data['referencePhotos'][:3]]
    files += [(view,args.renders/(data['id']+'-'+view+'.png')) for view in views]
    if not all(path.exists() for _,path in files):
        continue
    rows = (len(files)+3)//4
    sheet = Image.new('RGB',(1120,50+rows*310),'#182026')
    draw = ImageDraw.Draw(sheet)
    draw.text((12,8),data['id']+' - OFFLINE REVIEW (not photo-fit/browser acceptance)',fill='white',font=font)
    for index,(label,image_path) in enumerate(files):
        x,y = index%4*280,40+index//4*310
        image = ImageOps.contain(Image.open(image_path).convert('RGB'),(268,272))
        sheet.paste(image,(x+(280-image.width)//2,y+23+(272-image.height)//2))
        draw.text((x+8,y+2),label,fill='white',font=font)
    sheet.save(args.output/(data['id']+'.jpg'),quality=92)
    print(data['id'])
