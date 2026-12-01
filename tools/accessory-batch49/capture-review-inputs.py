#!/usr/bin/env python3
"""Freeze actual complete Three render inputs with reproducible path normalization.

Recursively replace only strings beginning with the exact resolved repository
root plus slash by '$REPO/'. Preserve every other key/value and array order.
Serialize UTF-8 JSON with ensure_ascii=False, sort_keys=True and separators
(',',':'), then gzip with mtime=0. The uncompressed canonical SHA is the
normalizedActualRenderInputsSha256; original file SHA remains a separate fact.
No model SHA, vertex, UV, world matrix, material or texture source is removed.
"""
import argparse,gzip,hashlib,json
from pathlib import Path

ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('--repo',type=Path,required=True)
ap.add_argument('--scenes',type=Path,required=True)
ap.add_argument('--output',type=Path,required=True)
ap.add_argument('--ids',required=True)
a=ap.parse_args();prefix=str(a.repo.resolve())+'/'
a.output.mkdir(parents=True,exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest()
def normalize(value):
    if isinstance(value,str):return '$REPO/'+value[len(prefix):]if value.startswith(prefix)else value
    if isinstance(value,list):return [normalize(v)for v in value]
    if isinstance(value,dict):return {k:normalize(v)for k,v in value.items()}
    return value
rows=[]
for id in a.ids.split(','):
    path=a.scenes/(id+'.json');raw=path.read_bytes();scene=json.loads(raw)
    model=Path(scene['sourceModelFile'])
    assert sha(model.read_bytes())==scene['modelSha256'],'Stale actual scene'
    canonical=json.dumps(normalize(scene),ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
    target=a.output/(id+'.json.gz');payload=gzip.compress(canonical,mtime=0);target.write_bytes(payload)
    rows.append(dict(id=id,modelSha256=scene['modelSha256'],rawActualRenderInputsSha256=sha(raw),normalizedActualRenderInputsSha256=sha(canonical),file=target.name,gzipSha256=sha(payload),uncompressedBytes=len(canonical)))
(a.output/'receipt.json').write_text(json.dumps(dict(schemaVersion='1',normalization=__doc__,models=rows),indent=2)+'\n')
print('Frozen',len(rows),'complete actualThree payloads; no geometry/material/UV omitted')
