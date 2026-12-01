#!/usr/bin/env python3
"""Freeze current whole M144 CPU, source, strict, offline and literal negative evidence."""
import argparse,gzip,hashlib,io,json,pathlib,shutil,tarfile,importlib.metadata
import numpy as np,trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args();W=a.work;ID='m5stack-audio-module-m144';A=R/'web/platform/assets'/ID;D=R/'docs/platform/evidence'/ID/'review-20261130';D.mkdir(parents=True,exist_ok=True);sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest();M=json.loads((A/'model.json').read_text());mh=sha(A/'model.json')
def write(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def portable(x):
 if isinstance(x,list):return[portable(v)for v in x]
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in['sourceFile','sourceModelFile']else portable(v))for k,v in x.items()}
 return x
def pack(path,entries):
 stream=io.BytesIO()
 with tarfile.open(fileobj=stream,mode='w')as tar:
  seen={}
  for name,data in sorted(entries.items()):
   info=tarfile.TarInfo(name);info.mode=0o644;info.mtime=0;h=hashlib.sha256(data).hexdigest()
   if name.endswith('.png')and h in seen:info.type=tarfile.LNKTYPE;info.linkname=seen[h];tar.addfile(info)
   else:info.size=len(data);tar.addfile(info,io.BytesIO(data));seen[h]=name
 path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(gzip.compress(stream.getvalue(),mtime=0))
 with tarfile.open(path)as tar:
  for name,data in entries.items():assert tar.extractfile(name).read()==data
 return dict(archiveBytes=path.stat().st_size,archiveSha256=sha(path),entryHashes={n:hashlib.sha256(b).hexdigest()for n,b in entries.items()})
def archive_scene(folder,path,extra=None):
 scene=json.loads((folder/(ID+'.json')).read_text());entries={ID+'.json':json.dumps(portable(scene),separators=(',',':')).encode()}
 for t in scene['textures']:
  file='textures/'+t['id']+'.png';im=Image.open(folder/file).convert('RGBA');out=io.BytesIO();Image.frombytes('RGBA',im.size,im.tobytes()).save(out,format='PNG');assert Image.open(io.BytesIO(out.getvalue())).convert('RGBA').tobytes()==im.tobytes();entries[file]=out.getvalue()
 entries.update(extra or{});return scene,pack(path,entries)
scene=json.loads((W/'m144-scenes4'/(ID+'.json')).read_text());qa=json.loads((W/'m144-qa4'/(ID+'-actual-three.json')).read_text());assert scene['modelSha256']==qa['modelSha256']==mh;assert len(scene['geometry'])==121 and len(scene['textures'])==33 and len(qa['ownTargets'])==84 and qa['supportRayHits']==8724 and len(qa['metalSupport'])==41
for src,dst in[(W/'m144-qa4'/(ID+'-actual-three.json'),'actual-three.json'),(W/'m144-strict4/strict-check.json','strict-check.json'),(W/'m144-scenes4/prepared-pixel-proof.json','prepared-pixel-proof.json')]:shutil.copyfile(src,D/dst)
names={p.name for p in A.iterdir()if p.is_file()};assert names=={p.name for p in(W/'m144-build4').iterdir()if p.is_file()}=={p.name for p in(W/'m144-offline4').iterdir()if p.is_file()};files=[]
for name in sorted(names):
 b=(A/name).read_bytes();assert b==(W/'m144-build4'/name).read_bytes()==(W/'m144-offline4'/name).read_bytes();files.append(dict(file=name,bytes=len(b),sha256=sha(A/name)))
