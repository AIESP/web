#!/usr/bin/env python3
"""Reconstruct only frozen26 KB deltas into caller scratch; never alter source."""
import argparse,copy,gzip,hashlib,json
from pathlib import Path,PurePosixPath
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--contracts',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.source_root=a.source_root.resolve();a.output=a.output.resolve();assert a.output!=a.source_root and not a.output.is_relative_to(a.source_root),'Use a separate scratch output';a.output.mkdir(parents=True,exist_ok=False);sha=lambda b:hashlib.sha256(b).hexdigest()
def read(p):
 b=p.read_bytes();return json.loads(gzip.decompress(b)if b[:2]==b'\x1f\x8b'else b)
def apply(d,ops):
 d=copy.deepcopy(d)
 for op in ops:
  keys=[s.replace('~1','/').replace('~0','~')for s in op['path'].split('/')[1:]];node=d
  for key in keys[:-1]:node=node[int(key)]if isinstance(node,list)else node[key]
  key=keys[-1]
  if op['op']=='remove':node.pop(int(key))if isinstance(node,list)else node.pop(key)
  elif isinstance(node,list):
   if key=='-':node.append(op['value'])
   elif op['op']=='add':node.insert(int(key),op['value'])
   else:node[int(key)]=op['value']
  else:node[key]=op['value']
 return d
rows=[]
for f in sorted(a.contracts.glob('*.json*')):
 c=read(f)
 if'operations'not in c:continue
 rel=PurePosixPath(c['path']);assert not rel.is_absolute()and'..'not in rel.parts;raw=(a.source_root/rel).read_bytes();assert sha(raw)==c['beforeSha256'],str(rel);after=(json.dumps(apply(json.loads(raw),c['operations']),ensure_ascii=False,indent=2)+'\n').encode();assert sha(after)==c['afterSha256']and len(after)==c['afterBytes'];out=a.output/rel;out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(after);rows.append({'id':c['id'],'sha256':sha(after),'bytes':len(after)})
assert len(rows)==26;print(json.dumps({'records':26,'allAfterHashesMatched':True,'sourceWritten':False,'indexWholeReplacementCreated':False,'rows':rows}))
