#!/usr/bin/env python3
"""Retain exact A168 actual-scene evidence, source corrections and portable pixels."""
import argparse,gzip,hashlib,io,json,pathlib,shutil,tarfile,subprocess,importlib.metadata
import numpy as np,trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args();W=a.work;ID='m5stack-faces-bottom3-a168';A=R/'web/platform/assets'/ID;D=R/'docs/platform/evidence'/ID/'review-20261130';D.mkdir(parents=True,exist_ok=True);sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest();M=json.loads((A/'model.json').read_text());modelHash=sha(A/'model.json')
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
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
 path.write_bytes(gzip.compress(stream.getvalue(),mtime=0))
 with tarfile.open(path)as tar:
  for name,data in entries.items():assert tar.extractfile(name).read()==data
def archive_scene(scenePath,texturePath,path,extra=None):
 scene=json.loads(scenePath.read_text());packed=portable(scene);entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
 for texture in scene['textures']:name='textures/'+texture['id']+'.png';entries[name]=(texturePath/name).read_bytes()
 entries.update(extra or{});pack(path,entries);return scene,entries
scene=json.loads((W/'a168-scenes-final3'/(ID+'.json')).read_text());assert scene['modelSha256']==modelHash;qa=json.loads((W/'a168-qa-final3'/(ID+'-actual-three.json')).read_text());assert qa['modelSha256']==modelHash and len(qa['ownContacts'])==92 and qa['supportRayHits']==5276;shutil.copyfile(W/'a168-qa-final3'/(ID+'-actual-three.json'),D/'actual-three.json');shutil.copyfile(W/'a168-strict-final3/strict-check.json',D/'strict-check.json');shutil.copyfile(W/'a168-scenes-final3/prepared-pixel-proof.json',D/'prepared-pixel-proof.json')
names={p.name for p in A.iterdir()if p.is_file()};assert names=={p.name for p in(W/'a168-build11').iterdir()if p.is_file()}=={p.name for p in(W/'a168-offline-final3').iterdir()if p.is_file()};files=[]
for name in sorted(names):
 b=(A/name).read_bytes();assert b==(W/'a168-build11'/name).read_bytes()==(W/'a168-offline-final3'/name).read_bytes();files.append(dict(file=name,bytes=len(b),sha256=sha(A/name)))
knowledge=R/'web/platform/knowledge'/(ID+'.json');assert knowledge.read_bytes()==(W/'a168-offline-knowledge/web/platform/knowledge'/(ID+'.json')).read_bytes();write(D/'offline-every-file.json',dict(id=ID,modelSha256=modelHash,allAssetFilesExactlyEqualTwoEmptyBuilds=True,fileCount=len(files),knowledgeByteEqualOffline=True,knowledgeSha256=sha(knowledge),files=files))
parts=[]
for part in M['parts']:
 g=next(g for g in scene['geometry']if g['name']==part['name']);variant=next(v for v in scene['variants']['original']if v['id']==g['id']);v=np.asarray(g['vertices']).reshape(-1,3);matrix=np.asarray(variant['matrixWorld']).reshape(4,4).T;v=(np.c_[v,np.ones(len(v))]@matrix.T)[:,:3];index=np.arange(len(v))if g['index']is None else np.asarray(g['index']);mesh=trimesh.Trimesh(vertices=v,faces=index.reshape(-1,3),process=True);assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>1e-9,part['name'];parts.append(dict(name=part['name'],watertight=True,windingConsistent=True,positiveVolumeMm3=float(mesh.volume)))
write(D/'generated-solids-audit.json',dict(modelSha256=modelHash,method='Independent Trimesh actual exported vertices and world matrices; merge equal triangle-corner positions only, no face repair/capping/degenerate deletion. Sourcecase/PCB solids are generated estimates, not manufacturerCAD/fit acceptance. Optional occupancy is not claimed.',parts=parts))
archive=D/'portable-render-inputs.tar.gz';_,entries=archive_scene(W/'a168-scenes-final3'/(ID+'.json'),W/'a168-scenes-final3',archive,{'README.txt':b'Actual complete manufacturer factory A168+includedCharging3:152 meshes, allarrays/UV/materials/variants/actualwholefocuscamera and25preparedPNG literal. Only local sourcepaths normalized. Replay blender --background --threads 2 --python tools/render-m5-a168-20261130.py -- --input EXTRACT --output NEW --size 640 --samples 12. CPUapproximation only; no GPU/guest/physicalfit acceptance.\n'});keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert len(scene['geometry'])==152;focus=next(x for x in qa['fullSceneFocus']if x['progress']==1);assert scene['viewerFocusCamera']==focus['camera']
for g,r in zip(scene['geometry'],focus['meshWorldMatrices']):assert g['name']==r['name']
for name in['gold','purple-clear']:
 for original,current in zip(scene['variants']['original'],scene['variants'][name]):
  if not original['shell']:assert original['material']==current['material']
write(D/'portable-render-binding.json',dict(modelSha256=modelHash,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),actualMeshCount=152,preparedPngCount=25,completeRenderKeys=keys,allRenderValuesLiteral=True,onlyPathNormalization=['sourceFile basename','sourceModelFile basename'],entryHashes={name:hashlib.sha256(b).hexdigest()for name,b in entries.items()}))
cpu=json.loads((W/'a168-cpu-final3/render-receipt.json').read_text())['models'][0];assert cpu['modelSha256']==modelHash and len(cpu['renders'])==22;(D/'cpu').mkdir(exist_ok=True);frames=[]
for name in cpu['renders']:
 src=W/'a168-cpu-final3'/name;shutil.copyfile(src,D/'cpu'/name);frames.append(dict(file='cpu/'+name,bytes=src.stat().st_size,sha256=sha(src),dimensions=list(Image.open(src).size)))