K=R/'web/platform/knowledge'/(ID+'.json');assert K.read_bytes()==(W/'m144-offline-knowledge4/web/platform/knowledge'/(ID+'.json')).read_bytes();write(D/'offline-every-file.json',dict(modelSha256=mh,allAssetFilesExactlyEqualTwoEmptyBuilds=True,fileCount=len(files),knowledgeByteEqualOffline=True,knowledgeSha256=sha(K),files=files))
parts=[]
for part in M['parts']:
 g=next(g for g in scene['geometry']if g['name']==part['name']);v=np.asarray(g['vertices']).reshape(-1,3);matrix=np.asarray(next(x for x in scene['variants']['original']if x['id']==g['id'])['matrixWorld']).reshape(4,4).T;v=(np.c_[v,np.ones(len(v))]@matrix.T)[:,:3];index=np.arange(len(v))if g['index']is None else np.asarray(g['index']);mesh=trimesh.Trimesh(vertices=v,faces=index.reshape(-1,3),process=True);assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>1e-9,part['name'];parts.append(dict(name=part['name'],watertight=True,windingConsistent=True,positiveVolumeMm3=float(mesh.volume)))
write(D/'generated-solids-audit.json',dict(modelSha256=mh,method='Actual exported geometry/worldmatrices checked independently. Equal positions merged only, no face repair, cap creation or degen deletion. All generated estimates, no native CAD/occupancy/physicalfit claim.',parts=parts))
_,binding=archive_scene(W/'m144-scenes4',D/'portable-render-inputs.tar.gz',{'README.txt':b'Actual whole M144 manufacturer factory:121meshes/33textureobjects, literal geometry/normals/UV/materials/variants/expanded and exact full-scene frameAssembly focus. Only source paths normalized. Replay blender --background --threads 2 --python tools/render-m5-m144-20261130.py -- --input EXTRACT --output NEW --size 640 --samples 12. CPU only, no browserGPU/guest/fit.\n'});focus=next(x for x in qa['fullSceneFocus']if x['progress']==1);assert scene['viewerFocusCamera']==focus['camera'];assert len(focus['meshWorldMatrices'])==121
for key in['gold','purple-clear']:
 for o,c in zip(scene['variants']['original'],scene['variants'][key]):
  if not o['shell']:assert o['material']==c['material']
