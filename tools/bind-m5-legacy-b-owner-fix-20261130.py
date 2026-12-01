#!/usr/bin/env python3
"""Bind unchanged customCPU and separately retained frozen-static ownership replay."""
import argparse,copy,gzip,hashlib,io,json,pathlib,shutil,subprocess,tarfile
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args();W=a.work;sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest();ID='m5stack-gps-u032-v11';D=R/'docs/platform/evidence'/ID/'legacy-b-20261130';F=D/'owner-fix-20261130';F.mkdir(exist_ok=True);A=R/'web/platform/assets'/ID;current=sha(A/'model.json');oldRevision='a379540ade420e8fcdfecc24ef40e5b5539eb7ba'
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
 for name,data in entries.items():
  with tarfile.open(path)as tar:assert tar.extractfile(name).read()==data
for name in['cpu-review.json','actual-three.json','portable-render-binding.json','portable-pixel-replay.json']:
 target=F/('previous-source-bound-'+name)
 if not target.exists():shutil.copyfile(D/name,target)
for file,name in[('web/platform/assets/'+ID+'/model.json','previous-source-bound-model.json'),('web/platform/gps-model.js','previous-source-bound-factory.txt')]:
 data=subprocess.check_output(['git','show',oldRevision+':'+file]);target=F/name
 if not target.exists():target.write_bytes(data)
 assert target.read_bytes()==data
oldArchive=F/'previous-source-bound-portable-render-inputs.tar.gz';data=subprocess.check_output(['git','show',oldRevision+':docs/platform/evidence/'+ID+'/legacy-b-20261130/portable-render-inputs.tar.gz'])
if not oldArchive.exists():oldArchive.write_bytes(data)
assert oldArchive.read_bytes()==data
oldModel=sha(F/'previous-source-bound-model.json');keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];equality=[]
for id in[ID,'m5stack-unit-dlight-u136']:
 before=json.loads((W/'scenes-release'/(id+'.json')).read_text());after=json.loads((W/'gps-owner-custom-scenes'/(id+'.json')).read_text());assert{key:before[key]for key in keys}=={key:after[key]for key in keys};pixels=[]
 for texture in before['textures']:
  name='textures/'+texture['id']+'.png';assert(W/'scenes-release'/name).read_bytes()==(W/'gps-owner-custom-scenes'/name).read_bytes();pixels.append(dict(file=name,sha256=sha(W/'gps-owner-custom-scenes'/name)))
 equality.append(dict(id=id,previousModelSha256=before['modelSha256'],currentModelSha256=after['modelSha256'],actualMeshCount=len(after['geometry']),renderKeys=keys,everyGeometryNormalUvMaterialVariantWorldMatrixExpandedCameraValueLiteralEqual=True,everyPreparedPngByteEqual=True,preparedPixels=pixels))
 if id==ID:
  with tarfile.open(oldArchive)as tar:
   retained=json.load(tar.extractfile(ID+'.json'));assert{key:retained[key]for key in keys}=={key:portable(before)[key]for key in keys}
   for texture in before['textures']:name='textures/'+texture['id']+'.png';assert tar.extractfile(name).read()==(W/'scenes-release'/name).read_bytes()
write(F/'custom-complete-scene-equivalence.json',dict(method='Fresh actualcustomGPS/currentU136 production factories exported after ownership fix; all complete original/gold/purple/expanded/focus rendering values compared recursively to the exact retained earlier source-bound scene. No name/count-only substitute acceptance.',checks=equality,previousModelFile='previous-source-bound-model.json',previousModelSha256=oldModel,previousFactoryFile='previous-source-bound-factory.txt',previousFactorySha256=sha(F/'previous-source-bound-factory.txt'),currentFactorySha256=sha(R/'web/platform/gps-model.js'),currentModelSha256=current,frameReuse='Root authorized original30 CPUframes after this exact payload/pixel proof; no new freshCPU claim for unchangedcustomchain. HistoricalGPU report/baseline/time/hash untouched.'))
shutil.copyfile(W/'gps-owner-fix-qa'/(ID+'-actual-three.json'),D/'actual-three.json')
for name in[ID+'-native-check.json',ID+'-native-map.json.gz']:shutil.copyfile(W/'gps-owner-native'/name,D/name)
before=json.loads((D/'offline-every-file.json').read_text());files=[]
names={p.name for p in A.iterdir()if p.is_file()};assert names=={p.name for p in(W/'gps-owner-fix1').iterdir()if p.is_file()}=={p.name for p in(W/'gps-owner-offline2').iterdir()if p.is_file()}
for name in sorted(names):
 data=(A/name).read_bytes();assert data==(W/'gps-owner-fix1'/name).read_bytes()==(W/'gps-owner-offline2'/name).read_bytes();files.append(dict(file=name,bytes=len(data),sha256=sha(A/name)))
