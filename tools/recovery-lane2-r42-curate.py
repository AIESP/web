#!/usr/bin/env python3
"""Bind final CPU inputs and curate source/CPU comparison sheets.

Requires actual new renderer receipts and frames. A metadata-only reused scene
must match the previously captured complete portable input hash, including all
nested texture paths and actual texture bytes. No lost historical image reuse.
"""
import argparse,hashlib,importlib.util,json,math
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('cpu',Path(__file__).with_name('recovery-lane2-r42-cpu.py'));cpu=importlib.util.module_from_spec(spec);spec.loader.exec_module(cpu)
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def historical_m148_texture(data):
 # The superseded input named the mutable runtime texture. Resolve only this
 # already-rejected image to its retained original bytes, preserving basename
 # and verifying the original captured complete-input digest below.
 old=ROOT/'docs/platform/evidence/accessory-recovery-lane2-r42/m148-pale-face-correction/negative-radio-shield-own-print.webp'
 frozen=Path('/tmp/lane2-r42-superseded-m148-textures/radio-shield-own-print.webp')
 frozen.parent.mkdir(parents=True,exist_ok=True);frozen.write_bytes(old.read_bytes())
 def fix(x):
  if isinstance(x,dict):return{k:str(frozen)if k=='sourceFile'and isinstance(v,str)and Path(v).name==frozen.name else fix(v)for k,v in x.items()}
  if isinstance(x,list):return[fix(v)for v in x]
  return x
 return fix(data)
