#!/usr/bin/env python3
"""Append literal whole-scene focus snapshots; prepare metadata-minimized pixels."""
import argparse,copy,hashlib,json,pathlib,subprocess,sys
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--scenes',type=pathlib.Path,required=True);p.add_argument('--actual-qa',type=pathlib.Path,required=True);a=p.parse_args();R=pathlib.Path(__file__).resolve().parents[1];sha=lambda b:hashlib.sha256(b).hexdigest();records=[]
for id in ['m5stack-gps-u032-v11','m5stack-unit-dlight-u136']:
 path=a.scenes/(id+'.json');scene=json.loads(path.read_text());q=json.loads((a.actual_qa/(id+'-actual-three.json')).read_text());assert q['modelSha256']==scene['modelSha256'];focus=next(x for x in q['fullSceneFocus']if x['progress']==1);assert len(focus['meshWorldMatrices'])==len(scene['geometry'])
 variant=copy.deepcopy(scene['variants']['original'])
 for original,current,geometry in zip(variant,focus['meshWorldMatrices'],scene['geometry']):
  assert original['name']==current['name']==geometry['name'];assert current['visible'];original['matrixWorld']=current['matrixWorld'];original['visible']=current['visible']
 scene['variants']['viewer-focus']=variant;scene['viewerFocusCamera']=focus['camera'];scene['viewerFocusProvenance']='Actual production frameAssembly on the existing unknown-back marker; whole original model rotatedYpi and inspectionprogress1. Every real mesh retained with literal actual matrices; no camera/scene isolate.';path.write_text(json.dumps(scene,separators=(',',':')))
subprocess.run([sys.executable,str(R/'tools/render-accessory-review.py'),'--prepare',str(a.scenes)],check=True)
for path in sorted((a.scenes/'textures').glob('*.png')):
 before=path.read_bytes();im=Image.open(path).convert('RGBA');pixels=im.tobytes();clean=Image.frombytes('RGBA',im.size,pixels);clean.save(path);after=path.read_bytes();assert Image.open(path).convert('RGBA').tobytes()==pixels;assert not any(k in Image.open(path).info for k in ['exif','xmp','photoshop','comment']);records.append(dict(file='textures/'+path.name,ordinaryPreparedSha256=sha(before),metadataMinimizedPreparedSha256=sha(after),decodedRgbaSha256=sha(pixels),allDecodedPixelsUnchanged=True))
(a.scenes/'prepared-pixel-proof.json').write_text(json.dumps(dict(method='Frozen ordinary renderer prepare, then clear only inherited ancillary metadata using a freshRGBA image. Every decoded pixel remains identical; prepared PNGs retained for replay.',files=records),indent=2)+'\n');print('Whole-scene focus literal matrices and',len(records),'metadata-minimized prepared textures')
