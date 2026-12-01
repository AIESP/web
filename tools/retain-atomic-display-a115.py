#!/usr/bin/env python3
"""Retain actual complete A115 render input, prepared pixels, checks and outputs."""
import argparse,json,pathlib,gzip,io,tarfile,hashlib,shutil,platform,subprocess
import numpy as np,cv2,trimesh,shapely,cadquery
from PIL import Image,ImageDraw,__version__ as pillowVersion
from accessory_expansion_asset import sha,write
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);args=p.parse_args();r=args.work;R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-display-base-a115';A=R/'web/platform/assets'/ID;E=R/'docs/platform/evidence/faces-recovery-20261130/a115/final';E.mkdir(parents=True,exist_ok=True);current=sha(A/'model.json')
scene=r/'a115-scene-v6';cpu=r/'a115-cpu-v6';raw=json.loads((scene/(ID+'.json')).read_text());receipt=json.loads((cpu/'render-receipt.json').read_text());assert raw['modelSha256']==receipt['models'][0]['modelSha256']==current;assert len(receipt['models'][0]['renders'])==16
for source,name in [(r/'a115-actual-three-v6.json','actual-three.json'),(r/'a115-offline-solids-final.json','offline-and-solids.json')]:
 assert json.loads(source.read_text())['modelSha256']==current;shutil.copyfile(source,E/name)
def normalize(x):
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in ['sourceFile','sourceModelFile']else normalize(v))for k,v in x.items()}
 if isinstance(x,list):return[normalize(v)for v in x]
 return x
packed=normalize(raw);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert {k:normalize(raw[k])for k in keys}=={k:packed[k]for k in keys}
entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for texture in raw['textures']:
 name='textures/'+texture['id']+'.png';entries[name]=(scene/name).read_bytes()
entries['README.txt']=b'Actual createManufacturerModel output, complete189mesh geometry/UV/material/world matrices/variants including actual public focus camera. Only local sourceFile/sourceModelFile paths normalized to basenames. Every used prepared PNG retained exact. No browserGPU, guest, hardware mating or independent1:1 acceptance.\nReplay: blender --background --threads 2 --python tools/render-atomic-display-a115.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views viewer-unknown-expanded\n'
b=io.BytesIO()
with tarfile.open(fileobj=b,mode='w')as tar:
 seen={}
 for name,data in sorted(entries.items()):
  info=tarfile.TarInfo(name);info.mode=0o644;info.mtime=0;h=hashlib.sha256(data).hexdigest()
  if name.endswith('.png')and h in seen:info.type=tarfile.LNKTYPE;info.linkname=seen[h];tar.addfile(info)
  else:info.size=len(data);tar.addfile(info,io.BytesIO(data));seen[h]=name
archive=E/'portable-render-input.tar.gz';archive.write_bytes(gzip.compress(b.getvalue(),compresslevel=6,mtime=0))
with tarfile.open(archive,'r:gz')as tar:
 for name,data in entries.items():assert tar.extractfile(name).read()==data
write(E/'portable-binding.json',dict(modelSha256=current,archive=archive.name,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),completeLiteralRenderKeys=keys,literalRenderValueSha256=hashlib.sha256(json.dumps({k:packed[k]for k in keys},separators=(',',':')).encode()).hexdigest(),allRenderValuesUnchanged=True,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],preparedPngCount=len(raw['textures']),entries=[dict(file=n,bytes=len(d),sha256=hashlib.sha256(d).hexdigest())for n,d in entries.items()]))
(E/'cpu').mkdir(exist_ok=True);frames=[]
for name in receipt['models'][0]['renders']:
 src=cpu/name;shutil.copyfile(src,E/'cpu'/name);frames.append(dict(file='cpu/'+name,sha256=sha(src),bytes=src.stat().st_size,dimensions=list(Image.open(src).size)))
shutil.copyfile(cpu/'render-receipt.json',E/'render-receipt.json')
for name in['cpu-run-provenance.json']+['actual-run-'+str(i)+'.json'for i in range(1,5)]:shutil.copyfile(cpu/name,E/name)
write(E/'cpu-binding.json',dict(modelSha256=current,currentFreshFrames=16,frames=frames,producerSha256=sha(R/'tools/rebuild-atomic-display-a115.py'),helperSha256=sha(R/'tools/accessory_expansion_asset.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),baseRendererSha256=sha(R/'tools/render-accessory-review.py'),productRendererSha256=sha(R/'tools/render-atomic-display-a115.py'),actualBlenderVersion=subprocess.check_output(['blender','--version'],text=True).splitlines()[0],python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,shapely=shapely.__version__,cadquery=cadquery.__version__,renderMethod='FouractualcompleteCyclesCPU runs,2threads,size640,samples12; aggregateverifiedagainst4originalrunreceipts/everyPNG. Full189mesh scene retained; actualpublicfocus matrix/projection honored',aggregatorSha256=sha(R/'tools/render-atomic-display-a115-batches.py'),font='DejaVuSansMono-Bold substitutes browser monospace for UNKNOWN',browserGPU=False,guestExecution=False,physicalFit=False,independentSameViewPhotoFit=False,commands=['node tools/verify-atomic-display-a115.mjs RECEIPT','node tools/export-accessory-review.mjs --repo CHECKOUT --output SCENE --ids '+ID,'PYTHONPATH=FROZEN_DEPS python tools/render-accessory-review.py --prepare SCENE','blender --background --threads 2 --python tools/render-atomic-display-a115.py -- --input SCENE --output NEW --size 640 --samples 12']))
items=[('own front',A/'reference-photo-1.webp'),('own rear DIN',A/'reference-photo-3.webp'),('own poster',A/'reference-photo-0.webp'),('own HDMI mouth',A/'reference-photo-4.webp'),('own side',A/'reference-photo-5.webp')]+[(pathlib.Path(f['file']).stem.replace(ID+'-',''),E/f['file'])for f in frames];out=Image.new('RGB',(1280,350*((len(items)+3)//4)),'#e8e8e5');draw=ImageDraw.Draw(out)
for i,(name,path)in enumerate(items):
 im=Image.open(path).convert('RGB');im.thumbnail((310,310));x=(i%4)*320;y=(i//4)*350;out.paste(im,(x+(320-im.width)//2,y+30+(310-im.height)//2));draw.text((x+4,y+4),name[:42],fill='#222')
out.save(E/'source-cpu-contact.jpg',quality=94);print(json.dumps(dict(modelSha256=current,portableBytes=archive.stat().st_size,currentFrames=len(frames))))
