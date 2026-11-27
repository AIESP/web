#!/usr/bin/env python3
"""Curate six CPU views and source-to-texture calibration for packet38."""
import argparse, hashlib, json, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps
R=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--scenes',type=Path,required=True);p.add_argument('--renders',type=Path,required=True);p.add_argument('--opposite',type=Path,required=True);p.add_argument('--focused',type=Path,required=True);a=p.parse_args()
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',13)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def tile(sheet,index,label,im,cols=3):
 x=(index%cols)*280;y=60+(index//cols)*290;d=ImageDraw.Draw(sheet);d.text((x+6,y+4),label,fill='white',font=font);im=ImageOps.contain(im.convert('RGB'),(268,258));sheet.paste(im,(x+(280-im.width)//2,y+26+(258-im.height)//2))
summaries=[]
for scenePath in sorted(a.scenes.glob('m5stack-*.json')):
 s=json.loads(scenePath.read_text());id=s['id'];base=R/'web/platform/assets'/id;meta=json.loads((base/'model.json').read_text());plan=json.loads((base/'model-plan.json').read_text());assert s['modelSha256']==sha(base/'model.json')
 e=R/'docs/platform/evidence'/id;e.mkdir(parents=True,exist_ok=True)
 views=['original-front','original-back','original-side','gold-oblique','purple-oblique','expanded-back'];files=[(v,a.renders/(id+'-'+v+'.png'))for v in views]
 if id in ['m5stack-unit-bldc-driver-u181','m5stack-unit-rollercan-lite-u188']:files.append(('opposite-original',a.opposite/(id+'-opposite-original.png')))
 if id=='m5stack-unit-lorawan-eu868-u184':files.extend((v,a.focused/(id+'-'+v+'.png'))for v in ['module-front','module-back','module-side','module-gold','module-purple','module-opposite'])
 assert all(p.is_file()for _,p in files)
 refs=[(x['view']+' official reference',base/x['file'])for x in meta['referencePhotos'][:3]]
 sheet=Image.new('RGB',(840,60+math.ceil((len(files)+len(refs))/3)*290),'#20282e');d=ImageDraw.Draw(sheet);d.text((8,8),id+' | '+s['modelSha256'][:16],fill='white',font=font);d.text((8,29),'Actual Three mesh/UV + CPU; unaligned photos; GPU/firmware/1:1 fit unverified.',fill='#c4ccd1',font=font)
 for i,(name,path)in enumerate(refs+files):tile(sheet,i,name,Image.open(path))
 sheet.save(e/'cpu-contact.webp',quality=91,method=6)
 # Every retained paper quad is shown with its original crop and output image.
 tex=meta['textures'];cal=Image.new('RGB',(560,60+len(tex)*290),'#20282e');ImageDraw.Draw(cal).text((8,12),'Source quad / actual rectified texture; not a photo-fit certificate.',fill='white',font=font)
 for i,t in enumerate(tex):
  src=base/t.get('sourceFile','reference-front-photo.jpg');im=Image.open(src).convert('RGB');q=t['quad'];x=[v[0]for v in q];y=[v[1]for v in q];d=ImageDraw.Draw(im);d.line([tuple(v)for v in q]+[tuple(q[0])],fill='#ff00d4',width=2);im=im.crop((max(0,min(x)-12),max(0,min(y)-12),min(im.width,max(x)+12),min(im.height,max(y)+12)));tile(cal,i*2,t['file']+' source quad',im,2)
  out=Image.open(base/t['file']).convert('RGBA');back=Image.new('RGBA',out.size,'#88918a');back.alpha_composite(out);tile(cal,i*2+1,'Actual texture / alpha on gray',back,2)
 cal.save(e/'texture-calibration.webp',quality=94,method=6)
 result={'schemaVersion':'1','id':id,'modelSha256':s['modelSha256'],'geometrySha256':meta['artifacts']['geometry.bin'],'method':'Actual createManufacturerModel mesh, native/derived geometry, UV, world matrices and canvas UNKNOWN exported locally; independent Blender Cycles CPU. Original/gold/purple/inspection states. Source photographs remain unaligned.','renderConfiguration':{'renderer':'Blender 4.3.2 / Cycles CPU','samples':6,'imageSizePixels':640,'cpuAffinity':'1-8','threads':2},'toolSha256':{name:sha(R/'tools'/name)for name in ['export-accessory-review.mjs','render-accessory-review.py','render-accessory-opposite-review.py','curate-m5-accessory-batch38.py','render-m5-lorawan-module-batch38.py']},'renders':[{'view':v,'file':p.name,'sha256':sha(p)}for v,p in files],'curatedEvidence':{n:sha(e/n)for n in ['cpu-contact.webp','texture-calibration.webp']},'reviewScope':'Paper/alpha/cavity placement, neutral unpowered appearance, legible UNKNOWN on supported board/cell reverse and inspection separation.','limits':['CPU transparency and font differ from browser/WebGL; no browser/GPU claim.','No aligned 1:1 optical fit, hidden assembly fit, circuit execution, electrical or hardware validation.','Source/rectification quads and uncertainty retained in model-plan/model textures; paper images are not populated PCB evidence.']};write(e/'cpu-review.json',result);summaries.append({'id':id,'modelSha256':s['modelSha256'],'renders':len(files),'contactSha256':sha(e/'cpu-contact.webp')})
e=R/'docs/platform/evidence/m5-accessory-batch38';write(e/'cpu-review-summary.json',{'schemaVersion':'1','models':summaries,'renderCount':sum(x['renders']for x in summaries),'scope':'Independent CPU review, not browser/GPU/guest/hardware acceptance.'})
print(json.dumps(summaries,indent=2))
