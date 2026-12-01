#!/usr/bin/env python3
"""Retain the complete current M149 scene, actual CPU run and offline checks."""
import argparse,gzip,hashlib,io,json,pathlib,shutil,tarfile,platform
import numpy as np,cv2,trimesh,cadquery,shapely
from PIL import Image,ImageDraw,__version__ as pillowVersion
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--work',type=pathlib.Path,required=True);a=p.parse_args()
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-lora1262-m149';asset=R/'web/platform/assets'/ID;out=R/'docs/platform/evidence'/ID/'final';out.mkdir(parents=True,exist_ok=True)
scene=a.work/'scene-stage8';raw=json.loads((scene/(ID+'.json')).read_text());meta=json.loads((asset/'model.json').read_text());current=sha(asset/'model.json');assert raw['modelSha256']==current
assert meta['provenance']['reproducer']['sha256']==sha(R/'tools/rebuild-stack058-m149.py')
offline=[]
for tag in ['a','b']:
    record=json.loads((a.work/f'offline-stage8-{tag}.json').read_text());assert record['modelSha256']==current and record['allBytesEqual']
    for row in record['files']:
        f=asset/row['file'];assert f.stat().st_size==row['bytes'] and sha(f)==row['sha256'];assert (a.work/f'offline-stage8-{tag}'/row['file']).read_bytes()==f.read_bytes()
    offline.append(record)
write(out/'offline-rebuild.json',dict(modelSha256=current,actualEmptyDirectoryBuilds=2,records=offline))
for name,src in [('actual-three.json','actual-three-stage8.json'),('generated-solids.json','solids-stage8.json'),('expanded-selector-inspection.json','expanded-selectors-stage8.json')]:
    f=a.work/src;record=json.loads(f.read_text());assert record.get('modelSha256',record.get('current',{}).get('modelSha256'))==current;shutil.copyfile(f,out/name)
def portable(value):
    if isinstance(value,list):return[portable(v)for v in value]
    if isinstance(value,dict):return{k:(pathlib.Path(v).name if k in ['sourceFile','sourceModelFile'] else portable(v))for k,v in value.items()}
    return value
packed=portable(raw);keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCameras','viewerFocusProvenance'];assert {k:portable(raw[k])for k in keys}=={k:packed[k]for k in keys}
payload=json.dumps({k:packed[k]for k in keys},separators=(',',':')).encode();entries={ID+'.json':json.dumps(packed,separators=(',',':')).encode()}
for texture in raw['textures']:
    name='textures/'+texture['id']+'.png';entries[name]=(scene/name).read_bytes()
entries['README.txt']=("Complete actual M149 manufacturer loader scene: all100 meshes, literal UV/material/world matrices and inspection/focus variants; prepared PNGs exact. Only sourceFile/sourceModelFile paths become basenames. No source preparation or replacement meshes needed.\nReplay: blender --background --threads 2 --python tools/render-stack058-m149-detail.py -- --input EXTRACTED --output NEW --size 640 --samples 12 --views name-paper-detail,antenna-868-detail,dc-battery-detail,viewer-focus-unknown-main,viewer-focus-unknown-stamp\nCPU lighting/font/transparency are approximations. No GPU, RF/guest or physical mating acceptance.\n").encode()
buffer=io.BytesIO()
with tarfile.open(fileobj=buffer,mode='w')as tar:
    seen={}
    for name,data in sorted(entries.items()):
        info=tarfile.TarInfo(name);info.mode=0o644;info.mtime=0;digest=hashlib.sha256(data).hexdigest()
        if name.endswith('.png')and digest in seen:info.type=tarfile.LNKTYPE;info.linkname=seen[digest];tar.addfile(info)
        else:info.size=len(data);tar.addfile(info,io.BytesIO(data));seen[digest]=name
archive=out/'portable-render-inputs.tar.gz';archive.write_bytes(gzip.compress(buffer.getvalue(),compresslevel=6,mtime=0))
with tarfile.open(archive)as tar:
    for name,data in entries.items():assert tar.extractfile(name).read()==data
