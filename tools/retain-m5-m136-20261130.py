#!/usr/bin/env python3
"""Freeze exact current M136 complete CPU/strict/offline/negative evidence only."""
import argparse,gzip,hashlib,io,json,pathlib,shutil,tarfile,importlib.metadata
import numpy as np,trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args();W=a.work;ID='m5stack-lan-module132-m136';A=R/'web/platform/assets'/ID;D=R/'docs/platform/evidence'/ID/'review-20261130';D.mkdir(parents=True,exist_ok=True);sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest();M=json.loads((A/'model.json').read_text());mh=sha(A/'model.json')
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
scene=json.loads((W/'m136-scenes9'/(ID+'.json')).read_text());qa=json.loads((W/'m136-qa9'/(ID+'-actual-three.json')).read_text());assert scene['modelSha256']==qa['modelSha256']==mh;assert len(scene['geometry'])==173 and len(scene['textures'])==36 and len(qa['ownContacts'])==105 and qa['supportRayHits']==5048 and len(qa['metalSupport'])==56
for src,dst in[(W/'m136-qa9'/(ID+'-actual-three.json'),'actual-three.json'),(W/'m136-strict9/strict-check.json','strict-check.json'),(W/'m136-scenes9/prepared-pixel-proof.json','prepared-pixel-proof.json')]:shutil.copyfile(src,D/dst)
names={p.name for p in A.iterdir()if p.is_file()};assert names=={p.name for p in(W/'m136-build9').iterdir()if p.is_file()}=={p.name for p in(W/'m136-offline9').iterdir()if p.is_file()};files=[]
for name in sorted(names):
 b=(A/name).read_bytes();assert b==(W/'m136-build9'/name).read_bytes()==(W/'m136-offline9'/name).read_bytes();files.append(dict(file=name,bytes=len(b),sha256=sha(A/name)))
K=R/'web/platform/knowledge'/(ID+'.json');assert K.read_bytes()==(W/'m136-offline-knowledge9/web/platform/knowledge'/(ID+'.json')).read_bytes();write(D/'offline-every-file.json',dict(modelSha256=mh,allAssetFilesExactlyEqualTwoEmptyBuilds=True,fileCount=len(files),knowledgeByteEqualOffline=True,knowledgeSha256=sha(K),files=files))
parts=[]
for part in M['parts']:
 g=next(g for g in scene['geometry']if g['name']==part['name']);v=np.asarray(g['vertices']).reshape(-1,3);matrix=np.asarray(next(x for x in scene['variants']['original']if x['id']==g['id'])['matrixWorld']).reshape(4,4).T;v=(np.c_[v,np.ones(len(v))]@matrix.T)[:,:3];index=np.arange(len(v))if g['index']is None else np.asarray(g['index']);mesh=trimesh.Trimesh(vertices=v,faces=index.reshape(-1,3),process=True);assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>1e-9,part['name'];parts.append(dict(name=part['name'],watertight=True,windingConsistent=True,positiveVolumeMm3=float(mesh.volume)))
write(D/'generated-solids-audit.json',dict(modelSha256=mh,method='Independent actualexported geometry and worldmatrices. Equalpositions merged only, no face repair/capping/degen deletion. Generatedestimates only; no nativeCAD, occupancy/physicalfit claim.',parts=parts))
_,binding=archive_scene(W/'m136-scenes9',D/'portable-render-inputs.tar.gz',{'README.txt':b'Actual complete M136 manufacturer factory:173meshes/36textureobjects, all literal geometry/normals/UV/materials/variants/expanded and true wholefocuscamera. All four functional loosepieces retained. Only sourcepaths normalized. Replay blender --background --threads 2 --python tools/render-m5-m136-20261130.py -- --input EXTRACT --output NEW --size 640 --samples 12. CPUonly, no browserGPU/guest/fit.\n'});focus=next(x for x in qa['fullSceneFocus']if x['progress']==1);assert scene['viewerFocusCamera']==focus['camera'];assert len(focus['meshWorldMatrices'])==173
for key in ['gold','purple-clear']:
 for o,c in zip(scene['variants']['original'],scene['variants'][key]):
  if not o['shell']:assert o['material']==c['material']
