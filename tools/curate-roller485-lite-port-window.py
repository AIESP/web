#!/usr/bin/env python3
"""Curated source/current CPU contact and separately labeled historical negative."""
import argparse,hashlib,json,textwrap
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
p=argparse.ArgumentParser(description=__doc__)
for n in['scenes','renders','before-scenes','before-renders','output']:p.add_argument('--'+n,type=Path,required=True)
a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);ID='m5stack-unit-roller485-lite-u182lite';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();scene=json.loads((a.scenes/(ID+'.json')).read_text());before=json.loads((a.before_scenes/(ID+'.json')).read_text());model=Path(scene['sourceModelFile']);assert sha(model)==scene['modelSha256'];meta=json.loads(model.read_text());sources={s['id']:s for s in meta['provenance']['sources']};font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14)
std=['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back','expanded-front','expanded-back'];extra=['grove-mouth-original','grove-mouth-gold','ht-mouth-original'];current=[(v,a.renders/(ID+'-'+v+'.png'))for v in std+extra];historic=[('BEFORE '+v,a.before_renders/(ID+'-'+v+'.png'))for v in['grove-mouth-original','ht-mouth-original']]
photos=[('Source5: lower Grove aperture',model.parent/sources['photo-5']['archiveName']),('Source0: PWR485 mouth',model.parent/sources['photo-0']['archiveName']),('Source11: rear papers/OLED',model.parent/sources['photo-11']['archiveName'])]
def sheet(name,files,title):
 assert all(f.exists()for _,f in files);rows=(len(files)+3)//4;im=Image.new('RGB',(1120,76+rows*315),'#182026');d=ImageDraw.Draw(im);d.text((12,8),title,fill='white',font=font);d.text((12,31),'ActualThree mesh/UV CPU review; unaligned sources. No GPU, physical fit or guest acceptance.',fill='#d0d7dc',font=font)
 for i,(label,f)in enumerate(files):
  x,y=i%4*280,65+i//4*315;d.multiline_text((x+8,y),'\n'.join(textwrap.wrap(label,34)[:2]),fill='white',font=font,spacing=1);q=ImageOps.contain(Image.open(f).convert('RGB'),(268,266));im.paste(q,(x+(280-q.width)//2,y+39+(266-q.height)//2))
 out=a.output/name;im.save(out,quality=90,method=6);return dict(file=name,sha256=sha(out))
contacts=[sheet(ID+'-review.webp',photos+current,'Current model '+scene['modelSha256'][:20]+' / 12 fresh CPU views'),sheet('port-source-before-after.webp',photos[:2]+[historic[0],current[-3],historic[1],current[-1],current[-2],current[-5]],'Current '+scene['modelSha256'][:12]+' / historical BEFORE '+before['modelSha256'][:12])]
for label,f in historic+current[-3:]:
 name=('before-'if label.startswith('BEFORE')else'after-')+f.name.split(ID+'-')[1];(a.output/name).write_bytes(f.read_bytes())
receipt=dict(schemaVersion='1',id=ID,modelSha256=scene['modelSha256'],beforeModelSha256=before['modelSha256'],sourcePhotos=[dict(sourceId=k,url=sources[k]['url'],sha256=sources[k]['sha256'])for k in['photo-5','photo-0','photo-11']],contacts=contacts,currentRenders=[dict(view=v,file=f.name,sha256=sha(f))for v,f in current],historicalBeforeRenders=[dict(view=v,file=f.name,sha256=sha(f),modelSha256=before['modelSha256'],claim='Historical negative, not current-hash acceptance')for v,f in historic],method='12 fresh CyclesCPU views of exact current actualThree scene plus2 separately labeled historical matched-camera negatives. Original source photos unaligned. No calibrated1:1, WebGL/GPU/browser/real cable/electrical or guest claim.')
(a.output/'contact-sheet-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
