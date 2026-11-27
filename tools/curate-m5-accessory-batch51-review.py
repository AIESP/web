#!/usr/bin/env python3
"""Curate per-SKU source/CPU contact sheets and exact new output receipts."""
import argparse,hashlib,json,pathlib,shutil
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--renders',type=pathlib.Path,required=True);a=p.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();rows=[]
for x in json.loads((R/'docs/platform/research/m5-accessory-batch51-rebuild-plan.json').read_bytes())['items']:
 id=x['id'];A=R/'web/platform/assets'/id;D=R/'docs/platform/evidence'/id;M=json.loads((A/'model.json').read_bytes());frames=sorted(a.renders.glob(id+'-*.png'))
 if not frames:continue
 pics=[('SOURCE '+r.removesuffix('-photo'),A/('reference-'+r+'.jpg'))for r in['front-photo','back-photo','side-photo','oblique-photo','included-resources-photo']]+[(f.stem.removeprefix(id+'-'),f)for f in frames];w,h=360,390;cols=4;sheet=Image.new('RGB',(cols*w,((len(pics)+cols-1)//cols)*h),'#eceff2');draw=ImageDraw.Draw(sheet)
 for i,(title,file)in enumerate(pics):
  im=Image.open(file).convert('RGB');im.thumbnail((w-12,h-40));ox=(i%cols)*w;oy=(i//cols)*h;sheet.paste(im,(ox+(w-im.width)//2,oy+30+(h-40-im.height)//2));draw.text((ox+8,oy+8),title,fill='#101820')
 sheet.save(D/'source-cpu-contact.jpg',quality=96,subsampling=0);payload={'schemaVersion':'1','id':id,'sku':x['sku'],'modelSha256':sha(A/'model.json'),'geometrySha256':M['artifacts']['geometry.bin'],'method':'Fresh actualThree geometry/UV/world matrix export → Blender Cycles CPU. Contact sheet includes exact newlyreviewed sources. CPUfont explicitly substituted; no WebGL or same-view manufacturing1:1 acceptance. No hidden meshes or material substitutions.','sources':[{'role':t,'file':f.name,'sha256':sha(f)}for t,f in pics[:5]],'frames':[{'file':f.name,'sha256':sha(f),'bytes':f.stat().st_size}for f in frames],'contact':{'file':'source-cpu-contact.jpg','sha256':sha(D/'source-cpu-contact.jpg')},'limitations':['Pin1/mating/contact and guest behavior unverified; allwireanchors remain disabled.','Board UNKNOWN must be visually reviewed in public inspection/reverse mode, no claim from presence alone.']};(D/'cpu-review.json').write_text(json.dumps(payload,indent=2)+'\n');rows.append(payload['contact']|{'id':id,'frames':len(frames),'modelSha256':payload['modelSha256']})
(R/'docs/platform/evidence/m5-accessory-batch51/cpu-contacts.json').write_text(json.dumps({'schemaVersion':'1','models':rows},indent=2)+'\n');print(json.dumps(rows,indent=2))
