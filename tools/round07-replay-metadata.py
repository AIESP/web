#!/usr/bin/env python3
"""Reconstruct one historical metadata fixture into a caller-owned output."""
import argparse,gzip,hashlib,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--recipe',required=True);p.add_argument('--before',required=True);p.add_argument('--output',required=True);a=p.parse_args();rp=pathlib.Path(a.recipe);r=json.loads(gzip.decompress(rp.read_bytes()));src=pathlib.Path(a.before);out=pathlib.Path(a.output);h=lambda b:hashlib.sha256(b).hexdigest()
if src.resolve()==out.resolve():raise SystemExit('output must differ from before')
b=src.read_bytes()
if h(b)!=r['beforeSha256']or len(b)!=r['beforeBytes']:raise SystemExit('final published metadata SHA/bytes mismatch')
parts=[]
for c in r['chunks']:
 if set(c)=={'copyBeforeBytes'}:
  s,e=c['copyBeforeBytes']
  if not 0<=s<=e<=len(b):raise SystemExit('invalid span')
  parts.append(b[s:e])
 elif set(c)=={'insertUtf8'}:parts.append(c['insertUtf8'].encode())
 else:raise SystemExit('invalid operation')
d=b''.join(parts)
if h(d)!=r['afterDecodedSha256']:raise SystemExit('decoded historical metadata mismatch')
json.loads(d);enc=r['encoding'];after=d
if enc['kind']=='gzip':g=gzip.compress(d,compresslevel=enc['compressionLevel'],mtime=0);after=bytes.fromhex(enc['headerHex'])+g[10:]
if h(after)!=r['afterSha256']or len(after)!=r['afterBytes']:raise SystemExit('stored historical metadata mismatch (check pinned zlib version)')
out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(after);print(json.dumps({'sha256':h(after),'bytes':len(after)}))
