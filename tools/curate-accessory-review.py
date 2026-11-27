#!/usr/bin/env python3
"""Curate source-photo/CPU contact sheets with matching current model hashes."""
import argparse,hashlib,json,textwrap
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--renders',type=Path,required=True);ap.add_argument('--extra-renders',type=Path);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();a.output.mkdir(parents=True,exist_ok=True)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14);receipt=[]
views=['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back','expanded-front','expanded-back']
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for path in sorted(a.scenes.glob('m5stack-*.json')):
 scene=json.loads(path.read_text());model=Path(scene['sourceModelFile']);assert sha(model)==scene['modelSha256'],'Scene is stale: '+scene['id'];meta=json.loads(model.read_text());sources={s['id']:s for s in meta['provenance']['sources']}
 files=[(p.get('view','reference')+' (official photo)',model.parent/p['file'])for p in scene['referencePhotos'][:3]];renderfiles=[(v,a.renders/(scene['id']+'-'+v+'.png'))for v in views if scene.get('expanded')or not v.startswith('expanded-')]
 if a.extra_renders:renderfiles += [(v,a.extra_renders/(scene['id']+'-'+v+'.png'))for v in ['opposite-original','opposite-gold','opposite-purple']if(a.extra_renders/(scene['id']+'-'+v+'.png')).exists()]
 files+=renderfiles;assert all(p.exists()for _,p in files),'Incomplete review images: '+scene['id']
 rows=(len(files)+3)//4;sheet=Image.new('RGB',(1120,76+rows*315),'#182026');draw=ImageDraw.Draw(sheet);draw.text((12,9),scene['id']+' / model '+scene['modelSha256'][:16],fill='white',font=font);draw.text((12,32),'OFFLINE CPU review; unaligned source photos; GPU, optical fit and guest operation unverified.',fill='#c4ccd1',font=font)
 for i,(label,p)in enumerate(files):
  x,y=i%4*280,65+i//4*315;caption='\n'.join(textwrap.wrap(label.replace('pin-application-with-host-not-included','Pin example (host not included)'),34)[:2]);draw.multiline_text((x+8,y),caption,fill='white',font=font,spacing=1);im=ImageOps.contain(Image.open(p).convert('RGB'),(268,266));sheet.paste(im,(x+(280-im.width)//2,y+39+(266-im.height)//2))
 target=a.output/(scene['id']+'-review.webp');sheet.save(target,quality=90,method=6)
 receipt.append(dict(id=scene['id'],modelSha256=scene['modelSha256'],contactSheet=target.name,contactSheetSha256=sha(target),referencePhotos=[dict(file=p['file'],sourceId=p['sourceId'],url=sources[p['sourceId']]['url'],sha256=p['sourceSha256'])for p in scene['referencePhotos'][:3]],renders=[dict(view=v,file=p.name,sha256=sha(p))for v,p in renderfiles]))
 print(scene['id'])
(a.output/'contact-sheet-receipt.json').write_text(json.dumps(dict(schemaVersion='1',method='Official photos alongside independent CyclesCPU renders of actual Three.js meshes/UVs/assembly; no aligned photo-fit or browser GPU claim.',models=receipt),indent=2)+'\n')
