#!/usr/bin/env python3
"""Current M124 correction evidence in a new directory; leave published054 files untouched."""
import argparse,datetime,gzip,hashlib,io,json,pathlib,platform,shutil,subprocess,tarfile
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);W=p.parse_args().work;R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-2relay-m124';A=R/'web/platform/assets'/ID;O=R/'docs/platform/evidence'/ID/'mate-outline-correction-20261130';O.mkdir(parents=True,exist_ok=True);current=sha(A/'model.json');files=[]
for d in[W/'empty1',W/'empty2']:assert sorted(x.name for x in A.iterdir()if x.is_file())==sorted(x.name for x in d.iterdir()if x.is_file())
for f in sorted(A.iterdir()):
 if not f.is_file():continue
 assert f.read_bytes()==(W/'empty1'/f.name).read_bytes()==(W/'empty2'/f.name).read_bytes(),f.name;files.append(dict(file=f.name,bytes=f.stat().st_size,sha256=sha(f)))
write(O/'offline-rebuild.json',dict(modelSha256=current,independentEmptyBuilds=2,fileCount=len(files),allFilesByteIdentical=True,files=files,method='All12retainedM124inputs/fixedoriginalplan/ownproducer/unmodifiedhelper, everyfile twofresh emptyoutputs compared. No network.'))
for name in['actual-three.json','generated-solids.json','photo-support.json']:
 source=W/name;assert json.loads(source.read_text())['modelSha256']==current;shutil.copyfile(source,O/name)
proof=json.loads((W/'outline-comparison.json').read_text());assert proof['newModelSha256']==current;shutil.copyfile(W/'outline-comparison.json',O/'outline-comparison.json');crop=W/'own-source0-mates-crop.png';before=Image.open(A/'reference-photo-0.webp').convert('RGBA').crop((522,212,699,422));assert before.tobytes()==Image.open(crop).convert('RGBA').tobytes();shutil.copyfile(crop,O/crop.name)
source=next(s for s in json.loads((A/'model.json').read_text())['provenance']['sources']if s['id']=='photo-0');write(O/'source0-crop-provenance.json',dict(source=source,sourceOriginalUtcReused=True,freshHttpAcquisitionClaimed=False,cropXYXY=[522,212,699,422],cropFile=crop.name,cropSha256=sha(crop),allDecodedRGBABytesIdentical=True,decodedRGBABytes=len(before.tobytes()),scope='OwnM124SOURCE0both2Pmates rearhigh/frontlow/ONEcentralbrace/crossslotheads; notM119/M039/A092proof.'))
scene=json.loads((W/'scene'/f'{ID}.json').read_text());assert scene['modelSha256']==current and len(scene['geometry'])==43 and len(scene['textures'])==5
for state in list(scene['variants'].values())+[scene['expanded']]:assert len(state)==43 and len({x['id']for x in state})==43 and all(x['visible']for x in state)
receipt=json.loads((W/'cpu/render-receipt.json').read_text());assert receipt['models'][0]['modelSha256']==current and len(receipt['models'][0]['renders'])==22;shutil.copyfile(W/'cpu/render-receipt.json',O/'original-cpu-receipt.json');cpu=O/'cpu';cpu.mkdir(exist_ok=True);records=[]
for name in receipt['models'][0]['renders']:
 src=W/'cpu'/name;shutil.copyfile(src,cpu/name);records.append(dict(file='cpu/'+name,bytes=src.stat().st_size,sha256=sha(src),size=list(Image.open(src).size)))

for page in['a','b']:shutil.copyfile(W/f'source-cpu-contact-{page}.jpg',O/f'source-cpu-contact-{page}.jpg')
def normalize(x):
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in['sourceFile','sourceModelFile']else normalize(v))for k,v in x.items()}
 if isinstance(x,list):return[normalize(v)for v in x]
 return x
packed=normalize(scene);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert all(normalize(scene[k])==packed[k]for k in keys);entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for t in scene['textures']:
 name='textures/'+t['id']+'.png';entries[name]=(W/'scene'/name).read_bytes()
