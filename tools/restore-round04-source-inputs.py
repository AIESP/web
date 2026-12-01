#!/usr/bin/env python3
"""List or explicitly restore hash-pinned originals into a caller-owned directory.

This tool never downloads by default. Originals are inputs, not public evidence.
"""
import argparse,hashlib,json,urllib.parse,urllib.request
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--receipt',type=Path,required=True);p.add_argument('--destination',type=Path,required=True);p.add_argument('--download',action='store_true');a=p.parse_args()
def walk(v):
 if isinstance(v,dict):
  if 'url' in v and 'sha256' in v and ('file'in v or 'archiveName'in v):yield v
  for x in v.values():yield from walk(x)
 elif isinstance(v,list):
  for x in v:yield from walk(x)
seen=set();result=[]
for r in walk(json.load(open(a.receipt))):
 name=r.get('file',r.get('archiveName'));digest=r['sha256'];key=(name,digest)
 if key in seen:continue
 seen.add(key);path=Path(name)
 if path.is_absolute() or '..'in path.parts or not len(digest)==64:raise ValueError('Unsafe source locator')
 dest=a.destination/path;status='planned-only'
 if a.download:
  if dest.exists():data=dest.read_bytes()
  else:
   u=urllib.parse.urlsplit(r['url']);assert u.scheme=='https';url=urllib.parse.urlunsplit((u.scheme,u.netloc,urllib.parse.quote(u.path,safe='/:%@+'),u.query,u.fragment));data=urllib.request.urlopen(url,timeout=60).read()
  if hashlib.sha256(data).hexdigest()!=digest:raise ValueError('Source hash mismatch: '+name)
  if 'bytes'in r and len(data)!=r['bytes']:raise ValueError('Source byte-size mismatch: '+name)
  if not dest.exists():dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(data)
  status='hash-verified'
 result.append({'file':name,'sha256':digest,'status':status})
print(json.dumps(result,indent=2))