def main():
 if any(json.loads(p.read_bytes()).get('recipe',{}).get('mbus')for p in(ROOT/'web/platform/assets').glob('*/model-plan.json')if p.parent.name in['m5stack-module-dual-kmeter-m127','m5stack-module-lorawan-eu868-m148','m5stack-base-m5go-bottom2-v13-a014-c-v13','m5stack-module-bldc-driver-m036','m5stack-module-comx-nbiot-m031-b']):raise RuntimeError('Superseded pre-Mbus curator: old67 frames cannot be current geometry acceptance. Use recovery-lane2-r42-current-cpu.py with wholly new renders.')
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--bulk-scenes',type=Path,required=True);p.add_argument('--bulk-renders',type=Path,required=True);p.add_argument('--current-scenes',type=Path,required=True);p.add_argument('--corrected-scenes',type=Path,required=True);p.add_argument('--corrected-renders',type=Path,required=True);p.add_argument('--lorawan-scenes',type=Path,required=True);p.add_argument('--lorawan-renders',type=Path,required=True);p.add_argument('--primary-scenes',type=Path,required=True);p.add_argument('--primary-renders',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
 old=json.load(open(a.bulk_scenes/'prepare-receipt.json'));bulk=json.load(open(a.bulk_renders/'render-receipt.json'));fixed=json.load(open(a.corrected_renders/'render-receipt.json'));primary=json.load(open(a.primary_renders/'render-receipt.json'));rows=[];images=[];superseded=[]
 font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',15);titlefont=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',19)
 for entry in old['models']:
  ident=entry['id'];source=ROOT/'web/platform/assets'/ident;meta=json.load(open(source/'model.json'));current=json.load(open(a.current_scenes/(ident+'.json')));prior=json.load(open(a.bulk_scenes/(ident+'.json')))
  if ident.endswith('m148'):prior=historical_m148_texture(prior)
  priorhash=cpu.portable_input(prior);assert priorhash==entry['portableActualCpuInputSha256'],'Old captured CPU input no longer matches original imagebytes';currenthash=cpu.portable_input(current);assert current['modelSha256']==sha(source/'model.json')
  repaired=ident.endswith('m148')or ident.endswith('m031-b')or ident.endswith('m036')
  if ident.endswith('m148'):
   receipt=next(r for r in json.load(open(a.lorawan_renders/'render-receipt.json'))['models']if r['id']==ident);frames=a.lorawan_renders;render_scene=json.load(open(a.lorawan_scenes/(ident+'.json')));capture=next(r for r in json.load(open(a.lorawan_scenes/'prepare-receipt.json'))['models']if r['id']==ident)
  elif repaired:
   receipt=next(r for r in fixed['models']if r['id']==ident);frames=a.corrected_renders;render_scene=json.load(open(a.corrected_scenes/(ident+'.json')));capture=next(r for r in json.load(open(a.corrected_scenes/'prepare-receipt.json'))['models']if r['id']==ident)
  else:receipt=next(r for r in bulk['models']if r['id']==ident);frames=a.bulk_renders;render_scene=prior;capture=entry
  assert cpu.portable_input(render_scene)==capture['portableActualCpuInputSha256']==currenthash;assert receipt['modelSha256']==render_scene['modelSha256']==capture['modelSha256']
  if repaired:
   assert currenthash!=priorhash;superseded.append(dict(id=ident,modelSha256=entry['modelSha256'],accepted=False,reason='M148 preserves sourcepaleRFcarrier/darkmarks plus sidepaper; M031-B removes1mm package/PCB gap; M036/M031-B preserve own darkPCB reverse versuswhitefront.',frames=next(r for r in bulk['models']if r['id']==ident)['renders']))
  else:assert currenthash==priorhash and receipt['modelSha256']==entry['modelSha256']
  assert len(receipt['renders'])==13;tiles=[];sources=[]
  for reference in meta['referencePhotos']:
   name=reference['file']
   if name in sources:continue
   sources.append(name);tiles.append((source/name,'SOURCE '+reference['view']))
   if len(sources)==3:break
  if len(sources)<3 and(source/'dimensions.png').exists():tiles.append((source/'dimensions.png','SOURCE scoped dimension drawing'))
  views=[]
  for name in receipt['renders']:
   path=frames/name;assert path.exists();views.append(dict(file=name,sha256=sha(path),bytes=path.stat().st_size,renderedModelSha256=receipt['modelSha256']));tiles.append((path,name.removeprefix(ident+'-').removesuffix('.png')))
  if ident.endswith('m148'):
   pr=next(r for r in primary['models']if r['id']==ident);pd=json.load(open(a.primary_scenes/(ident+'.json')));assert pr['modelSha256']==pd['modelSha256']==render_scene['modelSha256'];assert len(pr['renders'])==2;assert len(pd['geometry'])==len(current['geometry']);assert all(pd[k]==current[k]for k in['geometry','variants','textures','expanded']);assert pd['boundsMm']!=current['boundsMm']
   for name in pr['renders']:
    path=a.primary_renders/name;views.append(dict(file='primary-'+name,sha256=sha(path),bytes=path.stat().st_size,renderedModelSha256=pr['modelSha256'],scope='Camera/lighting bounds only; all geometry/visibility unchanged. Antenna may lie outside camera; not complete-product view.'));tiles.append((path,'PRIMARY CAMERA '+name.removeprefix(ident+'-').removesuffix('.png')))
   for path in[a.primary_renders/name for name in pr['renders']]:
    target=a.output/('primary-'+path.name);target.write_bytes(path.read_bytes());images.append(dict(file=target.name,sha256=sha(target),bytes=target.stat().st_size))
  cols=4;tile=448;caption=36;height=math.ceil(len(tiles)/cols)*(tile+caption)+86;can=Image.new('RGB',(cols*tile,height),'#e2e2df');draw=ImageDraw.Draw(can);draw.text((12,8),ident,font=titlefont,fill='#111');draw.text((12,34),'CURRENT MODEL '+current['modelSha256'],font=font,fill='#111');draw.text((12,56),'Actual Three -> Cycles CPU; no WebGL/guest/1:1/physical-fit acceptance',font=font,fill='#333')
  for n,(path,label)in enumerate(tiles):
   im=Image.open(path).convert('RGB');im.thumbnail((tile-8,tile-8));x=n%cols*tile;y=n//cols*(tile+caption)+86;can.paste(im,(x+(tile-im.width)//2,y+(tile-im.height)//2));draw.text((x+5,y+tile+3),label[:44],font=font,fill='#111')
  contact=a.output/(ident+'-cpu-contact.jpg');can.save(contact,quality=93,subsampling=0);images.append(dict(file=contact.name,sha256=sha(contact),bytes=contact.stat().st_size));rows.append(dict(id=ident,currentModelSha256=current['modelSha256'],renderedModelSha256=receipt['modelSha256'],currentPortableActualCpuInputSha256=currenthash,renderedPortableActualCpuInputSha256=capture['portableActualCpuInputSha256'],originalBulkPortableActualCpuInputSha256=priorhash,renderInputReuse='current metadata with independently newcorrectedSKU CPU inputs'if repaired and receipt['modelSha256']==current['modelSha256']else'exact complete actualCPU identity; only shared-generator/sourceplan metadata changed',comparedFields=['geometry','variants','textures','expanded','boundsMm','cpuDecalSeparationMm','cpuDecalSurfaceCount','sourceTextureSha256 with recursive sourceFile basename normalization'],acceptedViews=views,contactFile=contact.name,limits=meta['limitations']))
 report=dict(method=__doc__,models=rows,acceptedViewCount=sum(len(r['acceptedViews'])for r in rows),curatedImages=images,supersededBulkViews=superseded,sourceRetention='Only public exactSKU sources/independent derivatives used; no rawM148 identifier image. Ordinary framePNGs are reproducible scratch, not publicly retained; curated contacts and1536px M148 primary views retained/hashbound.',reviewLimits='New CPU evidence, not browser/GPU/firmware/physical fit/1:1 acceptance. No coldlost source/render hash reused.');assert report['acceptedViewCount']==67;(a.output/'cpu-review-binding.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print('5 contacts,2primary PNG,67 actual accepted views with exact input bindings')
if __name__=='__main__':main()