write(D/'portable-render-binding.json',dict(modelSha256=mh,actualMeshCount=173,preparedPngCount=36,allRenderValuesLiteral=True,completeRenderKeys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'],onlyPathNormalization=['sourceFile basename','sourceModelFile basename'],**binding))
cpu=json.loads((W/'m136-cpu9/render-receipt.json').read_text())['models'][0];assert cpu['modelSha256']==mh and len(cpu['renders'])==22;frames=[]
for name in cpu['renders']:
 src=W/'m136-cpu9'/name;dst=D/'cpu'/name;dst.parent.mkdir(exist_ok=True);shutil.copyfile(src,dst);frames.append(dict(file='cpu/'+name,bytes=src.stat().st_size,sha256=sha(src),dimensions=list(Image.open(src).size)))
tools=['prepare-m5-m136-20261130.py','prepare-m5-m136-knowledge-20261130.py','rebuild-m5-m136-20261130.py','generated_accessory_surfaces.py','accessory_expansion_asset.py','check-m5-m136-20261130.py','verify-m5-m136-20261130.mjs','export-accessory-review.mjs','prepare-m5-m136-render-20261130.py','render-accessory-review.py','render-m5-m136-20261130.py','retain-m5-m136-20261130.py','replay-m5-m136-negative-20261130.mjs'];write(D/'cpu-review.json',dict(modelSha256=mh,freshCurrentCpuFrames=22,frames=frames,actualMeshCount=173,cpu='Blender4.3.2/CyclesCPU640px/12samples/2threads',unknownFont='Deterministic projectbitmap, no canvasfont used',toolHashes={'tools/'+t:sha(R/'tools'/t)for t in tools},factorySha256=sha(R/'web/platform/manufacturer-model.js'),parentEyeAccepted=False,browserGPU=False,newGuestExecution=False,physicalFit=False,scope='Ownsource bounded partialvisual incl allfourfunctionalpieces. Fullviews/allcloseviews/focus use fullactualscene; camera closecropdoesnotremove othermeshes. No enabledconnections.'))
for crop,name,n in[([210,177,244,211],'own-front-head.png',7),([224,185,251,212],'own-rear-head.png',8),([475,281,480,284],'own-loose-screw-gray-lowres.png',0)]:
 im=Image.open(A/f'reference-photo-{n}.webp').convert('RGBA').crop(crop);Image.frombytes('RGBA',im.size,im.tobytes()).save(D/name)
items=[('own '+str(n),A/f'reference-photo-{n}.webp')for n in[0,3,4,5,6,7,8]]+[(x,D/x)for x in['own-front-head.png','own-rear-head.png','own-loose-screw-gray-lowres.png']]+[(pathlib.Path(x['file']).stem.replace(ID+'-',''),D/x['file'])for x in frames];cw,ch=320,350;contact=Image.new('RGB',(cw*4,ch*((len(items)+3)//4)),'#f1f1eb');draw=ImageDraw.Draw(contact)
for i,(name,path)in enumerate(items):
 x=i%4*cw;y=i//4*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+28+(312-im.height)//2));draw.text((x+4,y+6),name[:43],fill='#222222')
contact.save(D/'source-cpu-contact.jpg',quality=95,subsampling=0)
N=D/'retained-source-corrections'
for kind,folder,model,result in [('rounded-package-face-boundary','m136-scenes-negative1','m136-negative1-assets','m136-qa2/'+ID+'-support-negative.json'),('hidden-jack-photo-area-blocked-unknown','m136-scenes-negative2','m136-negative2-assets','m136-qa3/'+ID+'-focus-negative.json')]:
 oldM=W/model/'model.json';negative=json.loads((W/result).read_text());assert sha(oldM)==negative['modelSha256'];s,b=archive_scene(W/folder,N/(kind+'.tar.gz'),{'model.json':oldM.read_bytes(),'negative.json':(W/result).read_bytes(),'README.txt':('Realfailed earlier fullscene; '+kind+'. No failure changed to a pass. Strict literalarray replay tool included in source tools, no hiddenmesh/tolerance changes.\n').encode()});assert s['modelSha256']==sha(oldM);write(N/(kind+'-binding.json'),dict(currentModelSha256=mh,preliminaryModelSha256=sha(oldM),earlierActualMeshes=len(s['geometry']),allArraysAndPreparedPixelsRetained=True,**b))
# Visual rejection is separate from strict failures: the earlier screwdepth/profile passed
# rays but differed from the actually visible shelf/ribs. Retain its realCPU and scene.
oldM=W/'m136-negative3-assets/model.json';s,b=archive_scene(W/'m136-scenes5',N/'earlier-terminal-profile-visual-correction.tar.gz',{'model.json':oldM.read_bytes(),'source-bound-frame.png':(W/'m136-cpu5'/(ID+'-loose-terminals.png')).read_bytes(),'README.txt':b'Actual earlier complete scene and CPU. Earlier genericwedge/too deep silverfloor differed from ownposter high rearrail/low front shelf/two diagonalribs; replaced with ownprofile and tiny own5x3px gray impression only. This was a visual rejection, not invented failing strictassertion; hiddenclamp/drive remainunresolved. Earlier unsupportedmetal gaps corrected to actual generatedcarrier support; current56 strictcontactcarrier rays separately verify.\n'});assert s['modelSha256']==sha(oldM);write(N/'earlier-terminal-profile-visual-correction-binding.json',dict(currentModelSha256=mh,preliminaryModelSha256=sha(oldM),earlierActualMeshes=len(s['geometry']),allArraysAndPreparedPixelsRetained=True,earlierStrictPassed=True,visualRejected=True,**b))
write(D/'software.json',dict(numpy=np.__version__,trimesh=trimesh.__version__,Pillow=importlib.metadata.version('pillow'),cadquery=importlib.metadata.version('cadquery'),blender='4.3.2',threads=2,samples=12))
write(D/'review-status.json',dict(id=ID,sku='M136',sourceProposal='048',suggestedDelivery='054 or later as coordinated',status='source-ready-pending-parent-eye-and-five-item-integration',newCatalogSku=True,processedCredit=0,parentEyeAccepted=False,modelSha256=mh,knowledgeSha256=sha(K),partial=True,fullIncludedProductModeled=False,enabledConnections=0,allFunctionalIncludedResourcesRepresented=4,completeness=M['completeness'],checks=dict(strictSchemaOwnSources=14,actualCompleteMeshes=173,ownVisibleTargetAndCloserForeign=105,strictSourceFaceSamples=5048,strictContactCarrierSupportRays=56,wholeViewerUnknown=9,offlineAssetFiles=len(files),watertightGeneratedParts=len(parts),freshCpuFrames=22),browserGPU=False,guestExecution=False,physicalFit=False));print('M136retained',mh,'files',len(files),'173meshes/36textures/CPU22')
