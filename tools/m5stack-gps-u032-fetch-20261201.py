#!/usr/bin/env python3
"""Explicit network reconstruction fetch; immutable URLs and hashes only."""
import argparse,hashlib,json,urllib.request
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--manifest',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();packet=json.loads(a.manifest.read_text());a.out.mkdir(parents=True,exist_ok=True)
for source in packet['sources']:
 with urllib.request.urlopen(source['url'],timeout=40) as response:raw=response.read()
 if hashlib.sha256(raw).hexdigest()!=source['sha256']:raise ValueError('Pinned source changed: '+source['id'])
 (a.out/source['archiveName']).write_bytes(raw)
(a.out/'sources.json').write_text(json.dumps(packet,indent=2)+'\n');print('Verified',len(packet['sources']),'immutable source objects; original acquisition receipts retained.')