write(D/'portable-render-binding.json',dict(modelSha256=mh,actualMeshCount=121,preparedPngCount=33,allRenderValuesLiteral=True,completeRenderKeys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'],onlyPathNormalization=['sourceFile basename','sourceModelFile basename'],**binding))
cpu=json.loads((W/'m144-cpu4/render-receipt.json').read_text())['models'][0];assert cpu['modelSha256']==mh and len(cpu['renders'])==22;frames=[]
for name in cpu['renders']:
 src=W/'m144-cpu4'/name;dst=D/'cpu'/name;dst.parent.mkdir(exist_ok=True);shutil.copyfile(src,dst);frames.append(dict(file='cpu/'+name,bytes=src.stat().st_size,sha256=sha(src),dimensions=list(Image.open(src).size)))
tools=['prepare-m5-m144-20261130.py','prepare-m5-m144-knowledge-20261130.py','rebuild-m5-m144-20261130.py','generated_accessory_surfaces.py','accessory_expansion_asset.py','check-m5-m144-20261130.py','verify-m5-m144-20261130.mjs','export-accessory-review.mjs','prepare-m5-m144-render-20261130.py','render-accessory-review.py','render-m5-m144-20261130.py','retain-m5-m144-20261130.py','replay-m5-m144-negative-20261130.mjs','replay-m5-m144-portable-20261130.py'];write(D/'cpu-review.json',dict(modelSha256=mh,freshCurrentCpuFrames=22,frames=frames,actualMeshCount=121,cpu='Blender4.3.2/CyclesCPU640px/12samples/2threads',unknownFont='Deterministic project bitmap, no canvas font',toolHashes={'tools/'+t:sha(R/'tools'/t)for t in tools},factorySha256=sha(R/'web/platform/manufacturer-model.js'),parentEyeAccepted=False,browserGPU=False,newGuestExecution=False,physicalFit=False,scope='Own-source bounded partial visual, all whole/close/focus views retain actual complete scene. No new behavior or enabled connections.'))
for crop,name,n in[([295,248,328,281],'own-front-metal-head.png',1),([286,241,327,284],'own-gray-rear-ear.png',9),([330,484,404,553],'own-jack-mouth.png',8)]:
 im=Image.open(A/f'reference-photo-{n}.webp').convert('RGBA').crop(crop);Image.frombytes('RGBA',im.size,im.tobytes()).save(D/name)
items=[('own '+str(n),A/f'reference-photo-{n}.webp')for n in[0,1,4,5,6,7,8,9]]+[(x,D/x)for x in['own-front-metal-head.png','own-gray-rear-ear.png','own-jack-mouth.png']]+[(pathlib.Path(x['file']).stem.replace(ID+'-',''),D/x['file'])for x in frames];cw,ch=320,350;contact=Image.new('RGB',(cw*4,ch*((len(items)+3)//4)),'#f1f1eb');draw=ImageDraw.Draw(contact)
for i,(name,path)in enumerate(items):
 x=i%4*cw;y=i//4*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+28+(312-im.height)//2));draw.text((x+4,y+6),name[:43],fill='#222222')
contact.save(D/'source-cpu-contact.jpg',quality=95,subsampling=0)
N=D/'retained-source-corrections'
for folder,archive,cpuFolder,cpuName in[('m144-negative-boss','earlier-gray-boss-occlusion','m144-cpu2','original-back'),('m144-negative-yellow','earlier-yellow-tabs-inside-bore','m144-cpu3','jack-mouths'),('m144-negative-assembled4','assembled-hidden-unknown','m144-negative-assembled-cpu4','viewer-unknown-expanded')]:
 src=W/folder;result=json.loads((src/'replay.json').read_text());extra={'negative.json':(src/'negative.json').read_bytes(),'actual-replay.json':(src/'replay.json').read_bytes(),'actual-negative-cpu.png':(W/cpuFolder/(ID+'-'+cpuName+'.png')).read_bytes(),'README.txt':b'Full actual scene/texture pixels/matrices retained. Earlier grayboss visual state is discarded, not nativeCAD. Assembled current negative deliberately verifies real jack blocks hidden UNKNOWN until expansion. No mesh isolation, fake historical failure or browserGPU claim. Replay node tools/replay-m5-m144-negative-20261130.mjs --input EXTRACT --output NEW.json.\n'}
 if folder=='m144-negative-boss':extra['actual-earlier-model.json']=(W/'m144-build2/model.json').read_bytes()
 ns,b=archive_scene(src,N/(archive+'.tar.gz'),extra);assert result['modelSha256']==ns['modelSha256'];write(N/(archive+'-binding.json'),dict(currentModelSha256=mh,retainedModelSha256=ns['modelSha256'],kind=result['kind'],earlierActualMeshes=len(ns['geometry']),preparedPngCount=len(ns['textures']),negativeSamplesActuallyReplayed=len(result['rows']),actualCpuSha256=sha(W/cpuFolder/(ID+'-'+cpuName+'.png')),allGeometryAndPreparedPixelsRetained=True,**b))
write(D/'software.json',dict(numpy=np.__version__,trimesh=trimesh.__version__,Pillow=importlib.metadata.version('pillow'),cadquery=importlib.metadata.version('cadquery'),blender='4.3.2',threads=2,samples=12))
write(D/'review-status.json',dict(id=ID,sku='M144',sourceProposal='048',status='source-ready-pending-parent-eye-and-five-item-integration',newCatalogSku=True,processedCredit=0,parentEyeAccepted=False,modelSha256=mh,knowledgeSha256=sha(K),partial=True,fullIncludedProductModeled=False,enabledConnections=0,completeness=M['completeness'],checks=dict(strictSchemaOwnSources=len(M['provenance']['sources']),actualCompleteMeshes=121,ownVisibleTargetAndCloserForeign=84,strictSourceFaceSamples=8724,strictContactCarrierSupportRays=41,wholeSidePaperFirstHit=9,wholeViewerUnknown=9,actuallyOpenJackMouths=2,actuallyOpenVentSlots=4,recessedOvalWhiteOwnFirst=True,offlineAssetFiles=len(files),watertightGeneratedParts=len(parts),freshCpuFrames=22),browserGPU=False,guestExecution=False,physicalFit=False));print('M144 retained',mh,'files',len(files),'121meshes/33textures/CPU22')
