#!/usr/bin/env python3
"""Read-only exact87 asset/26 model/229 artifact check; not a GPU/guest test."""
import argparse,gzip,hashlib,json
from pathlib import Path,PurePosixPath
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--final-files',type=Path,required=True);a=p.parse_args();sha=lambda b:hashlib.sha256(b).hexdigest();raw=a.final_files.read_bytes();d=json.loads(gzip.decompress(raw)if raw[:2]==b'\x1f\x8b'else raw);models=0;artifacts=0
for r in d['files']:
 q=PurePosixPath(r['path']);assert not q.is_absolute()and'..'not in q.parts;f=a.source_root/q;raw=f.read_bytes();assert sha(raw)==r['sha256']and len(raw)==r['bytes'],str(q)
 if q.name=='model.json':
  models+=1;m=json.loads(raw)
  for n,h in m['artifacts'].items():
   p=PurePosixPath(n);assert not p.is_absolute()and'..'not in p.parts;assert sha((f.parent/p).read_bytes())==h;(artifacts:=artifacts+1)
assert len(d['files'])==87 and models==26 and artifacts==229;print(json.dumps({'assetPaths':87,'models':models,'artifacts':artifacts,'failures':0,'readonly':True,'runtimeOrFirmwareExecuted':False}))
