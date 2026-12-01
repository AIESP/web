#!/usr/bin/env python3
"""Retain complete actual CPU input and receipts; no modelSHA-only acceptance.

All geometry/normals/UVs, full material and all inspection/recolour poses, real
texture bytes, bounds and disclosed3um CPU normaloffset are canonicalized.
Only nestedsourceFile directory prefixes are portable; basename andbytes remain.
"""
import argparse,gzip,hashlib,importlib.util,json,math,shutil
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1];ID='m5stack-base-ac-power-k116';FIELDS=['geometry','variants','textures','expanded','boundsMm','cpuDecalSeparationMm','cpuDecalSurfaceCount']
spec=importlib.util.spec_from_file_location('actualcpu',Path(__file__).with_name('recovery-lane2-r42-cpu.py'));cpu=importlib.util.module_from_spec(spec);spec.loader.exec_module(cpu)
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def remap(x,folder):
 if isinstance(x,dict):return{k:str(folder/Path(v).name)if k=='sourceFile'and isinstance(v,str)else remap(v,folder)for k,v in x.items()}
 if isinstance(x,list):return[remap(v,folder)for v in x]
 return x
def capture(scene_path,receipt_path,render_root,target):
 raw=scene_path.read_bytes();data=json.loads(raw);meta=ROOT/'web/platform/assets'/ID/'model.json';mh=sha(meta);assert data['modelSha256']==mh;receipt=json.load(open(receipt_path));row=next(x for x in receipt['models']if x['id']==ID);assert row['modelSha256']==mh
 portable=cpu.portable_input(data);fixed=remap(data,Path('web/platform/assets')/ID);fixed['sourceModelFile']='web/platform/assets/'+ID+'/model.json';rebound=remap(fixed,ROOT/'web/platform/assets'/ID);assert cpu.portable_input(rebound)==portable
 payload=(json.dumps(fixed,separators=(',',':'))+'\n').encode();target.write_bytes(gzip.compress(payload,mtime=0));views=[]
 for file in row['renders']:
  path=render_root/file;assert path.is_file();views.append(dict(file=file,sha256=sha(path),bytes=path.stat().st_size,renderedModelSha256=mh))
 return dict(modelSha256=mh,completeActualCpuInputSha256=portable,comparedFields=FIELDS+['recursive sourceFile basename+realtextureSHA256'],originalPreparedSceneSha256=hashlib.sha256(raw).hexdigest(),portableFixture=dict(file=target.name,sha256=sha(target),uncompressedSha256=hashlib.sha256(payload).hexdigest(),uncompressedBytes=len(payload),pathOnlyDerivation='Every recursive sourceFile prefix replaced by web/platform/assets/ownID; sourceModelFile likewise. Complete canonical actualCPU equality tested after currentlocal rebasing.'),views=views)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--scenes',type=Path,required=True);p.add_argument('--renders',type=Path,required=True);p.add_argument('--port-scenes',type=Path,required=True);p.add_argument('--port-renders',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);asset=ROOT/'web/platform/assets'/ID
 full=capture(a.scenes/(ID+'.json'),a.renders/'render-receipt.json',a.renders,a.output/'actual-full-scene.json.gz');port=capture(a.port_scenes/(ID+'.json'),a.port_renders/'render-receipt.json',a.port_renders,a.output/'actual-port-camera-scene.json.gz');assert len(full['views'])==13 and len(port['views'])==2
 f=json.load(open(a.scenes/(ID+'.json')));q=json.load(open(a.port_scenes/(ID+'.json')))
 for key in FIELDS:
  if key!='boundsMm':assert f[key]==q[key],('Portcamera alteredphysical payload',key)
 assert f['boundsMm']!=q['boundsMm'];images=[];tiles=[(asset/'reference-photo-5.webp','SOURCE top'),(asset/'reference-photo-0.webp','SOURCE oblique'),(asset/'reference-photo-3.webp','SOURCE inlet'),(asset/'reference-photo-1.webp','SOURCE ACpower'),(asset/'reference-photo-4.webp','SOURCE warning')]
 for mode,row,root in [('full',full,a.renders),('port',port,a.port_renders)]:
  for view in row['views']:
   tiles.append((root/view['file'],view['file'].removeprefix(ID+'-').removesuffix('.png')))
   if mode=='port':
    dst=a.output/view['file'];shutil.copyfile(root/view['file'],dst);images.append(dict(file=dst.name,sha256=sha(dst),bytes=dst.stat().st_size))
 tile=448;caption=32;top=90;font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',14);im=Image.new('RGB',(4*tile,math.ceil(len(tiles)/4)*(tile+caption)+top),'#e4e4df');d=ImageDraw.Draw(im);d.text((8,8),'K116 NEW actualThree -> independentCyclesCPU /13full+2portcamera',font=font,fill='black');d.text((8,32),'CURRENT modelSHA '+full['modelSha256'],font=font,fill='black');d.text((8,55),'Partial exterior estimates; no browser/guest/physicalfit/1:1 acceptance.',font=font,fill='black')
 for n,(path,label)in enumerate(tiles):
  t=Image.open(path).convert('RGB');t.thumbnail((tile-8,tile-8));x=n%4*tile;y=n//4*(tile+caption)+top;im.paste(t,(x+(tile-t.width)//2,y+(tile-t.height)//2));d.text((x+5,y+tile+3),label,font=font,fill='black')
 contact=a.output/'cpu-contact-final.jpg';im.save(contact,quality=93,subsampling=0);images.append(dict(file=contact.name,sha256=sha(contact),bytes=contact.stat().st_size))
 for name,path in [('full-render-receipt.json',a.renders/'render-receipt.json'),('port-render-receipt.json',a.port_renders/'render-receipt.json'),('actual-prepare-receipt.json',a.scenes/'prepare-receipt.json')]:shutil.copyfile(path,a.output/name)
 write(a.output/'cpu-final-binding.json',dict(schemaVersion='1',id=ID,status='newCPUevidence; coordinatorvisualreview still separate',full=full,portCamera=port,acceptedViewCount=15,images=images,rendererCode=[dict(file=str(p.relative_to(ROOT)),sha256=sha(p))for p in[ROOT/'tools/render-accessory-review.py',ROOT/'tools/resume-k116-render.py',ROOT/'tools/resume-k116-port-render.py',ROOT/'tools/recovery-lane2-r42-cpu.py',Path(__file__)]],renderReuse='None; all15frames newlyrendered for currentnative+own-source-derived model; no priorcoldlost frames used.',limitations='No browser/WebGL/guest/network/PoE/physicalmating/1:1 acceptance; completeinputs retained with strictrecursive pathonlyportable normalization.'));print('K11615newCPUviews +completeportablefixtures retained')
if __name__=='__main__':main()
