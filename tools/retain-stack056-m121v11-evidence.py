#!/usr/bin/env python3
"""Retain actual M121-V11 render input, prepared pixels, checks and CPU outputs."""
import argparse,gzip,hashlib,io,json,pathlib,shutil,tarfile,platform
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,ImageDraw,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args()
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-4relay-v11-m121';asset=R/'web/platform/assets'/ID;out=R/'docs/platform/evidence'/ID/'final';out.mkdir(parents=True,exist_ok=True)
scene=a.work/'m121v11-scene-stage6';base=a.work/'m121v11-cpu-final6';detail=None;offline=a.work/'m121v11-offline-final6-empty';meta=json.loads((asset/'model.json').read_text());current=sha(asset/'model.json')
assert json.loads((scene/(ID+'.json')).read_text())['modelSha256']==current
assert sha(R/'tools/rebuild-stack056-m121v11.py')==meta['provenance']['reproducer']['sha256']
files=[]
for source in sorted(asset.iterdir()):
 if not source.is_file():continue
 other=offline/source.name;assert other.read_bytes()==source.read_bytes(),source.name
 files.append(dict(file=source.name,bytes=source.stat().st_size,sha256=sha(source)))
write(out/'offline-rebuild.json',dict(id=ID,modelSha256=current,fileCount=len(files),files=files,method='Fresh empty directory using retained own inputs, frozen product producer and unmodified shared helper; all bytes identical, no network.'))
for src,name in [(a.work/'m121v11-actual-three-stage6.json','actual-three.json'),(a.work/'m121v11-generated-solids6.json','generated-solids.json'),(a.work/'m121v11-visibility-final6.json','whole-kit-visibility.json')]:
 assert json.loads(src.read_text())['modelSha256']==current;shutil.copyfile(src,out/name)
raw=json.loads((scene/(ID+'.json')).read_text())
def portable(x):
 if isinstance(x,list):return[portable(v)for v in x]
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in['sourceFile','sourceModelFile']else portable(v))for k,v in x.items()}
 return x
packed=portable(raw);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCameras','viewerFocusProvenance'];assert {k:portable(raw[k])for k in keys}=={k:packed[k]for k in keys}
payload=json.dumps({k:packed[k]for k in keys},separators=(',',':')).encode()
entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for texture in raw['textures']:
 name='textures/'+texture['id']+'.png';entries[name]=(scene/name).read_bytes()
entries['README.txt']=("Actual createManufacturerModel export; all geometry/UV/material/variant/world matrices literal unchanged. Only local source paths normalized. Prepared PNG files are retained exact and used by the Blender renderer without --prepare.\nReplay: blender --background --threads 2 --python tools/render-accessory-review.py -- --input EXTRACTED --output NEW --size 640 --samples 12\nDetails: tools/render-stack056-m121v11-detail.py --size 640 --samples 12 --views main-oblique-detail,main-back-detail,upper-header-detail,rear-header-detail,five-terminal-mouths-detail,name-paper-detail,end-vents-detail,other-end-detail,relay-bodies-expanded-detail,jumper-blocks-expanded-detail,included-loose-mates-detail,included-jumpcaps-expanded-detail,viewer-focus-unknown\nCPU shading/text font are disclosed approximations; no browserGPU/physical-fit/guest acceptance.\n").encode()
buffer=io.BytesIO()
with tarfile.open(fileobj=buffer,mode='w')as tar:
 seen={}
 for name,data in sorted(entries.items()):
  info=tarfile.TarInfo(name);info.mode=0o644;info.mtime=0;key=hashlib.sha256(data).hexdigest()
  if name.endswith('.png')and key in seen:info.type=tarfile.LNKTYPE;info.linkname=seen[key];tar.addfile(info)
  else:info.size=len(data);tar.addfile(info,io.BytesIO(data));seen[key]=name
archive=out/'portable-render-inputs.tar.gz';archive.write_bytes(gzip.compress(buffer.getvalue(),compresslevel=6,mtime=0))
with tarfile.open(archive,'r:gz')as tar:
 for name,data in entries.items():assert tar.extractfile(name).read()==data
write(out/'portable-render-binding.json',dict(modelSha256=current,archiveFile=archive.name,archiveSha256=sha(archive),archiveBytes=archive.stat().st_size,completeRenderKeys=keys,literalRenderPayloadSha256=hashlib.sha256(payload).hexdigest(),allRenderValuesLiteralEqual=True,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],preparedPngCount=len(raw['textures']),archiveEntryHashes={n:hashlib.sha256(d).hexdigest()for n,d in entries.items()},scope='All actual meshes/UVs/matrices/variants/material maps/bounds and every used preparedPNG retained. No replacement scene or manufactured new render timestamps.'))
cpu=out/'cpu';cpu.mkdir(exist_ok=True);records=[]
for folder in[base]:
 receipt=json.loads((folder/'render-receipt.json').read_text());assert receipt['models'][0]['modelSha256']==current
 for name in receipt['models'][0]['renders']:
  src=folder/name;shutil.copyfile(src,cpu/name);records.append(dict(file='cpu/'+name,sha256=sha(src),bytes=src.stat().st_size,dimensions=list(Image.open(src).size)))
assert len(records)==22
commands=['PYTHONPATH=FROZEN_DEPS python tools/rebuild-stack056-m121v11.py --output EMPTY','node tools/verify-stack056-m121v11.mjs RECEIPT','node tools/export-accessory-review.mjs --repo CHECKOUT --output SCENE --ids '+ID,'PYTHONPATH=FROZEN_DEPS python tools/render-accessory-review.py --prepare SCENE','blender --background --threads 2 --python tools/render-stack056-m121v11-detail.py -- --input SCENE --output CPU --size 640 --samples 12','blender --background --threads 2 --python tools/render-stack056-m121v11-detail.py -- --input SCENE --output DETAIL --size 640 --samples 12 --views main-oblique-detail,main-back-detail,upper-header-detail,rear-header-detail,five-terminal-mouths-detail,name-paper-detail,end-vents-detail,other-end-detail,relay-bodies-expanded-detail,jumper-blocks-expanded-detail,included-loose-mates-detail,included-jumpcaps-expanded-detail,viewer-focus-unknown']
write(out/'cpu-review.json',dict(modelSha256=current,freshCurrentFrames=22,files=records,commands=commands,producerSha256=sha(R/'tools/rebuild-stack056-m121v11.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-stack056-m121v11-detail.py'),python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,blender='4.3.2 Cycles CPU,2threads',font='DejaVuSansMono-Bold substitutes browser monospace',browserGPU=False,physicalFit=False,guestExecution=False,sameViewPhotoFit='Not independently calibrated; own-source feature calibration and partial visible exterior comparison only'))
items=[('own source'+str(n),next(asset.glob(f'reference-photo-{n}.*')))for n in[0,1,2,3,4,5,6,7,8,9]]+[(pathlib.Path(r['file']).stem.replace(ID+'-',''),out/r['file'])for r in records]
cw,ch=320,350;contact=Image.new('RGB',(1280,((len(items)+3)//4)*ch),'#ededeb');draw=ImageDraw.Draw(contact)
for i,(name,path)in enumerate(items):
 x=(i%4)*cw;y=(i//4)*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+25+(312-im.height)//2));draw.text((x+5,y+5),name[:43],fill='#222222')
contact.save(out/'source-cpu-contact.jpg',quality=94)
print(json.dumps(dict(modelSha256=current,offlineFiles=len(files),freshFrames=len(records),portableBytes=archive.stat().st_size)))
