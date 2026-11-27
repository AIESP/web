#!/usr/bin/env python3
"""Curate wholly NEW post-Mbus CPU views, never reuse the rejected67 old views.

Retain portable complete actualCPU inputs, original renderer receipts, current
model/artifact identities and new contact sheets. Browser, guest, physical fit
and1:1 metrology are not accepted by this independent Cycles review.
"""
import argparse,gzip,hashlib,importlib.util,json,math,shutil
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
EVIDENCE=ROOT/'docs/platform/evidence/accessory-recovery-lane2-r42'
spec=importlib.util.spec_from_file_location('cpu',Path(__file__).with_name('recovery-lane2-r42-cpu.py'));cpu=importlib.util.module_from_spec(spec);spec.loader.exec_module(cpu)
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def fixture(path,target):
 raw=path.read_bytes();target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(gzip.compress(raw,mtime=0));return dict(file=target.name,sha256=sha(target),bytes=target.stat().st_size,uncompressedSha256=hashlib.sha256(raw).hexdigest(),uncompressedBytes=len(raw))
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--scenes',type=Path,required=True);p.add_argument('--renders',type=Path,required=True);p.add_argument('--primary-scenes',type=Path,required=True);p.add_argument('--primary-renders',type=Path,required=True);p.add_argument('--output',type=Path,default=EVIDENCE/'cpu-final');a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);fixtures=EVIDENCE/'cpu-current-fixtures';fixtures.mkdir(exist_ok=True)
 prepare=json.loads((a.scenes/'prepare-receipt.json').read_bytes());render=json.loads((a.renders/'render-receipt.json').read_bytes());primary=json.loads((a.primary_renders/'render-receipt.json').read_bytes());assert len(prepare['models'])==len(render['models'])==5
 font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',15);titlefont=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',19);rows=[];images=[];rawfixtures=[]
 for capture in prepare['models']:
  ident=capture['id'];asset=ROOT/'web/platform/assets'/ident;meta=json.loads((asset/'model.json').read_bytes());current=json.loads((a.scenes/(ident+'.json')).read_bytes());receipt=next(t for t in render['models']if t['id']==ident);mh=sha(asset/'model.json');actual=cpu.portable_input(current);assert mh==current['modelSha256']==capture['modelSha256']==receipt['modelSha256'];assert actual==capture['portableActualCpuInputSha256'];assert sha(a.scenes/(ident+'.json'))==capture['preparedSceneSha256'];assert len(receipt['renders'])==13
  for name,digest in meta['artifacts'].items():assert sha(asset/name)==digest,(ident,name)
  rawfixtures.append(dict(id=ident,modelSha256=mh,completeActualCpuCanonicalInputSha256=actual,scene=fixture(a.scenes/(ident+'.json'),fixtures/(ident+'.json.gz'))));tiles=[];seen=set()
  for ref in meta['referencePhotos']:
   if ref['file']in seen:continue
   seen.add(ref['file']);tiles.append((asset/ref['file'],'SOURCE '+ref['view']))
   if len(seen)==3:break
  views=[]
  for name in receipt['renders']:
   assert Path(name).name==name and name.startswith(ident+'-');path=a.renders/name;views.append(dict(file=name,sha256=sha(path),bytes=path.stat().st_size,renderedModelSha256=mh));tiles.append((path,name.removeprefix(ident+'-').removesuffix('.png')))
  if ident.endswith('m148'):
   pr=next(t for t in primary['models']if t['id']==ident);scene=json.loads((a.primary_scenes/(ident+'.json')).read_bytes());assert pr['modelSha256']==scene['modelSha256']==mh and len(pr['renders'])==2
   for key in['geometry','variants','textures','expanded','cpuDecalSeparationMm','cpuDecalSurfaceCount']:assert current[key]==scene[key],('primary camera changed geometry/visibility',key)
   assert current['boundsMm']!=scene['boundsMm'];rawfixtures[-1]['primaryScene']=fixture(a.primary_scenes/(ident+'.json'),fixtures/(ident+'-primary.json.gz'));rawfixtures[-1]['primaryCompleteActualCpuCanonicalInputSha256']=cpu.portable_input(scene)
   for name in pr['renders']:
    path=a.primary_renders/name;dst=a.output/('primary-'+name);shutil.copyfile(path,dst);views.append(dict(file=dst.name,sha256=sha(path),bytes=path.stat().st_size,renderedModelSha256=mh,scope='All geometry/visibility unchanged; bounds alter only body camera/lighting. Antenna may be outside frame, not a complete product view.'));images.append(dict(file=dst.name,sha256=sha(dst),bytes=dst.stat().st_size));tiles.append((path,'PRIMARY CAMERA '+name.removeprefix(ident+'-').removesuffix('.png')))
  cols=4;tile=448;caption=36;can=Image.new('RGB',(cols*tile,math.ceil(len(tiles)/cols)*(tile+caption)+86),'#e2e2df');draw=ImageDraw.Draw(can);draw.text((12,8),ident,font=titlefont,fill='#111');draw.text((12,34),'CURRENT MODEL '+mh,font=font,fill='#111');draw.text((12,56),'NEW post-Mbus Three -> Cycles CPU; no WebGL/guest/1:1/physical-fit acceptance',font=font,fill='#333')
  for n,(path,label)in enumerate(tiles):
   image=Image.open(path).convert('RGB');image.thumbnail((tile-8,tile-8));x=n%cols*tile;y=n//cols*(tile+caption)+86;can.paste(image,(x+(tile-image.width)//2,y+(tile-image.height)//2));draw.text((x+5,y+tile+3),label[:44],font=font,fill='#111')
  contact=a.output/(ident+'-cpu-contact.jpg');can.save(contact,quality=93,subsampling=0);images.append(dict(file=contact.name,sha256=sha(contact),bytes=contact.stat().st_size));rows.append(dict(id=ident,currentModelSha256=mh,renderedModelSha256=mh,currentPortableActualCpuInputSha256=actual,renderedPortableActualCpuInputSha256=actual,renderInputReuse='NONE: all13fullviews and M1482primary newly rendered after physical Mbus/SMTfeet correction',comparedFields=['geometry','variants','textures','expanded','boundsMm','cpuDecalSeparationMm','cpuDecalSurfaceCount','real sourceTextureSha256; recursive sourceFile basename normalization'],acceptedViews=views,contactFile=contact.name,limits=meta['limitations']))
 assert sum(len(row['acceptedViews'])for row in rows)==67
 for name,src in [('prepare-receipt.json',a.scenes/'prepare-receipt.json'),('render-receipt.json',a.renders/'render-receipt.json'),('primary-render-receipt.json',a.primary_renders/'render-receipt.json')]:shutil.copyfile(src,fixtures/name)
 write(fixtures/'fixture-index.json',dict(status='CURRENT post-Mbus new67views actual-input identity, not historical replay',method=__doc__,models=rawfixtures,prepareReceiptSha256=sha(fixtures/'prepare-receipt.json'),renderReceiptSha256=sha(fixtures/'render-receipt.json'),primaryRenderReceiptSha256=sha(fixtures/'primary-render-receipt.json'),allViewsNew=True))
 write(a.output/'cpu-review-binding.json',dict(method=__doc__,models=rows,acceptedViewCount=67,curatedImages=images,supersededEvidence='mbus-coordinate-correction/negative-state.json and negative-cpu-review-binding.json: former whole67views rejected for Mbus position; no oldframe reused.',sourceRetention='Public exactSKU sourcebytes and masked derivatives only. Ordinary67PNG remain reproducible scratch with new receipt/hash; five curated contacts and two1536px M148 primaryPNG retained. Complete actualCPU scenes gzip+receipts committed for portability.',reviewLimits='Independent new CPU evidence only; no browser/GPU/guest/physicalmating/1:1 claim. Currentmodel == actualrenderedmodel; no metadata bridge or coldlost evidence reuse.'))
 print('All5 newly rendered:67views,5contacts,2primary,6portable scene fixtures, current/rendered model hashes identical')
if __name__=='__main__':main()
