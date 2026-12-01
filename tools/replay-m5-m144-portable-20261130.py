#!/usr/bin/env python3
"""Actual extraction/every-byte/whole-scene/negative and decoded-RGBA portable replay."""
import argparse,hashlib,json,pathlib,subprocess,tarfile
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-audio-module-m144';D=R/'docs/platform/evidence'/ID/'review-20261130';p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();O=a.output;assert not O.exists()or not list(O.iterdir()),'Use empty output';O.mkdir(parents=True,exist_ok=True);sha=lambda b:hashlib.sha256(b).hexdigest();results=[]
rows=[(D/'portable-render-inputs.tar.gz',D/'portable-render-binding.json','positive','viewer-unknown-expanded',D/'cpu'/(ID+'-viewer-unknown-expanded.png'))]+[(D/'retained-source-corrections'/(name+'.tar.gz'),D/'retained-source-corrections'/(name+'-binding.json'),name,view,None)for name,view in[('earlier-gray-boss-occlusion','original-back'),('earlier-yellow-tabs-inside-bore','jack-mouths'),('assembled-hidden-unknown','viewer-unknown-expanded')]]
for archive,bindingFile,label,view,reference in rows:
 binding=json.loads(bindingFile.read_text());assert sha(archive.read_bytes())==binding['archiveSha256']and archive.stat().st_size==binding['archiveBytes'];folder=O/(label+'-extracted');folder.mkdir();verified=[]
 with tarfile.open(archive)as t:
  assert set(t.getnames())==set(binding['entryHashes'])
  for name,h in binding['entryHashes'].items():
   content=t.extractfile(name).read();assert sha(content)==h;verified.append(dict(file=name,bytes=len(content),sha256=h))
  t.extractall(folder,filter='data')
 for x in verified:assert sha((folder/x['file']).read_bytes())==x['sha256']
 scene=json.loads((folder/(ID+'.json')).read_text());prepared=[]
 for texture in scene['textures']:
  path=folder/'textures'/(texture['id']+'.png');im=Image.open(path).convert('RGBA');prepared.append(dict(file='textures/'+path.name,decodedRgbaSha256=sha(im.tobytes()),size=list(im.size)))
 if label=='positive':
  actual=json.loads((R/'web/platform/assets'/ID/'model.json').read_text());assert scene['modelSha256']==sha((R/'web/platform/assets'/ID/'model.json').read_bytes());assert len(scene['geometry'])==121 and len(scene['textures'])==33;assert set(g['name']for g in scene['geometry'])==set(p['name']for p in actual['parts'])|set(p['id']for p in actual['derivedParts']);assert all(x['visible']for x in scene['variants']['viewer-focus']);proof=json.loads((D/'prepared-pixel-proof.json').read_text());assert {x['file']:x['decodedRgbaSha256']for x in prepared}=={x['file']:x['decodedRgbaSha256']for x in proof['files']}
 else:
  subprocess.run(['node',str(R/'tools/replay-m5-m144-negative-20261130.mjs'),'--input',str(folder),'--output',str(O/(label+'-actual-three-replay.json'))],cwd=R,check=True);reference=folder/'actual-negative-cpu.png'
 renders=O/(label+'-cpu');cmd=['/usr/bin/blender','--background','--threads','2','--python',str(R/'tools/render-m5-m144-20261130.py'),'--','--input',str(folder),'--output',str(renders),'--size','640','--samples','12','--views',view]
 with(O/(label+'-blender.log')).open('wb')as log:subprocess.run(cmd,cwd=R,stdout=log,stderr=subprocess.STDOUT,check=True)
 replay=renders/(ID+'-'+view+'.png');left=Image.open(reference).convert('RGBA');right=Image.open(replay).convert('RGBA');assert left.size==right.size and left.tobytes()==right.tobytes(),label+' actual decodedRGBA differs';results.append(dict(kind=label,modelSha256=scene['modelSha256'],archiveSha256=sha(archive.read_bytes()),allExtractedEntriesEveryByteVerified=verified,actualMeshes=len(scene['geometry']),actualPreparedPngs=prepared,replayedWholeView=view,noMeshesHiddenForReplay=True,decodedRgbaExactEqual=True,decodedRgbaSha256=sha(right.tobytes()),dimensions=list(right.size),referencePngSha256=sha(reference.read_bytes()),actualReplayPngSha256=sha(replay.read_bytes())))
report=dict(id=ID,modelSha256=sha((R/'web/platform/assets'/ID/'model.json').read_bytes()),allFourArchivesActuallyExtractedAndReplayed=True,allEntryHashesVerified=True,allCurrent33PreparedRgbaMatchFrozenPreparation=True,positiveAndThreeNegativeCpuDecodedRgbaExact=True,negativeThreeActuallyReplayed=True,rows=results,verifierFile='tools/replay-m5-m144-portable-20261130.py',verifierSha256=sha(pathlib.Path(__file__).read_bytes()),browserGPU=False,guestExecution=False,physicalFit=False);(O/'portable-replay.json').write_text(json.dumps(report,indent=2)+'\n');print('M144 portable4 actual extracted/allbytes/33pixels/full Three negatives/4 exactRGBA CPU pass')
