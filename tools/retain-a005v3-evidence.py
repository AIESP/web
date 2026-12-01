#!/usr/bin/env python3
"""Bind current A005-V3 complete78mesh CPU/portable and two allbyte offline builds."""
import argparse,datetime,gzip,hashlib,io,json,pathlib,platform,shutil,tarfile
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args();W=a.work;R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-calculator3-a005-v3';A=R/'web/platform/assets'/ID;O=R/'docs/platform/evidence'/ID/'final';O.mkdir(parents=True,exist_ok=True);current=sha(A/'model.json');files=[]
assert sorted(x.name for x in A.iterdir()if x.is_file())==sorted(x.name for x in(W/'a005-final-empty1').iterdir()if x.is_file())==sorted(x.name for x in(W/'a005-final-empty2').iterdir()if x.is_file())
for f in sorted(A.iterdir()):
 if not f.is_file():continue
 assert f.read_bytes()==(W/'a005-final-empty1'/f.name).read_bytes()==(W/'a005-final-empty2'/f.name).read_bytes(),f.name;files.append(dict(file=f.name,bytes=f.stat().st_size,sha256=sha(f)))
write(O/'offline-rebuild.json',dict(modelSha256=current,independentEmptyBuilds=2,fileCount=len(files),allFilesByteIdentical=True,files=files,method='Tenretainedsourceinputs+fixedplan/ownproducer/unmodifiedhelper/frozendependencies. Everyfile bytecomparedincludingmodel/geometry/20caps/paper/UNKNOWNbitmaps. No network.'))
for source,name in[(W/'a005-final6-actual.json','actual-three.json'),(W/'a005-final6-solids.json','generated-solids.json'),(W/'a005-final6-photos.json','photo-support.json')]:assert json.loads(source.read_text())['modelSha256']==current;shutil.copyfile(source,O/name)
F=W/'a005-final6-scene';s=json.loads((F/f'{ID}.json').read_text());assert s['modelSha256']==current and len(s['geometry'])==78 and len(s['textures'])==24
for state in list(s['variants'].values())+[s['expanded']]:assert len(state)==78 and len({x['id']for x in state})==78 and all(x['visible']for x in state)
receipt=json.loads((W/'a005-final6-cpu/render-receipt.json').read_text());assert receipt['models'][0]['modelSha256']==current and len(receipt['models'][0]['renders'])==28;shutil.copyfile(W/'a005-final6-cpu/render-receipt.json',O/'original-cpu-receipt.json');cpu=O/'cpu';cpu.mkdir(exist_ok=True);records=[]
for name in receipt['models'][0]['renders']:
 source=W/'a005-final6-cpu'/name;shutil.copyfile(source,cpu/name);records.append(dict(file='cpu/'+name,bytes=source.stat().st_size,sha256=sha(source),size=list(Image.open(source).size)))
for page in ['a','b']:shutil.copyfile(W/f'a005-final6-source-cpu-contact-{page}.jpg',O/f'source-cpu-contact-{page}.jpg')
def norm(x):
 if isinstance(x,dict):return{k:(pathlib.Path(v).name if k in['sourceFile','sourceModelFile']else norm(v))for k,v in x.items()}
 if isinstance(x,list):return[norm(v)for v in x]
 return x
packed=norm(s);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera','viewerFocusProvenance'];assert all(norm(s[k])==packed[k]for k in keys);entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for t in s['textures']:entries['textures/'+t['id']+'.png']=(F/'textures'/f"{t['id']}.png").read_bytes()
entries['README.txt']=("Actual A005-V3 complete78mesh loaderexport, allgeometry/UV/normals/materials/matrices/original/gold/purple/expanded/focus/bounds/camera retainedliterally. Onlylocal sourceFile/sourceModelFile basenamesnormalized. All24preparedPNGsbyteexact. No network/prepare/originalsourcefile required.\nReplay: blender --background --threads 2 --python tools/render-a005v3-calculator3-detail.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views viewer-unknown-expanded\nAll28currentCPUviews oneactualinvocation, currentmodelhash. Case+keys declarednonzeromotions; observedboard/2switches/UNKNOWNstatic, no hiddenblockers. 53raw+oneactualPCBclosedpositive, allactualopaquephotosupportchecked.\nPARTIAL:1observedcarrier, realhiddenboardcount/MCUpose/remaining18switchpositionsunknown. NONPHYSICALcage/tag showsunknownspace, notactualboardcount/thickness. Own22femaleprojection2.1+/-0.5mm liesoutside10.6arrow, fullassemblyboundsseparate. OwnM5STACKrelief estimatedfromlowcontrastpixelshadow, threshold190/5x5close/sourcecontourselftouchregularized, notmanufacturingCAD.\nOwnbackpaperuniqueQR/shortserialremovedonlyinsidepaper; IDREDACTEDisprivacyUI notmanufacturerprinting/virtualidentity. Noactualuniqueidentityinstantiated. Allanchorsdisabled, no guestkeys/MCU/I2C/firmwareIAPexecution, no physicalfit/GPUacceptance. CPUCycleslighting1.8x/basecanvasDejaVufontsubstitution differsbrowserGPU/photometry.\n").encode();buf=io.BytesIO()
with tarfile.open(fileobj=buf,mode='w')as tar:
 seen={}
 for name,data in sorted(entries.items()):
  t=tarfile.TarInfo(name);t.mtime=0;t.mode=0o644;h=hashlib.sha256(data).hexdigest()
  if name.endswith('.png')and h in seen:t.type=tarfile.LNKTYPE;t.linkname=seen[h];tar.addfile(t)
  else:t.size=len(data);tar.addfile(t,io.BytesIO(data));seen[h]=name