tools=['prepare-m5-a168-20261130.py','prepare-m5-a168-knowledge-20261130.py','rebuild-m5-a168-20261130.py','check-m5-a168-20261130.py','verify-m5-a168-20261130.mjs','export-accessory-review.mjs','prepare-m5-a168-render-20261130.py','render-accessory-review.py','render-m5-a168-20261130.py','retain-m5-a168-20261130.py','accessory_expansion_asset.py'];write(D/'cpu-review.json',dict(id=ID,modelSha256=modelHash,freshCurrentCpuFrames=22,frames=frames,actualMeshCount=152,cpu='Blender4.3.2/CyclesCPU640px/12samples/2threads',font='Projectdeterministic UNKNOWNbitmap, no OSfont for marker',toolHashes={'tools/'+t:sha(R/'tools'/t)for t in tools},factorySha256=sha(R/'web/platform/manufacturer-model.js'),parentEyeAccepted=False,browserGPU=False,newGuestExecution=False,physicalFit=False,scope='Ownsource bounded partial product including functionalCharging3. All complete-scene/close/focus views retain every mesh; extraresources not hidden or replaced. Original/gold/purple change shell materials only. No enabledconnections.'))
for crop,name,source in[([605,271,638,306],'own-main-head-source.png',5),([578,651,612,685],'own-dock-head-source.png',6)]:
 im=Image.open(A/('reference-photo-'+str(source)+'.webp')).convert('RGBA').crop(crop);Image.frombytes('RGBA',im.size,im.tobytes()).save(D/name)
items=[('own primary/front',A/'reference-photo-5.webp'),('own included dock',A/'reference-photo-3.webp'),('own assembled reverse',A/'reference-photo-6.webp'),('own main head',D/'own-main-head-source.png'),('own dock head',D/'own-dock-head-source.png')]+[(pathlib.Path(x['file']).stem.replace(ID+'-',''),D/x['file'])for x in frames];cw,ch=320,350;contact=Image.new('RGB',(cw*4,ch*((len(items)+3)//4)),'#f1f1eb');draw=ImageDraw.Draw(contact)
for i,(name,path)in enumerate(items):
 x=(i%4)*cw;y=(i//4)*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+28+(312-im.height)//2));draw.text((x+4,y+6),name[:43],fill='#222222')
contact.save(D/'source-cpu-contact.jpg',quality=95,subsampling=0)
N=D/'retained-source-corrections';N.mkdir(exist_ok=True)
for kind,sceneDir,modelFile,resultFile,frameFile in[
 ('source-cap-boundary-and-old-smoothed-normals','a168-scene1',W/'a168-build6/model.json',W/'a168-qa-first'/(ID+'-support-negative.json'),W/'a168-cpu-first'/(ID+'-original-back.png')),
 ('old-closed-roof-and-blocking-floor','a168-scene-final1',W/'a168-before-openroof/model.json',W/'a168-before-openroof/roof-negative.json',W/'a168-cpu-final1'/(ID+'-grove-mouths.png'))]:
 oldScene=json.loads((W/sceneDir/(ID+'.json')).read_text());assert oldScene['modelSha256']==sha(modelFile);result=json.loads(resultFile.read_text());assert result['modelSha256']==sha(modelFile);dst=N/(kind+'.tar.gz');_,retained=archive_scene(W/sceneDir/(ID+'.json'),W/sceneDir,dst,{'model.json':modelFile.read_bytes(),'negative.json':resultFile.read_bytes(),'source-bound-frame.png':frameFile.read_bytes(),'README.txt':('Actual earlier complete scene +all preparedpixels/model/negative. Phase '+kind+'. Failedresult retained, not accepted/relabelled. Independent fullarray replay can recreate original support miss or firsttray occlusion; currentpositive uses exact objectidentity and strict support separately.\n').encode()});write(N/(kind+'-binding.json'),dict(preliminaryModelSha256=sha(modelFile),currentModelSha256=modelHash,archiveSha256=sha(dst),archiveBytes=dst.stat().st_size,actualEarlierMeshCount=len(oldScene['geometry']),allRenderArraysAndPixelsRetained=True,negativeCases=len(result.get('misses',result.get('rows',[]))),note='Sourcecorrection only, not a claimed earlier passing model or physicalmanufacturing test.',entryHashes={name:hashlib.sha256(b).hexdigest()for name,b in retained.items()}))
write(D/'review-status.json',dict(id=ID,sku='A168',sourceProposal='048',suggestedDelivery='054 or later as coordinated',status='source-ready-pending-owner-eye-and-five-item-integration',newCatalogSku=True,processedCredit=0,parentEyeAccepted=False,modelSha256=modelHash,knowledgeSha256=sha(knowledge),partial=True,fullIncludedProductModeled=False,enabledConnections=0,allFunctionalIncludedResourcesRepresented='Charging3 visible bounded model; hiddeninternals unverified',completeness=M['completeness'],checks=dict(strictSchemaSources17=True,actualCompleteMeshCount=152,wholeSceneExactContactAndCloserForeign=92,strictSupportedSourceFaceSamples=5276,wholeViewerUnknownFocus=9,offlineAssetFiles=36,watertightGeneratedParts=len(parts),freshCpuFrames=22),browserGPU=False,guestExecution=False,physicalFit=False));print('A168 retainedcurrent',modelHash,'CPU22/scene152/contact92/support5276/solids'+str(len(parts)))