write(out/'portable-render-binding.json',dict(modelSha256=current,archiveFile=archive.name,archiveSha256=sha(archive),archiveBytes=archive.stat().st_size,completeMeshCount=len(raw['geometry']),completeRenderKeys=keys,literalRenderPayloadSha256=hashlib.sha256(payload).hexdigest(),allRenderValuesLiteralEqual=True,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],preparedPngCount=len(raw['textures']),archiveEntryHashes={n:hashlib.sha256(v).hexdigest()for n,v in entries.items()},scope='Complete original/three themes/expanded/focus scene and all prepared pixels; no hidden parts omitted.'))
views=['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back','module-front-detail','module-back-detail','module-oblique-detail','selectors-expanded-detail','rf-centerpin-detail','dc-battery-detail','ten-vents-detail','name-paper-detail','antenna-868-detail','antenna-innerhole-detail','viewer-focus-unknown-main','viewer-focus-unknown-stamp','expanded-front','expanded-back']
base=a.work/'cpu-stage8';receipt=json.loads((base/'render-receipt.json').read_text());assert receipt['models'][0]['modelSha256']==current
assert set(receipt['models'][0]['renders'])=={ID+'-'+v+'.png'for v in views}
cpu=out/'cpu';cpu.mkdir(exist_ok=True);records=[]
for view in views:
    name=ID+'-'+view+'.png';src=base/name
    with Image.open(src)as image:
        image.load();assert image.size==(640,360) if view.startswith('viewer-focus-') else image.size==(640,640)
        rgba=hashlib.sha256(image.convert('RGBA').tobytes()).hexdigest();dimensions=list(image.size)
    shutil.copyfile(src,cpu/name);records.append(dict(file='cpu/'+name,sha256=sha(src),bytes=src.stat().st_size,dimensions=dimensions,decodedRGBASha256=rgba,actualRun='complete-current-stage8'))
runs=[dict(id='complete-current-stage8',completedWholeRequestedRun=True,actualSavedFrameCount=21,logSha256=sha(a.work/'cpu-stage8.log'),inputSceneSha256=sha(scene/(ID+'.json')),renderReceipt=receipt)]
write(out/'cpu-review.json',dict(modelSha256=current,freshCurrentFrames=21,files=records,actualRuns=runs,producerSha256=sha(R/'tools/rebuild-stack058-m149.py'),exporterSha256=sha(R/'tools/export-accessory-review.mjs'),rendererSha256=sha(R/'tools/render-accessory-review.py'),detailRendererSha256=sha(R/'tools/render-stack058-m149-detail.py'),python=platform.python_version(),numpy=np.__version__,pillow=pillowVersion,opencv=cv2.__version__,trimesh=trimesh.__version__,cadquery=cadquery.__version__,shapely=shapely.__version__,blender='4.3.2 Cycles CPU2threads/640px12samples',font='DejaVuSansMono-Bold substitutes browser monospace',browserGPU=False,physicalFit=False,guestExecution=False,sameViewPhotoFit='Source feature comparison only, not calibrated camera or manufacturing dimensions.'))
items=[('own source '+str(n),next(asset.glob(f'reference-photo-{n}.*')))for n in range(11)]+[(v,cpu/(ID+'-'+v+'.png'))for v in views]
cw,ch=320,350;contact=Image.new('RGB',(1280,((len(items)+3)//4)*ch),'#ededeb');draw=ImageDraw.Draw(contact)
for i,(name,path)in enumerate(items):
    x=i%4*cw;y=i//4*ch;im=Image.open(path).convert('RGB');im.thumbnail((312,312));contact.paste(im,(x+(cw-im.width)//2,y+25+(312-im.height)//2));draw.text((x+5,y+5),name[:43],fill='#222222')
contact.save(out/'source-cpu-contact.jpg',quality=94)
print(json.dumps(dict(modelSha256=current,emptyBuilds=2,offlineFiles=len(offline[0]['files']),freshFrames=len(records),portableBytes=archive.stat().st_size,completeMeshes=len(raw['geometry']),preparedPngs=len(raw['textures']))))
