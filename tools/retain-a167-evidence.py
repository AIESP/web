#!/usr/bin/env python3
"""Retain complete actual A167 render input, CPU files and narrow metadata proof."""
import argparse,gzip,hashlib,io,json,pathlib,platform,shutil,tarfile
import numpy as np,cv2,trimesh,cadquery,shapely,fitz
from PIL import Image,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);args=p.parse_args();W=args.work
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-voice-pyramid-a167';A=R/'web/platform/assets'/ID;out=R/'docs/platform/evidence'/ID/'final';out.mkdir(parents=True,exist_ok=True);current=sha(A/'model.json')
oldScene=json.loads((W/'a167-current-scene'/f'{ID}.json').read_text());sceneFolder=W/'a167-canonical-scene';scene=json.loads((sceneFolder/f'{ID}.json').read_text());assert scene['modelSha256']==current
binding=json.loads((W/'a167-render-identity-rebinding.json').read_text());assert binding['currentModelSha256']==current and binding['oldModelSha256']==oldScene['modelSha256']
keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert all(scene[k]==oldScene[k]for k in keys)
for texture in scene['textures']:assert (sceneFolder/'textures'/f"{texture['id']}.png").read_bytes()==(W/'a167-current-scene/textures'/f"{texture['id']}.png").read_bytes()
files=[]
for f in sorted(A.iterdir()):
 if not f.is_file():continue
 assert f.read_bytes()==(W/'a167-canonical-empty1'/f.name).read_bytes()==(W/'a167-canonical-empty2'/f.name).read_bytes(),f.name
 files.append(dict(file=f.name,bytes=f.stat().st_size,sha256=sha(f)))
write(out/'offline-rebuild.json',dict(modelSha256=current,independentEmptyBuilds=2,fileCount=len(files),allFilesByteIdentical=True,files=files,method='Offline retained12input files +frozen own producer/unmodified shared helper; both fresh empty outputs compared everyfile, no network.'))
for source,name in[(W/'a167-canonical-actual-three.json','actual-three.json'),(W/'a167-generated-solids.json','generated-solids.json')]:
 assert json.loads(source.read_text())['modelSha256']==current;shutil.copyfile(source,out/name)
shutil.copyfile(W/'a167-render-identity-rebinding.json',out/'metadata-render-identity.json')
cpu=out/'cpu';cpu.mkdir(exist_ok=True);receipt=json.loads((W/'a167-final-cpu/render-receipt.json').read_text());assert receipt['models'][0]['modelSha256']==binding['oldModelSha256'];assert len(receipt['models'][0]['renders'])==17;shutil.copyfile(W/'a167-final-cpu/render-receipt.json',out/'original-cpu-receipt.json');records=[]
for name in receipt['models'][0]['renders']:
 source=W/'a167-final-cpu'/name;shutil.copyfile(source,cpu/name);records.append(dict(file='cpu/'+name,bytes=source.stat().st_size,sha256=sha(source),size=list(Image.open(source).size)))
focus=ID+'-viewer-unknown-expanded.png';a=Image.open(W/'a167-final-cpu'/focus).convert('RGBA');b=Image.open(W/'a167-canonical-focus-replay'/focus).convert('RGBA');assert a.size==b.size and a.tobytes()==b.tobytes()
write(out/'canonical-pixel-replay.json',dict(currentModelSha256=current,predecessorModelSha256=binding['oldModelSha256'],view='viewer-unknown-expanded',size=list(a.size),samples=12,decodedPixelsExactlyEqual=True,decodedRgbaSha256=hashlib.sha256(a.tobytes()).hexdigest(),oldPngSha256=sha(W/'a167-final-cpu'/focus),canonicalPngSha256=sha(W/'a167-canonical-focus-replay'/focus),scope='One actual currentcanonical-source CPU replay compares every decodedRGBA byte; sourceID-only change had no scene/texture/camera effect. PNG metadata bytes may differ.'))
def normalize(x):
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in['sourceFile','sourceModelFile']else normalize(v))for k,v in x.items()}
 if isinstance(x,list):return[normalize(v)for v in x]
 return x
packed=normalize(scene);entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for texture in scene['textures']:
 name='textures/'+texture['id']+'.png';entries[name]=(sceneFolder/name).read_bytes()
entries['README.txt']=("Actual final source metadata and complete manufacturer-model export. Everygeometry/UV/material/matrix/variant/bounds/camera retained, no hidden object or substitute scene. Only local source paths normalized to basenames. Prepared8PNGs exact; no --prepare/network needed.\nReplay: blender --background --threads 2 --python tools/render-a167-pyramid-detail.py -- --input EXTRACTED --output NEW --size 640 --samples 12\n17 actualCPU frames belong to explicitly retained predecessor metadata d04a. Current187bde differs only unused protocolsourceID and dependent metadata hashes; full renderdata literal equality plus one canonicalpixel replay establish identity, no false fresh-render timestamps.\nIndependent Cycles CPU shaders/font differ from browser WebGL. No guest/physicalfit/GPU/1:1 calibrated photofit claim.\n").encode()
buffer=io.BytesIO()
with tarfile.open(fileobj=buffer,mode='w')as tar:
 seen={}
 for name,data in sorted(entries.items()):
  item=tarfile.TarInfo(name);item.mtime=0;item.mode=0o644;h=hashlib.sha256(data).hexdigest()
  if name.endswith('.png')and h in seen:item.type=tarfile.LNKTYPE;item.linkname=seen[h];tar.addfile(item)
  else:item.size=len(data);tar.addfile(item,io.BytesIO(data));seen[h]=name
archive=out/'portable-render-inputs.tar.gz';archive.write_bytes(gzip.compress(buffer.getvalue(),mtime=0,compresslevel=6))
with tarfile.open(archive,'r:gz')as tar:
 for name,data in entries.items():assert tar.extractfile(name).read()==data
write(out/'portable-binding.json',dict(modelSha256=current,archiveFile=archive.name,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),renderKeys=keys,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],everyRenderValueRetained=True,preparedPngCount=len(scene['textures']),entryHashes={n:hashlib.sha256(d).hexdigest()for n,d in entries.items()}))
write(out/'cpu-review.json',dict(modelSha256=current,cpuOriginalReceiptSha256=sha(out/'original-cpu-receipt.json'),predecessorSourceHash=binding['oldModelSha256'],distinctCurrentGeometryViews=17,currentSourceCanonicalFocusReplay=1,metadataOnlyIdentityRequired=True,files=records,producerSha256=sha(R/'tools/rebuild-a167-pyramid.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-a167-pyramid-detail.py'),python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,pymupdf=fitz.VersionBind,blender='4.3.2 CyclesCPU,2threads',font='DejaVuSansMono-Bold explicit browsermonospace substitution',browserGPU=False,guestExecution=False,physicalFit=False,sameViewPhotoFit='Uncalibrated source visible-feature comparison, not independent1:1'))
print(json.dumps(dict(modelSha256=current,offlineFiles=len(files),distinctViews=17,portableBytes=archive.stat().st_size,canonicalPixelReplay=True)))
