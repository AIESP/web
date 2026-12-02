#!/usr/bin/env python3
"""Expand compact public numeric evidence into a fresh caller-owned replay tree.
No download, Git lookup, model generation, or browser/firmware execution occurs.
"""
import argparse,gzip,hashlib,json,shutil
from pathlib import Path,PurePosixPath
p=argparse.ArgumentParser();p.add_argument('--curated-root',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();root=a.curated_root.resolve();out=a.output.resolve();assert not out.exists(),'Output must be fresh';assert root!=out and root not in out.parents,'Output must be outside curated input';out.mkdir(parents=True)
sha=lambda b:hashlib.sha256(b).hexdigest();encoded=lambda v:json.dumps(v,ensure_ascii=False,separators=(',',':')).encode();cache={}
def source(name):
 q=PurePosixPath(name);assert not q.is_absolute() and '..' not in q.parts and '\\' not in name
 r=root/name;assert r.is_file() and not r.is_symlink();return r.read_bytes()
def jsonrefs(v,stack=()):
 if isinstance(v,dict):
  if '$round06SharedJson' in v:
   name=v['$round06SharedJson'];assert name not in stack,'Fixture cycle'
   value=jsonrefs(json.loads(gzip.decompress(source(name))),stack+(name,));assert sha(encoded(value))==v['valueSha256'];return value
  return {k:jsonrefs(x,stack) for k,x in v.items()}
 if isinstance(v,list):return [jsonrefs(x,stack) for x in v]
 return v
def textrefs(v):
 if isinstance(v,dict):
  if '$round06SharedText' in v:
   b=gzip.decompress(source(v['$round06SharedText']));assert len(b)==v['textBytes'] and sha(b)==v['textSha256'];return b.decode()
  return {k:textrefs(x) for k,x in v.items()}
 if isinstance(v,list):return [textrefs(x) for x in v]
 return v
rows=[]
for f in sorted(root.rglob('*')):
 if not f.is_file():continue
 assert not f.is_symlink();rel=f.relative_to(root).as_posix()
 if '/shared-json/' in rel or '/shared-fixtures/' in rel:continue
 b=f.read_bytes();dest=rel
 if rel.endswith(('.json','.json.gz')):
  v=json.loads(gzip.decompress(b) if rel.endswith('.gz') else b);b=encoded(textrefs(jsonrefs(v)))+b'\n';dest=rel.removesuffix('.gz')
 q=out/dest;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(b);rows.append({'path':dest,'sha256':sha(b),'bytes':len(b)})
(out/'hydration-receipt.json').write_text(json.dumps({'scope':'sanitized semantic replay, not reconstruction of private original serialization or paths','files':rows},indent=2)+'\n');print(json.dumps({'files':len(rows),'bytes':sum(r['bytes'] for r in rows)}))
