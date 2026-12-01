#!/usr/bin/env python3
"""Package complete literal scene and prepared pixels; no model preparation on replay."""
import argparse, copy, hashlib, io, json, pathlib, tarfile

p=argparse.ArgumentParser();p.add_argument('--scene',type=pathlib.Path,required=True);p.add_argument('--previous-scene',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base15-v11-k025-b';a.output.mkdir(parents=True,exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest()
def normalize(value):
 if isinstance(value,list):return [normalize(x)for x in value]
 if isinstance(value,dict):return {k:pathlib.Path(v).name if k in ['sourceFile','sourceModelFile']else normalize(v)for k,v in value.items()}
 return value
source=a.scene/(ID+'.json');original=json.loads(source.read_text());previous=json.loads((a.previous_scene/(ID+'.json')).read_text());scene=normalize(original)
render_keys=['geometry','textures','variants','expanded','boundsMm','viewerFocusCamera']
assert {k:normalize(original[k])for k in render_keys}=={k:normalize(previous[k])for k in render_keys}
assert len(scene['geometry'])==170
prepared=sorted((a.scene/'textures').glob('*.png'));assert len(prepared)==47
for file in prepared:assert file.read_bytes()==(a.previous_scene/'textures'/file.name).read_bytes(),file.name
entries={ID+'.json':json.dumps(scene,separators=(',',':')).encode(),**{'textures/'+f.name:f.read_bytes()for f in prepared}}
for name in ['render-accessory-review.py','render-base15-v11-k025-b.py']:entries['runtime/'+name]=(R/'tools'/name).read_bytes()
entries['README.txt']=b'Complete170mesh source-bounded K025-B modeled subset with47 prepared texture instances. No prepare/no source photos/no network on replay. DIN mountingplate/clip and rail are unmodeled functional installation resources, not consumables. Named whole-kit views mean modeledsubset only. Run bundled runtime/render-base15-v11-k025-b.py under BlenderCPU, --input EXTRACTED --output OUTPUT --size640 --samples12 --views original-front,original-back,loose-hy1-detail,viewer-unknown-expanded. No guest/GPU/fit acceptance.\n'
archive=a.output/'portable-render-input.tar.gz';rows=[];dedup={};hardlinks=0
with tarfile.open(archive,'w:gz',compresslevel=9)as tar:
 for name,data in entries.items():
  info=tarfile.TarInfo(name);info.mtime=0;info.mode=0o644;digest=sha(data)
  if name.startswith('textures/')and digest in dedup:
   info.type=tarfile.LNKTYPE;info.linkname=dedup[digest];tar.addfile(info);hardlinks+=1
  else:
   info.size=len(data);tar.addfile(info,io.BytesIO(data));dedup.setdefault(digest,name)
  rows.append(dict(file=name,bytes=len(data),sha256=digest))
with tarfile.open(archive)as tar:
 for row in rows:assert tar.extractfile(row['file']).read()==entries[row['file']]
binding=dict(modelSha256=scene['modelSha256'],previousRenderedModelSha256=previous['modelSha256'],archive=archive.name,archiveBytes=archive.stat().st_size,archiveSha256=sha(archive.read_bytes()),completeSceneMeshes=170,preparedPngCount=47,literalRenderingKeys=render_keys,allRenderingValuesUnchanged=True,allPreparedPngBytesUnchanged=True,pathNormalizationOnly=['sourceFile basename','sourceModelFile basename'],sameByteTextureHardlinks=hardlinks,entries=rows,scope='Metadata-only installation-resource correction. Old20CPU bytes retained and explicitly bound separately; new archive will be independently extracted and rendered without preparation.')
(a.output/'portable-binding.json').write_text(json.dumps(binding,indent=2)+'\n');print(json.dumps({k:binding[k]for k in ['modelSha256','previousRenderedModelSha256','archiveBytes','archiveSha256','completeSceneMeshes','preparedPngCount','sameByteTextureHardlinks']}))