archive=O/'portable-render-inputs.tar.gz';archive.write_bytes(gzip.compress(buf.getvalue(),mtime=0,compresslevel=6))
with tarfile.open(archive,'r:gz')as tar:
 for name,data in entries.items():assert tar.extractfile(name).read()==data
write(O/'portable-binding.json',dict(modelSha256=current,archiveFile=archive.name,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive),renderKeys=keys,pathNormalizationOnly=['sourceFilebasename','sourceModelFilebasename'],everyCompleteRenderValueRetained=True,actualMeshes=78,preparedPngCount=24,entryHashes={n:hashlib.sha256(d).hexdigest()for n,d in entries.items()}))
write(O/'cpu-review.json',dict(modelSha256=current,originalCpuReceiptSha256=sha(O/'original-cpu-receipt.json'),actualCurrentCompleteGeometryViews=28,actualRenderPass='Oneactual28viewinvocation, originalreceiptretained. NoindividualrenderUTCinstrumentationorfreshUTCclaim.',allMeshesPresentInEveryVariant=True,retainedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),files=records,producerSha256=sha(R/'tools/rebuild-a005v3-calculator3.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-a005v3-calculator3-detail.py'),python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,blender='4.3.2CyclesCPU2threads',lighting='Basearealights*1.8forownblackglyphreview, notphotometriccalibration.',font='PCBUNKNOWNcanvasDejaVuSansMono-Boldsubstitution, ownnonphysicaltagfixedbitmap.',browserGPU=False,guestExecution=False,physicalFit=False,sameViewPhotoFit='Uncalibrated sourcecomparison, notindependent1:1'))
N=O.parent/'negative';N.mkdir(exist_ok=True);negative=[]
for source in [W/'a005-draft2-export-negative.log',W/'a005-draft3-inspection-negative.log',W/'a005-final-cpu.log']:
 raw=source.read_bytes();body=raw.decode().replace(str(W),'WORK').replace(str(R),'REPO');dest=N/source.name;dest.write_text(body);negative.append(dict(file=dest.name,originalSha256=hashlib.sha256(raw).hexdigest(),retainedSha256=sha(dest),redaction='OnlyabsoluteREPO/WORKprefixesnormalized, actualassertionsunchanged.'))
for folder,view in [('a005-draft4-quickcpu','chin-logo'),('a005-final-cpu','chin-logo')]:
 source=W/folder/f'{ID}-{view}.png';dest=N/(folder+'-'+view+'.png');shutil.copyfile(source,dest);negative.append(dict(file=dest.name,sha256=sha(dest),scope='Historicalsource-lowcontrastreliefnegative, notcurrentfinalCPU.',modelSha256=json.loads((W/('a005-draft4-scene'if'draft4'in folder else'a005-final-scene')/f'{ID}.json').read_text())['modelSha256']))
# Preserve actual historical model/geometry inputs; old producerbodies are not claimed reconstructible.
negativeEntries={}
for label,folder in [('draft2','a005-draft2'),('draft3','a005-draft3'),('draft4','a005-draft4'),('draft5','a005-draft5')]:
 for name in ['model.json','geometry.bin','source-registration.json']:
  source=W/folder/name;negativeEntries[label+'/'+name]=source.read_bytes()
nb=io.BytesIO()
with tarfile.open(fileobj=nb,mode='w')as tar:
 for name,data in sorted(negativeEntries.items()):
  info=tarfile.TarInfo(name);info.mtime=0;info.mode=0o644;info.size=len(data);tar.addfile(info,io.BytesIO(data))
na=N/'historical-model-inputs.tar.gz';na.write_bytes(gzip.compress(nb.getvalue(),mtime=0,compresslevel=6));write(N/'historical-input-binding.json',dict(archiveFile=na.name,archiveBytes=na.stat().st_size,archiveSha256=sha(na),entries={n:dict(bytes=len(d),sha256=hashlib.sha256(d).hexdigest())for n,d in negativeEntries.items()},scope='Actualhistoricalinputbyteskept, oldproducerbodiesnotretainedandnotclaimedbyte-reproducible. Draft2loaderrejected,draft3inspectionrejected,draft4/5logoCPUnegative. CurrentfinalCPU/portableareseparate.'))
write(N/'outcomes.json',dict(records=negative,scope='Actualhistoricalfailures/negativeCPU, notcurrentproof.',corrections=['Draft2physicalphotoexclusioncrossedouterface, actualloaderInvalidplateholes; changedfiniteouterdifference/notchwithoutchangingphysicalholes.', 'Draft3threezerooffsetinspectiongroupsrejectedbyactualcore; removedzerogroups, onlycase+keysdeclarednonzeromotions, no sharedcorechanges.', 'Draft4threshold185fragmentedlogo; draft5threshold190stilldroppedselftouchAanddisconnectedT. Finalusesownsource190/5x5shadowjoin/source2Dcontourbuffer0 andnotesdepthuncertainty, notrawmeshrepair.', 'FirstcurrentCPUattemptlackedviewer-focusvariant, actualKeyError; finalcompleteCPUafterbindingsupplement, nofailedattemptcalled28fresh.']))
print(json.dumps(dict(modelSha256=current,offlineFiles=len(files),actualCurrentViews=28,portableBytes=archive.stat().st_size,portableSha256=sha(archive))))
