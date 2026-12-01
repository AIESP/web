#!/usr/bin/env python3
"""Retain final M012 complete loader scene, actual CPU views, and portable replay inputs."""
import argparse,datetime,gzip,hashlib,io,json,pathlib,platform,shutil,tarfile
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);args=p.parse_args();W=args.work
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-stepmotor-m012';A=R/'web/platform/assets'/ID;out=R/'docs/platform/evidence'/ID/'final';out.mkdir(parents=True,exist_ok=True);current=sha(A/'model.json');files=[]
for f in sorted(A.iterdir()):
 if not f.is_file():continue
 assert f.read_bytes()==(W/'m012-frozen-empty1'/f.name).read_bytes()==(W/'m012-frozen-empty2'/f.name).read_bytes(),f.name
 files.append(dict(file=f.name,bytes=f.stat().st_size,sha256=sha(f)))
write(out/'offline-rebuild.json',dict(modelSha256=current,independentEmptyBuilds=2,fileCount=len(files),allFilesByteIdentical=True,files=files,method='Retained8inputs+fixedplan/frozenownproducer/unmodifiedhelper. Bothfresh emptyoutputs everyfile compared, offline/no network.'))
for source,name in[(W/'m012-final2-actual-three.json','actual-three.json'),(W/'m012-final2-generated-solids.json','generated-solids.json'),(W/'m012-final2-photo-support.json','photo-support.json')]:
 assert json.loads(source.read_text())['modelSha256']==current;shutil.copyfile(source,out/name)
sceneFolder=W/'m012-final2-scene';scene=json.loads((sceneFolder/f'{ID}.json').read_text());assert scene['modelSha256']==current;assert len(scene['geometry'])==62 and len(scene['textures'])==9
for state in list(scene['variants'].values())+[scene['expanded']]:assert len(state)==62 and len({x['id']for x in state})==62 and all(x['visible']for x in state)
receipt=json.loads((W/'m012-final2-cpu/render-receipt.json').read_text());assert receipt['models'][0]['modelSha256']==current and len(receipt['models'][0]['renders'])==22;shutil.copyfile(W/'m012-final2-cpu/render-receipt.json',out/'original-cpu-receipt.json');cpu=out/'cpu';cpu.mkdir(exist_ok=True);records=[]
for name in receipt['models'][0]['renders']:
 source=W/'m012-final2-cpu'/name;shutil.copyfile(source,cpu/name);records.append(dict(file='cpu/'+name,bytes=source.stat().st_size,sha256=sha(source),size=list(Image.open(source).size)))
shutil.copyfile(W/'m012-final2-source-cpu-contact.jpg',out/'source-cpu-contact.jpg')
def normalize(x):
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in['sourceFile','sourceModelFile']else normalize(v))for k,v in x.items()}
 if isinstance(x,list):return[normalize(v)for v in x]
 return x
packed=normalize(scene);entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()};keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert all(normalize(scene[k])==packed[k]for k in keys)
for t in scene['textures']:
 name='textures/'+t['id']+'.png';entries[name]=(sceneFolder/name).read_bytes()
entries['README.txt']=("Actual finalM012 source metadata and complete62mesh loader export. Everygeometry/UV/normal/material/matrix/variant/expanded/bounds/camera retained. Only local sourceFile/sourceModelFile basenames normalized. All9preparedPNG byte-exact, no network/prepare/sourceassetreads needed.\nReplay: blender --background --threads 2 --python tools/render-m012-stepmotor-detail.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views viewer-unknown-expanded\n22completeCPUviews are actually rendered from current model hash; no metadata-only predecessor reuse. Full scene includes separatelyparked functionalXT30mate, source dimensions apply mainmoduleonly. Current opaquephoto-surface geometry clips serialpaper/bus, proof checks all mappedtexels includingRGBAalpha0 whenactualmaterial isopaque.\nCycles CPU shaders and explicit monospacefont substitution differ from browserGPU. No guest/physicalfit/firmwaremotion/pin1/polarity/1:1calibratedphotofit acceptance.\n").encode()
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
write(out/'portable-binding.json',dict(modelSha256=current,archiveFile=archive.name,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),renderKeys=keys,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],everyCompleteRenderValueRetained=True,actualMeshes=62,preparedPngCount=9,entryHashes={n:hashlib.sha256(d).hexdigest()for n,d in entries.items()}))
write(out/'cpu-review.json',dict(modelSha256=current,originalCpuReceiptSha256=sha(out/'original-cpu-receipt.json'),actualCurrentCompleteGeometryViews=22,allMeshesPresentInEveryVariant=True,retainedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),files=records,producerSha256=sha(R/'tools/rebuild-m012-stepmotor.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-m012-stepmotor-detail.py'),python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,blender='4.3.2 CyclesCPU,2threads',font='DejaVuSansMono-Bold explicit browsermonospace substitution',browserGPU=False,guestExecution=False,physicalFit=False,sameViewPhotoFit='Uncalibrated sourcevisiblecomparison, not independent1:1'))
print(json.dumps(dict(modelSha256=current,offlineFiles=len(files),actualCurrentViews=22,portableBytes=archive.stat().st_size)))
