#!/usr/bin/env python3
"""Retain exactly returned GitHub UTF8 payload; verify Git blob bytes when supplied."""
import argparse,base64,hashlib,json
from pathlib import Path
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('packet',type=Path);a=ap.parse_args();d=json.loads(base64.b64decode(a.packet.read_bytes()));raw=d.pop('content').encode('utf-8');name=d['name'];assert Path(name).name==name
if d.get('gitBlobSha'):
 assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==d['gitBlobSha'],'Returned UTF8 text is not original Gitblob bytes; do not relabel'
out=a.packet.with_name(name);out.write_bytes(raw);d.update(status='fetched',archiveName=name,bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),transport='GitHub connector UTF8 payload',notes='Exact returned UTF8 payload; Gitblob SHA1 checked for originalfilebytes whereprovided. MetadataJSON is not a claim about HTTP wire formatting. Native completeness/targetfit not implied.');out.with_name(out.name+'.receipt.json').write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n');a.packet.unlink();print(name,len(raw),d['sha256'])
