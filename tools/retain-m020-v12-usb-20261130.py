#!/usr/bin/env python3
"""Preserve exact current scene arrays/pixels, independent checks and CPU frames."""
from pathlib import Path
import argparse,json,hashlib,io,gzip,tarfile,shutil,platform
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,ImageDraw,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=Path,required=True);a=p.parse_args();R=Path(__file__).resolve().parents[1];scene=a.work/'m020-scene-current';cpu=a.work/'m020-cpu-current';inspection=a.work/'m020-cpu-inspection'
def portable(x):
 if isinstance(x,list):return[portable(v)for v in x]
 if isinstance(x,dict):return{k:(Path(v).name if k in['sourceFile','sourceModelFile']else portable(v))for k,v in x.items()}
 return x
for sku,ident in[('m020-v12','m5stack-module-usb-v12-m020-v12')]:
 asset=R/'web/platform/assets'/ident;out=R/'docs/platform/evidence/module053'/sku/'final';out.mkdir(parents=True,exist_ok=True);m=json.loads((asset/'model.json').read_text());current=sha(asset/'model.json');raw=json.loads((scene/(ident+'.json')).read_text());assert raw['modelSha256']==current
 assert json.loads((out/'generated-solids.json').read_text())['modelSha256']==current
 assert json.loads((out/'offline-rebuild.json').read_text())['modelSha256']==current
 shutil.copyfile(a.work/'m020-actual-three.json',out/'actual-three.json')
 assert sha(R/m['provenance']['reproducer']['file'])==m['provenance']['reproducer']['sha256'];assert sha(R/'tools/accessory_expansion_asset.py')==m['provenance']['reproducer']['helperSha256']
 packed=portable(raw);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert {k:portable(raw[k])for k in keys}=={k:packed[k]for k in keys};payload=json.dumps({k:packed[k]for k in keys},separators=(',',':')).encode();entries={ident+'.json':json.dumps(packed,separators=(',',':')).encode()}
 for texture in raw['textures']:
  name='textures/'+texture['id']+'.png';entries[name]=(scene/name).read_bytes()
 entries['README.txt']=('Complete actual manufacturer-model export; all geometry/UVs/variant material/expanded worldmatrices and actualviewerfocus camera preserved literally. Only local source paths normalized to basenames. Every used preparedPNG retained exact; no network or --prepare needed.\nReplay: blender --background --threads 2 --python tools/render-m020-v12-usb-detail-20261130.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views viewer-unknown-expanded\nShading/font are disclosed CPU approximations; no browserGPU/guest/physicalfit/1:1 photo acceptance.\n').encode();buffer=io.BytesIO()
 with tarfile.open(fileobj=buffer,mode='w')as tar:
  seen={}
  for name,data in sorted(entries.items()):
   info=tarfile.TarInfo(name);info.mode=0o644;info.mtime=0;h=hashlib.sha256(data).hexdigest()
   if name.endswith('.png')and h in seen:info.type=tarfile.LNKTYPE;info.linkname=seen[h];tar.addfile(info)
   else:info.size=len(data);tar.addfile(info,io.BytesIO(data));seen[h]=name
 archive=out/'portable-render-inputs.tar.gz';archive.write_bytes(gzip.compress(buffer.getvalue(),compresslevel=6,mtime=0))
 with tarfile.open(archive,'r:gz')as t:
  for name,data in entries.items():assert t.extractfile(name).read()==data
 write(out/'portable-render-binding.json',dict(modelSha256=current,archiveSha256=sha(archive),archiveBytes=archive.stat().st_size,completeRenderKeys=keys,literalRenderPayloadSha256=hashlib.sha256(payload).hexdigest(),allRenderValuesLiteralEqual=True,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],preparedPngCount=len(raw['textures']),archiveEntryHashes={n:hashlib.sha256(d).hexdigest()for n,d in entries.items()}))
 records=[];dest=out/'cpu';dest.mkdir(exist_ok=True)
 for folder in[cpu,inspection]:
  receipt=json.loads((folder/'render-receipt.json').read_text());record=next(x for x in receipt['models']if x['id']==ident);assert record['modelSha256']==current
  for name in record['renders']:
   src=folder/name;shutil.copyfile(src,dest/name);records.append(dict(file='cpu/'+name,sha256=sha(src),bytes=src.stat().st_size,dimensions=list(Image.open(src).size)))
 expected=18;assert len(records)==expected
 write(out/'cpu-review.json',dict(modelSha256=current,freshCurrentFrames=expected,files=records,commands=['node tools/export-accessory-review.mjs --repo CHECKOUT --output SCENE --ids '+ident,'python tools/attach-module053-viewer-focus-20261130.py --scene SCENE/'+ident+'.json --actual-three actual-three.json','PYTHONPATH=FROZEN_DEPS python tools/render-accessory-review.py --prepare SCENE','blender --background --threads 2 --python tools/render-m020-v12-usb-detail-20261130.py -- --input SCENE --output CPU --size 640 --samples 12']+['blender --background --threads 2 --python-exit-code 1 --python tools/render-m020-v12-usb-contact-inspection-20261130.py -- --input SCENE --output INSPECTION --size 640 --samples 16 --views usb-contact-inspection'],producerSha256=sha(R/m['provenance']['reproducer']['file']),helperSha256=sha(R/'tools/accessory_expansion_asset.py'),ownHelperSha256=sha(R/m['provenance']['reproducer']['ownHelperFile']),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-m020-v12-usb-detail-20261130.py'),viewerFocusAttachmentSha256=sha(R/'tools/attach-module053-viewer-focus-20261130.py'),inspectionRendererSha256=sha(R/'tools/render-m020-v12-usb-contact-inspection-20261130.py'),diagnosticLight='Only usb-contact-inspection adds AREA/DISK0.08W,size35mm at[0,-70,-15]mm aimedat[0,-22,0]mm; full150geometry/materials/textures unchanged. Other17frames retain standardlighting.',inspectionCamera='usb-contact-inspection camera(.1,-1,-.18),target[0,-27,.2]mm,ortho26mm; wholegeometry unchanged.',python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,blender='4.3.2 CyclesCPU2threads',font='DejaVuSansMono-Bold substitutes browser monospace',browserGPU=False,physicalFit=False,guestExecution=False,sameViewPhotoFit='Not independently calibrated; own-source finite feature reconstruction and visible exterior comparison only.'))
 items=[('Own PCBfront',asset/'reference-photo-0.jpg'),('Own componentback',asset/'reference-photo-1.jpg'),('Own USBfront',asset/'reference-photo-2.jpg'),('Own output8P',asset/'reference-photo-4.jpg'),('Own input8P',asset/'reference-photo-5.jpg'),('Own sidepaper',asset/'reference-photo-3.jpg'),('Own includesmainonly',asset/'reference-photo-7.jpg')]+[(Path(r['file']).stem.replace(ident+'-',''),out/r['file'])for r in records];cw,ch=320,350;contact=Image.new('RGB',(1280,((len(items)+3)//4)*ch),'#eeeeed');draw=ImageDraw.Draw(contact)
 for i,(name,path)in enumerate(items):
  x=i%4*cw;y=i//4*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+25+(312-im.height)//2));draw.text((x+5,y+5),name[:43],fill='#222')
 contact.save(out/'source-cpu-contact.jpg',quality=94);print(json.dumps(dict(id=ident,modelSha256=current,frames=expected,portableBytes=archive.stat().st_size)))
