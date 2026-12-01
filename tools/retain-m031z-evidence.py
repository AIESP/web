#!/usr/bin/env python3
"""Retain current complete scene, actual CPU and byte-exact offline M031-Z closure."""
import argparse,datetime,gzip,hashlib,io,json,pathlib,platform,shutil,tarfile
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);args=p.parse_args();W=args.work;R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-comx-zigbee-m031-z';A=R/'web/platform/assets'/ID;O=R/'docs/platform/evidence'/ID/'final';O.mkdir(parents=True,exist_ok=True);cpu=O/'cpu';cpu.mkdir(exist_ok=True);current=sha(A/'model.json')
offline=json.loads((W/'m031z-final4-offline.json').read_text());assert offline['modelSha256']==current and offline['allFilesByteIdentical']
for row in offline['files']:
 f=A/row['file'];assert f.stat().st_size==row['bytes']and sha(f)==row['sha256']
shutil.copy2(W/'m031z-final4-offline.json',O/'offline-rebuild.json')
for source,name in[(W/'m031z-final4-actual.json','actual-three.json'),(W/'m031z-final4-solids.json','generated-solids.json'),(W/'m031z-final4-photos.json','photo-support.json')]:
 assert json.loads(source.read_text())['modelSha256']==current;shutil.copy2(source,O/name)
F=W/'m031z-final4-scene';s=json.loads((F/f'{ID}.json').read_text());assert s['modelSha256']==current and len(s['geometry'])==106 and len(s['textures'])==16
for state in list(s['variants'].values())+[s['expanded']]:assert len(state)==106 and len({x['id']for x in state})==106 and all(x['visible']for x in state)
receipt=json.loads((W/'m031z-final4-cpu/render-receipt.json').read_text());assert receipt['models'][0]['modelSha256']==current and len(receipt['models'][0]['renders'])==28;shutil.copy2(W/'m031z-final4-cpu/render-receipt.json',O/'original-cpu-receipt.json');records=[]
for name in receipt['models'][0]['renders']:
 f=W/'m031z-final4-cpu'/name;shutil.copy2(f,cpu/name);records.append(dict(file='cpu/'+name,bytes=f.stat().st_size,sha256=sha(f),size=list(Image.open(f).size)))
def norm(x):
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in['sourceFile','sourceModelFile']else norm(v))for k,v in x.items()}
 if isinstance(x,list):return[norm(v)for v in x]
 return x
packed=norm(s);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert all(norm(s[k])==packed[k]for k in keys)
entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for t in s['textures']:entries['textures/'+t['id']+'.png']=(F/'textures'/f"{t['id']}.png").read_bytes()
entries['README.txt']=('ActualcompleteM031-Z106mesh output; allgeometry/UV/normals/materials/matrices/variants/expanded/UNKNOWNfocus/bounds/camera retainedliterally. OnlysourceFile/sourceModelFile basenamesnormalized. All16preparedPNG byteexact, no network/prepare/originalsourcefile needed.\nReplay: blender --background --threads 2 --python tools/render-m031z-comx-zigbee-detail.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views viewer-unknown-expanded,white-source-original,green-source-expanded,dc-original\nPARTIAL: own3observedcarrier/frame/30male-female/two6DIP/DC/SMA/IPEXvisiblecoax/sidepaper/separatefunctionalantenna. HiddenCC2630package/layout/actualtotalboardcount/RFcontacts/remainingcoaxrouteunknown. NonphysicalUNKNOWNspace not a measured hidden board. Allanchorsdisabled; noCC2630/hostguest/RFnetwork/physicalfit/GPU acceptance.\nCase54x54x13.2 dimensions scope differs full178.65x63x17 inspectionkit envelope and antenna108+/-10photoestimate. ActualCADsurveyobject98f478 isGitTREE, notconfirmedGitcommit; earlier source-only mislabeledkey retainedhistorically and corrected in newnet only.\nIndependent BlenderCyclesCPU2threads; shader/transparency/lighting/font substitution differbrowserGPU.\n').encode()
def archive(path,items):
 buf=io.BytesIO()
 with tarfile.open(fileobj=buf,mode='w')as tar:
  seen={}
  for name,data in sorted(items.items()):
   z=tarfile.TarInfo(name);z.mtime=0;z.mode=0o644;h=hashlib.sha256(data).hexdigest()
   if h in seen:z.type=tarfile.LNKTYPE;z.linkname=seen[h];tar.addfile(z)
   else:z.size=len(data);tar.addfile(z,io.BytesIO(data));seen[h]=name
 path.write_bytes(gzip.compress(buf.getvalue(),mtime=0,compresslevel=6))
 with tarfile.open(path)as tar:
  for name,data in items.items():assert tar.extractfile(name).read()==data
 return dict(file=path.name,bytes=path.stat().st_size,sha256=sha(path),entries={n:dict(bytes=len(b),sha256=hashlib.sha256(b).hexdigest())for n,b in items.items()})
