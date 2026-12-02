#!/usr/bin/env python3
"""Restore one explicitly requested source archive; refuse changed online bytes."""
import argparse,datetime,gzip,hashlib,json,urllib.request
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--manifest',type=Path,required=True);p.add_argument('--sha256',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();assert not a.output.exists();raw=a.manifest.read_bytes();d=json.loads(gzip.decompress(raw) if a.manifest.name.endswith('.gz') else raw);r=next(x for x in d['sources'] if x.get('sha256')==a.sha256);url=r.get('downloadUrl',r.get('resolvedUrl',r['url']));assert url.startswith('https://'),'Only explicit HTTPS source URLs supported';req=urllib.request.Request(url,headers={'User-Agent':'AIESP-source-restoration/1'});
with urllib.request.urlopen(req,timeout=60) as response:b=response.read();resolved=response.geturl()
assert hashlib.sha256(b).hexdigest()==a.sha256,'Online bytes differ from retained source receipt'
if isinstance(r.get('bytes'),int):assert len(b)==r['bytes']
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_bytes(b);print(json.dumps({'sha256':a.sha256,'bytes':len(b),'resolvedUrl':resolved,'restoredAt':datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z'),'originalReceiptFetchedAt':r.get('fetchedAt'),'rawArchiveNotRepublished':True}))
