#!/usr/bin/env python3
"""Retain full currentpublicconsumer display-unit render values and CPU evidence."""
from pathlib import Path
import argparse,json,hashlib,tarfile,gzip,io,shutil,platform
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,ImageDraw,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=Path,required=True);p.add_argument('--slug',required=True);p.add_argument('--id',required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--frames',type=int,required=True);a=p.parse_args();R=Path(__file__).resolve().parents[1];A=R/'web/platform/assets'/a.id;scene=a.work/(a.slug+'-scene-current');cpu=a.work/(a.slug+'-cpu-current');D=a.output;D.mkdir(parents=True,exist_ok=True);m=json.loads((A/'model.json').read_text());h=sha(A/'model.json');raw=json.loads((scene/(a.id+'.json')).read_text());assert raw['modelSha256']==h and raw['unit']=='displayUnits';assert raw['physicalDimensionsMm']is None and raw['leadLengthMm']is None;assert raw['publicConsumerBaseline']==m['provenance']['publicConsumerBaseline'];
for name in ['generated-solids.json','offline-rebuild.json']:assert json.loads((D/name).read_text())['modelSha256']==h
q=json.loads((a.work/(a.slug+'-public-three-current.json')).read_text());assert q['modelSha256']==h and q['publicConsumerBaseline']==m['provenance']['publicConsumerBaseline'];write(D/'actual-public-three.json',q)
def norm(x):
 if isinstance(x,list):return[norm(v)for v in x]
 if isinstance(x,dict):return{k:(Path(v).name if k in['sourceFile','sourceModelFile']else norm(v))for k,v in x.items()}
 return x
keys=['geometry','textures','variants','expanded','boundsDisplayUnits','unit','scaleCalibration','publicConsumerBaseline','viewerFocusCamera','viewerFocusProvenance','physicalDimensionsMm','leadLengthMm'];packed=norm(raw);assert {k:norm(raw[k])for k in keys}=={k:packed[k]for k in keys};entries={a.id+'.json':json.dumps(packed,separators=(',',':')).encode()}
for t in raw['textures']:entries['textures/'+t['id']+'.png']=(scene/'textures'/(t['id']+'.png')).read_bytes()
entries['README.txt']=('Completeactual currentpubliccreateSceneProductModel scene in displayUnits, notphysicalmm. Everygeometry/UV/material/expanded/UNKNOWNfocus value preserved literally; only local sourcepaths normalized tobasenames. Replay withoutprepare/network: blender --background --threads 2 --python-exit-code 1 --python tools/render-a024c-psu-display-detail-20261130.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views viewer-unknown-expanded\nNo physicalscale/leadlength/fit/guestpower/browserGPU/1:1photogrammetry acceptance.\n').encode();buffer=io.BytesIO()
with tarfile.open(fileobj=buffer,mode='w')as t:
 seen={}
 for n,b in sorted(entries.items()):
  i=tarfile.TarInfo(n);i.mode=0o644;i.mtime=0;k=hashlib.sha256(b).hexdigest()
  if n.endswith('.png')and k in seen:i.type=tarfile.LNKTYPE;i.linkname=seen[k];t.addfile(i)
  else:i.size=len(b);t.addfile(i,io.BytesIO(b));seen[k]=n
arc=D/'portable-render-inputs.tar.gz';arc.write_bytes(gzip.compress(buffer.getvalue(),compresslevel=6,mtime=0))
with tarfile.open(arc)as t:
 for n,b in entries.items():assert t.extractfile(n).read()==b
write(D/'portable-render-binding.json',dict(modelSha256=h,unit='displayUnits',physicalDimensionsMm=None,leadLengthMm=None,archiveSha256=sha(arc),archiveBytes=arc.stat().st_size,completeRenderKeys=keys,literalRenderPayloadSha256=hashlib.sha256(json.dumps({k:packed[k]for k in keys},separators=(',',':')).encode()).hexdigest(),allRenderValuesLiteralEqual=True,preparedPngCount=len(raw['textures']),allGeometryMeshCount=len(raw['geometry']),pathNormalizationOnly=['sourceFilebasename','sourceModelFilebasename'],entryHashes={n:hashlib.sha256(b).hexdigest()for n,b in entries.items()}))
receipt=json.loads((cpu/'render-receipt.json').read_text());record=next(x for x in receipt['models']if x['id']==a.id);assert record['modelSha256']==h and record['unit']=='displayUnits';assert len(record['renders'])==a.frames;dest=D/'cpu';dest.mkdir(exist_ok=True);records=[]
for n in record['renders']:
 src=cpu/n;shutil.copyfile(src,dest/n);records.append(dict(file='cpu/'+n,sha256=sha(src),bytes=src.stat().st_size,dimensions=list(Image.open(src).size)))
write(D/'cpu-review.json',dict(modelSha256=h,unit='displayUnits',physicalDimensionsMm=None,leadLengthMm=None,completeCurrentFrames=a.frames,files=records,publicConsumerBaseline=m['provenance']['publicConsumerBaseline'],producerSha256=m['provenance']['reproducer']['sha256'],reproducerDependencies=m['provenance']['reproducer']['dependencies'],exporterFile='tools/export-psu-public-review-20261130.mjs',exporterSha256=sha(R/'tools/export-psu-public-review-20261130.mjs'),displayRendererFile='tools/render-display-review.py',displayRendererSha256=sha(R/'tools/render-display-review.py'),ownRendererFile='tools/render-a024c-psu-display-detail-20261130.py',ownRendererSha256=sha(R/'tools/render-a024c-psu-display-detail-20261130.py'),frozenPhysicalRendererSha256=sha(R/'tools/render-accessory-review.py'),viewerFocusAttachmentSha256=sha(R/'tools/attach-module053-viewer-focus-20261130.py'),commands=['node tools/export-psu-public-review-20261130.mjs --repo OWN --runtime-repo CURRENT_PUBLIC --output SCENE --ids '+a.id,'python tools/attach-module053-viewer-focus-20261130.py --scene SCENE/'+a.id+'.json --actual-three actual-public-three.json','python tools/render-display-review.py --prepare SCENE','blender --background --threads 2 --python-exit-code 1 --python tools/render-a024c-psu-display-detail-20261130.py -- --input SCENE --output CPU --size 640 --samples 12'],blender='4.3.2 CyclesCPU2threads',python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,font='DejaVuSansMono-Bold substituteonlyplatformUNKNOWN, no generatedproductprinting',coordinateConversion='One displayunit to .001 Blender sceneunits isarenderconvention, notphysicalmm',browserGPU=False,guestExecution=False,physicalFit=False,sameViewPhotoFit='Not1:1/calibrated; ownsourcefinitefeatures andapproximatevisibleexterior only'))
items=[(ref['view'],A/ref['file'])for ref in m['referencePhotos']]+[(Path(r['file']).stem.replace(a.id+'-',''),D/r['file'])for r in records];cw,ch=320,350;contact=Image.new('RGB',(1280,((len(items)+3)//4)*ch),'#eeeeed');draw=ImageDraw.Draw(contact)
for i,(name,path)in enumerate(items):
 x=i%4*cw;y=i//4*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+25+(312-im.height)//2));draw.text((x+5,y+5),name[:43],fill='#222')
contact.save(D/'source-cpu-contact.jpg',quality=94);print(json.dumps(dict(id=a.id,modelSha256=h,frames=a.frames,portableBytes=arc.stat().st_size,unit='displayUnits')))