entries['README.txt']=("M124 visiblemate-outlineCORRECTION,0new/0processed. Actualcomplete43meshscene, allgeometry/UV/normal/material/matrix/variants/expanded/bounds/camera retained. Only sourceFile/sourceModelFile basenamesnormalized. All5preparedPNG bytes exact, no network/prepare/sourceasset required.\nReplay: blender --background --threads 2 --python tools/render-m124-2relay-detail.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views viewer-unknown-expanded\n22currentfullsceneCPUviews fromone actualinvocation, no054PNG reuse. SOURCE0actualpixels show two2Pmates, eachrearhighscrewbank/frontlowstep/ONEcentralbrace/tworoundwiremouths/backrowcrossslotheads. Only6mate rawparts changed, other31rawsolids byteexact andallderivedgeometry/UV/material/presentationliteralvalues same. StablepartIDs.\nPublished054commit47c52fcc/originalpatch/CPU/portable/sourceinputs/timestamps preserved unchanged. Thisnewdirectory records a correction, not anadditionalproduct/completenessupgrade. HT/VHvendor/key/hiddenclamp/pin1/mating stillunknown; all5anchors disabled. No guestrelay/load/powerthermal/GPU/physicalfit/calibrated1:1acceptance.\n").encode();buf=io.BytesIO()
with tarfile.open(fileobj=buf,mode='w')as tar:
 seen={}
 for name,data in sorted(entries.items()):
  info=tarfile.TarInfo(name);info.mtime=0;info.mode=0o644;h=hashlib.sha256(data).hexdigest()
  if name.endswith('.png')and h in seen:info.type=tarfile.LNKTYPE;info.linkname=seen[h];tar.addfile(info)
  else:info.size=len(data);tar.addfile(info,io.BytesIO(data));seen[h]=name
archive=O/'portable-render-inputs.tar.gz';archive.write_bytes(gzip.compress(buf.getvalue(),mtime=0,compresslevel=6))
with tarfile.open(archive,'r:gz')as tar:
 for name,data in entries.items():assert tar.extractfile(name).read()==data
write(O/'portable-binding.json',dict(modelSha256=current,archiveFile=archive.name,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),renderKeys=keys,pathNormalizationOnly=['sourceFilebasename','sourceModelFilebasename'],everyCompleteRenderValueRetained=True,actualMeshes=43,preparedPngCount=5,entryHashes={n:hashlib.sha256(d).hexdigest()for n,d in entries.items()}))
write(O/'cpu-review.json',dict(modelSha256=current,newCatalogDelta=0,processedDelta=0,actualCurrentCompleteGeometryViews=22,actualRenderPass='Oneactual22viewinvocation,currentnewmodelhash, noold054PNG/metadatareuse; noindividualfreshUTCclaim.',retainedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),all43MeshesRetainedInEveryVariant=True,files=records,originalCpuReceiptSha256=sha(O/'original-cpu-receipt.json'),producerSha256=sha(R/'tools/rebuild-m124-2relay.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-m124-2relay-detail.py'),python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,blender='4.3.2CyclesCPU,2threads',font='DejaVuSansMono-Bold explicitbrowsercanvas substitution',browserGPU=False,guestExecution=False,physicalFit=False,sameViewPhotoFit='Uncalibratedsourcecomparison, not1:1'))
# Original054evidence remains in its original path unchanged; bind exact priorbytes and retain oldflat observation.
N=O/'previous-flat';N.mkdir(exist_ok=True);prior='47c52fcc6efc26a80e03e5226488c16e8a66023b';refs=[]
for path in['docs/platform/evidence/'+ID+'/final/cpu/'+ID+'-mates-original.png','docs/platform/evidence/'+ID+'/final/portable-render-inputs.tar.gz','docs/platform/research/m5-m124-source-inputs-20261130/integration-handoff.json']:
 before=subprocess.check_output(['git','show',prior+':'+path],cwd=R);assert before==(R/path).read_bytes(),path;refs.append(dict(path=path,bytes=len(before),sha256=hashlib.sha256(before).hexdigest(),published054BytesUnchanged=True))
for src,name in[(W/'original-model.json','model.json'),(W/'original-rebuild-m124-2relay.py','rebuild-m124-2relay.py')]:shutil.copyfile(src,N/name)
# Everypublished054evidence/researchfile muststillmatch itsoriginalGitblob, notjustsampledCPU.
published=[]
paths=subprocess.check_output(['git','ls-tree','-r','--name-only',prior,'--','docs/platform/evidence/'+ID,'docs/platform/research/m5-m124-source-inputs-20261130'],cwd=R,text=True).splitlines()
for path in paths:
 b=subprocess.check_output(['git','show',prior+':'+path],cwd=R);assert b==(R/path).read_bytes(),path;published.append(dict(path=path,bytes=len(b),sha256=hashlib.sha256(b).hexdigest()))
write(N/'all-published054-records-unchanged.json',dict(commit=prior,allOriginalBytesUnchanged=True,files=published))
oldMates=R/'docs/platform/evidence'/ID/'final/cpu'/f'{ID}-mates-original.png';shutil.copyfile(oldMates,N/'mates-before.png');write(N/'historical-binding.json',dict(published054Commit=prior,published054ModelSha256='14dfe2ae5203067f981082c0c70f23c677bc5ed6b3023ea505fa5afd2c25e95c',published054Paths=refs,oldFlatContourWasIncomplete=True,newCatalogDelta=0,processedDelta=0,sourceProof='OwnM124SOURCE0crop, nootherSKU substitution',historyNotRewritten=True))
print(json.dumps(dict(modelSha256=current,assetFiles=len(files),currentCPU=22,portableBytes=archive.stat().st_size,portableSha256=sha(archive),newDelta=0,processedDelta=0)))