binding=archive(O/'portable-render-inputs.tar.gz',entries);binding.update(modelSha256=current,renderKeys=keys,pathNormalizationOnly=['sourceFilebasename','sourceModelFilebasename'],everyCompleteRenderValueRetained=True,actualMeshes=106,preparedPngCount=16);write(O/'portable-binding.json',binding)
write(O/'cpu-review.json',dict(modelSha256=current,originalCpuReceiptSha256=sha(O/'original-cpu-receipt.json'),actualCurrentCompleteGeometryViews=28,actualRenderPass='Oneactual28viewinvocation under final model hash. Prior provenance-only model also rerendered and separately bound, not reused as current CPU.',allMeshesPresentInEveryVariant=True,retainedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),files=records,producerSha256=sha(R/'tools/rebuild-m031z-comx-zigbee.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-m031z-comx-zigbee-detail.py'),python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,blender='4.3.2CyclesCPU2threads',lighting='BaseareaLights scaled by actual full resources envelope; notphotometric calibration.',font='PCBUNKNOWNcanvasDejaVuSansMonoBoldsubstitution; nonphysicaltag ownbitmap.',browserGPU=False,guestExecution=False,physicalFit=False,sameViewPhotoFit='Sourcecomparison, noindependentcalibrated1:1'))
N=O.parent/'negative';N.mkdir(exist_ok=True);logs=[]
for name in['m031z-draft1-export-negative.log','m031z-draft2-polygon-negative.log','m031z-final-cpu.log']:
 raw=(W/name).read_bytes();ret=raw.decode().replace(str(W),'WORK').replace(str(R),'REPO');(N/name).write_text(ret);logs.append(dict(file=name,originalSha256=hashlib.sha256(raw).hexdigest(),retainedSha256=sha(N/name),redaction='OnlyabsoluteREPO/WORKprefixesnormalized; numericerrors/traceunchanged.'))
# Actual failing producer outputs; old producer source bodies were not retained.
negativeInputs={}
for label,folder in[('draft1','m031z-draft1'),('draft2','m031z-draft2')]:
 for f in sorted((W/folder).iterdir()):
  if f.is_file():negativeInputs[label+'/'+f.name]=f.read_bytes()
for name in['model-plan.json','model.json','geometry.bin']:
 negativeInputs['pre-tree-correction/'+name]=(W/('m031z-pretree-correction-'+name)).read_bytes()
negativeInputs['pre-tree-correction/cad-investigation.json']=(W/'m031z-pretree-cad-investigation.json').read_bytes()
negativeInputs['focus-harness-original-actual.json']=(W/'m031z-focus-binding-negative-actual.json').read_bytes()
nb=archive(N/'historical-inputs.tar.gz',negativeInputs);nb['scope']='Actual failing complete model/source outputs and metadata-before-correction bytes retained. Historical producer source bodies not retained/not claimed byte-reconstructible. Initial focus render failed before viewer-focus variant; its original scene file bytes were not retained, full model geometry/input values remain in retained current render closure. Missing original scene bytes are not fabricated.';write(N/'historical-input-binding.json',nb)
oldReceipt=json.loads((W/'m031z-final2-cpu/render-receipt.json').read_text());same=[]
for name in oldReceipt['models'][0]['renders']:
 old=W/'m031z-final2-cpu'/name;new=cpu/name;assert Image.open(old).convert('RGBA').tobytes()==Image.open(new).convert('RGBA').tobytes();same.append(dict(file=name,oldPngSha256=sha(old),currentPngSha256=sha(new),decodedRgbaByteEqual=True,pngByteEqual=old.read_bytes()==new.read_bytes()))
shutil.copy2(W/'m031z-final2-cpu/render-receipt.json',N/'pre-tree-original-cpu-receipt.json');write(N/'provenance-only-cpu-equality.json',dict(oldModelSha256=oldReceipt['models'][0]['modelSha256'],currentModelSha256=current,geometryBinLiteralUnchanged=True,oldActual28ViewInvocation=True,newActual28ViewInvocation=True,files=same,noOldCpuReusedAsCurrentEvidence=True))
write(N/'outcomes.json',dict(logs=logs,scope='Actual negative and superseded metadata records, no current acceptance credit.',corrections=['Draft1/2 actual loader rejected source blue-arrow exclusion polygons exceeding1024points. Final uses explicit source contour simplify0.04mm +0.18mmguard; finitephoto support independently checked. No shared loader limit changed.','Initial focus evidence binder omitted blank mesh names fallback-to-parent and renderer lacked viewer-focus variant; actualKeyError retained. Harness fixed semanticname fallback; final full28 fresh renders use current complete scene.','Source-only CAD record called actualGit tree a commit. New unpublised net stores treeSha, keeps old source checkpoint bytes. Geometrybin byte-identical; fresh current CPU/producer bindings retained.']))
print(json.dumps(dict(modelSha256=current,offlineFiles=offline['fileCount'],actualCurrentViews=28,portableBytes=binding['bytes'],portableSha256=binding['sha256'],negativeArchiveBytes=nb['bytes'])))