before['files']=files;before['modelSha256']=current;before['method']='Two fresh empty offline GPS ownership-fix rebuilds; every asset byte plus unchangedKB equal currentsource. Nativebuffer/labels/sourcecrop remain identical.';write(D/'offline-every-file.json',before)
negative=json.loads((D/'paper-boundary-negative-binding.json').read_text());negative['currentModelSha256']=current;write(D/'paper-boundary-negative-binding.json',negative)
scene=json.loads((W/'gps-owner-custom-scenes'/(ID+'.json')).read_text());packed=portable(scene);entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for texture in scene['textures']:name='textures/'+texture['id']+'.png';entries[name]=(W/'gps-owner-custom-scenes'/name).read_bytes()
entries['README.txt']=b'Complete actual customGPS output; all rendering values and prepared pixels literally unchanged after ownership-only fix. Currentmodel identity updated. Replay with tools/render-m5-legacy-b-review-20261130.py; whole viewerfocus contains every real mesh, no isolate. CurrentbrowserGPU/guest/fit unverified.\n';archive=D/'portable-render-inputs.tar.gz';pack(archive,entries);binding=json.loads((D/'portable-render-binding.json').read_text());binding.update(modelSha256=current,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),entryHashes={n:hashlib.sha256(b).hexdigest()for n,b in entries.items()});write(D/'portable-render-binding.json',binding)
cpu=json.loads((F/'previous-source-bound-cpu-review.json').read_text());assert cpu['modelSha256']==oldModel;cpu.pop('freshCurrentFrames',None);cpu.update(modelSha256=current,verifiedUnchangedCustomSceneFrameReuse=15,newCurrentCustomCpuFrames=0,previousSourceFrameBinding='owner-fix-20261130/previous-source-bound-cpu-review.json',previousSourceFrameBindingSha256=sha(F/'previous-source-bound-cpu-review.json'),equivalenceProof='owner-fix-20261130/custom-complete-scene-equivalence.json',equivalenceProofSha256=sha(F/'custom-complete-scene-equivalence.json'),parentEyeAccepted=True,parentEyeReview='Original15 exactcustomCPU views were actually reviewed. Parent authorized reuse only after whole actual geometry/material/UV/normals/eachvariant/expanded/focuscamera/allPNG identity; unchangedpixels retain that visualreview. Generic staticpreview is separately limited and never inherits this acceptance.');cpu['toolHashes']['web/platform/gps-model.js']=sha(R/'web/platform/gps-model.js');write(D/'cpu-review.json',cpu)
shutil.copyfile(W/'gps-owner-p8-replay/frozen-p8-loader-inputs.json',F/'frozen-p8-loader-inputs.json');closure=W/'gps-owner-p8-replay';runtime={str(p.relative_to(closure/'public')):p.read_bytes()for p in(closure/'public/platform').rglob('*.js')if'assets'not in p.parts}
for name in['check-preview-assets.mjs','site-source-paths.mjs']:runtime['scripts/'+name]=(closure/'scripts'/name).read_bytes()
pack(F/'frozen-p8-loader-inputs.tar.gz',runtime)
source=W.parent/'p8-draft052-static-loader-diagnostic.json';shutil.copyfile(source,F/'retained-pre-fix-static-negative.json');write(F/'retained-negative-binding.json',dict(file='retained-pre-fix-static-negative.json',sha256=sha(source),sourceModelSha256=oldModel,actualGPSInspectionError='Invalid model inspection part ownership',method='Rootactual ten-model static-loader negative, preservedbyte-for-byte. New twoSKU replay passes separately; original failure not relabeled.'))
for id in[ID,'m5stack-unit-dlight-u136']:
 target=R/'docs/platform/evidence'/id/'legacy-b-20261130/frozen-static-owner-check.json';shutil.copyfile(W/'gps-owner-generic-qa'/(id+'-actual-three.json'),target)
write(F/'owner-fix-binding.json',dict(scope='Only exactGPS metadata nativeowners plus ownedcustomfactory actualcompanion registration. No sharedmanufacturer/Three/renderer/behavior change.',modelSha256=current,geometrySha256=sha(A/'geometry.bin'),factorySha256=sha(R/'web/platform/gps-model.js'),recipeSha256=sha(A/'legacy-b-recipe.json'),customSceneUnchanged=True,customMeshes=21,genericStaticMeshes=5,consumer='Public scene-view is integrated separately by coordinator to dispatch exactGPS to existingcustomfactory; generic5mesh path is a limited barecase/UNKNOWN fallback, not completeappearance.',genericInspectionError=None,u136InspectionError=None,browserGPU=False,newGuestExecution=False,sharedLoaderOrErrorAllowlistChanged=False))
print('GPS ownerfix bindings/portable/native/everybyte/currentCPUreuse retained',current)
