#!/usr/bin/env python3
"""Retain literal current review arrays, metadata-safe pixels and actual CPU frames."""
import argparse,copy,gzip,hashlib,io,json,pathlib,shutil,tarfile,datetime
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args();W=a.work;sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def portable(x):
 if isinstance(x,list):return[portable(v)for v in x]
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in ['sourceFile','sourceModelFile']else portable(v))for k,v in x.items()}
 return x
receipt=json.loads((W/'cpu-release/render-receipt.json').read_text());offline=json.loads((W/'offline-every-file-current.json').read_text());pixelProof=json.loads((W/'scenes-release/prepared-pixel-proof.json').read_text())
for id,sku in [('m5stack-gps-u032-v11','U032-V11'),('m5stack-unit-dlight-u136','U136')]:
 A=R/'web/platform/assets'/id;D=R/'docs/platform/evidence'/id/'legacy-b-20261130';D.mkdir(parents=True,exist_ok=True);modelHash=sha(A/'model.json');scene=json.loads((W/'scenes-release'/(id+'.json')).read_text());assert scene['modelSha256']==modelHash;cpu=next(x for x in receipt['models']if x['id']==id);assert cpu['modelSha256']==modelHash;assert len(cpu['renders'])==15
 actual=json.loads((W/'actual-three-final2'/(id+'-actual-three.json')).read_text());assert actual['modelSha256']==modelHash;shutil.copyfile(W/'actual-three-final2'/(id+'-actual-three.json'),D/'actual-three.json')
 prior=json.loads((W/'actual-three-release'/(id+'-actual-three.json')).read_text());assert prior['fullSceneFocus'][1]['camera']==actual['fullSceneFocus'][1]['camera'];assert prior['fullSceneFocus'][1]['meshWorldMatrices']==actual['fullSceneFocus'][1]['meshWorldMatrices'];assert len(scene['geometry'])==len(actual['fullSceneFocus'][1]['meshWorldMatrices'])
 for g,r in zip(scene['geometry'],actual['fullSceneFocus'][1]['meshWorldMatrices']):assert g['name']==r['name']
 for name in ['gold','purple-clear']:
  for orig,variant in zip(scene['variants']['original'],scene['variants'][name]):
   if not orig['shell']:assert orig['material']==variant['material']
 rebuild=next(x for x in offline if x['id']==id);assert next(x for x in rebuild['files']if x['file']=='model.json')['sha256']==modelHash;write(D/'offline-every-file.json',rebuild)
 for file in [id+'-native-check.json',id+'-native-map.json.gz']:
  src=W/'native-final'/file;shutil.copyfile(src,D/file)
 packed=portable(scene);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert {k:portable(scene[k])for k in keys}=={k:packed[k]for k in keys}
 entries={id+'.json':json.dumps(packed,separators=(',',':')).encode()}
 for texture in scene['textures']:
  name='textures/'+texture['id']+'.png';entries[name]=(W/'scenes-release'/name).read_bytes()
 entries['README.txt']=('Complete actual '+('custom GPS'if sku=='U032-V11'else'manufacturer')+' factory output; all arrays/materials/UV/world matrices/variants and every used preparedPNG literal. Only local source paths normalized.\nReplay: blender --background --threads 2 --python tools/render-m5-legacy-b-review-20261130.py -- --input EXTRACTED --output NEW --size 640 --samples 12\nBlender CPU shading and font are disclosed approximations; no current browserGPU/guest/physical-fit acceptance.\n').encode()
 buf=io.BytesIO()
 with tarfile.open(fileobj=buf,mode='w')as tar:
  seen={}
  for name,data in sorted(entries.items()):
   info=tarfile.TarInfo(name);info.mode=0o644;info.mtime=0;h=hashlib.sha256(data).hexdigest()
   if name.endswith('.png')and h in seen:info.type=tarfile.LNKTYPE;info.linkname=seen[h];tar.addfile(info)
   else:info.size=len(data);tar.addfile(info,io.BytesIO(data));seen[h]=name
 archive=D/'portable-render-inputs.tar.gz';archive.write_bytes(gzip.compress(buf.getvalue(),compresslevel=6,mtime=0))
 with tarfile.open(archive,'r:gz')as tar:
  for name,data in entries.items():assert tar.extractfile(name).read()==data
 write(D/'portable-render-binding.json',dict(modelSha256=modelHash,archiveFile=archive.name,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),completeRenderKeys=keys,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],allRenderValuesLiteralEqual=True,preparedPngCount=len(scene['textures']),literalRenderPayloadSha256=hashlib.sha256(json.dumps({k:packed[k]for k in keys},separators=(',',':')).encode()).hexdigest(),entryHashes={n:hashlib.sha256(d).hexdigest()for n,d in entries.items()}))
 write(D/'prepared-pixel-proof.json',dict(method=pixelProof['method'],modelSha256=modelHash,files=[x for x in pixelProof['files']if x['file'].startswith('textures/'+id+'-')]))
 if sku=='U032-V11':
  negative=json.loads((W/'actual-three-first'/(id+'-support-negative.json')).read_text());old=json.loads((W/'scenes-first'/(id+'.json')).read_text());oldModel=W/'gps-build2/model.json';assert sha(oldModel)==negative['modelSha256']==old['modelSha256'];assert old['textures']==scene['textures'];assert old['geometry']==scene['geometry']
  shutil.copyfile(oldModel,D/'paper-boundary-negative-model.json');shutil.copyfile(W/'actual-three-first'/(id+'-support-negative.json'),D/'paper-boundary-negative.json');negativeScene=D/'paper-boundary-negative-full-scene.json.gz';negativeScene.write_bytes(gzip.compress(json.dumps(portable(old),separators=(',',':')).encode(),mtime=0))
  write(D/'paper-boundary-negative-binding.json',dict(preliminaryModelSha256=negative['modelSha256'],currentModelSha256=modelHash,preliminaryModelFile='paper-boundary-negative-model.json',fullSceneFile=negativeScene.name,fullSceneSha256=sha(negativeScene),fullActualGeometryLiteralEqualCurrent=True,allTextureRecordsLiteralEqualCurrent=True,preparedPixelsArchive='portable-render-inputs.tar.gz',allPreparedPixelsRetained=True,strictRayMisses=6,explanation='Six original paper boundary vertices remain strict ray non-hits. Independent closest native planar facets show sub-micrometre lateral rounding and the unchanged paper air gap; no tolerance was expanded, geometry shrunk or miss relabeled a hit. Negative arrays/model are the actual preliminary output, not the current producer snapshot.',currentGeometrySha256=sha(A/'geometry.bin')))
 if sku=='U136':write(D/'generated-solids-audit.json',dict(modelSha256=modelHash,method='Independent Trimesh actual exported vertices/world matrix; remove mathematical zero-area lathe-pole triangles for audit only, without changing production geometry. Optional source-solid occupancy unavailable because rtree was not installed; no such test is claimed.',parts=json.loads((W/'scenes-release/generated-solids-audit.json').read_text())))
 out=D/'cpu';out.mkdir(exist_ok=True);frames=[]
 for name in cpu['renders']:
  src=W/'cpu-release'/name;shutil.copyfile(src,out/name);frames.append(dict(file='cpu/'+name,bytes=src.stat().st_size,sha256=sha(src),dimensions=list(Image.open(src).size)))
 source=W/'public-source-legacy'/sku;front=source/('photo-1.webp'if sku=='U032-V11'else'photo-4.webp');back=source/('photo-17.webp'if sku=='U032-V11'else'photo-1.webp');fourth=source/('photo-4.webp'if sku=='U032-V11'else'photo-5.webp');crop=(378,506,426,554)if sku=='U032-V11'else(369,428,429,488);im=Image.open(back).convert('RGBA').crop(crop);Image.frombytes('RGBA',im.size,im.tobytes()).save(D/'own-head-source-detail.png')
 items=[('own front',front),('own back',back),('own head source crop',D/'own-head-source-detail.png'),('own connector'if sku=='U032-V11'else'own visible PCB',fourth)]+[(pathlib.Path(x['file']).stem.replace(id+'-',''),D/x['file'])for x in frames];cw,ch=320,350;contact=Image.new('RGB',(cw*4,ch*((len(items)+3)//4)),'#f3f3ee');draw=ImageDraw.Draw(contact)
 for i,(label,path)in enumerate(items):
  x=(i%4)*cw;y=(i//4)*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+28+(312-im.height)//2));draw.text((x+5,y+6),label[:43],fill='#222222')
 contact.save(D/'source-cpu-contact.jpg',quality=95,subsampling=0)
 tools=['rebuild-m5-legacy-b-review-20261130.py','verify-m5-legacy-b-review-20261130.mjs','verify-m5-legacy-b-native-20261130.py','export-accessory-review.mjs','export-m5-legacy-b-review-20261130.mjs','render-accessory-review.py','render-m5-legacy-b-review-20261130.py','prepare-m5-legacy-b-render-inputs-20261130.py','retain-m5-legacy-b-review-20261130.py']
 write(D/'cpu-review.json',dict(id=id,modelSha256=modelHash,geometrySha256=sha(A/'geometry.bin'),freshCurrentFrames=15,frames=frames,sourceHeadCropPixels=crop,contactSha256=sha(D/'source-cpu-contact.jpg'),toolHashes={'tools/'+t:sha(R/'tools'/t)for t in tools},cpu='Blender4.3.2 CyclesCPU,640px,12samples,2threads',font='DejaVuSansMono-Bold substitutes browser monospace',method='Actual complete production factory arrays/UV/materials/inspection; no hidden/replaced mesh. Whole viewer-focus has literal actual camera/all mesh matrices and camera outside all shell AABBs. Prior failed original-paper boundary ray results retained separately; tiny numeric boundary distances reported explicitly, not turned into ray hits.',preparedPixelsMethod='Inherited source metadata removed from prepared PNGs with all decodedRGBA bytes unchanged',parentEyeAccepted=False,browserGPU=False,newGuestExecution=False,physicalFit=False))
 print(id,'retained15freshCPU',archive.stat().st_size,'portable bytes')
