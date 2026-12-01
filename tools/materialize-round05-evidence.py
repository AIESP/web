#!/usr/bin/env python3
"""Expand lossless public gzip receipts into separate caller scratch for old path-based replay."""
import argparse,gzip,hashlib,json
from pathlib import Path,PurePosixPath
p=argparse.ArgumentParser();p.add_argument('--public-root',type=Path,required=True);p.add_argument('--transport-map',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output=a.output.resolve();a.public_root=a.public_root.resolve();assert a.output!=a.public_root and not a.output.is_relative_to(a.public_root);a.output.mkdir(parents=True,exist_ok=False);sha=lambda b:hashlib.sha256(b).hexdigest();d=json.loads(a.transport_map.read_bytes())
for r in d['files']:
 for name in ['publicPath','restorePath']:
  q=PurePosixPath(r[name]);assert not q.is_absolute()and'..'not in q.parts
 raw=(a.public_root/r['publicPath']).read_bytes();assert sha(raw)==r['publicSha256'];data=gzip.decompress(raw);assert sha(data)==r['expandedSha256'];out=a.output/r['restorePath'];out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(data)
print(json.dumps({'expandedFiles':len(d['files']),'allHashesMatched':True,'sourceRootWritten':False}))
