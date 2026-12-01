#!/usr/bin/env python3
"""Record exact, query and accidental literal-star HTTP bodies without copying them."""
import argparse,datetime,hashlib,json,urllib.error,urllib.parse,urllib.request
from pathlib import Path
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--base-url',required=True);ap.add_argument('--asset-path',required=True);ap.add_argument('--expected-sha256',required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();rows=[]
 for label,suffix in [('literal-star-negative','*'),('exact-file',''),('actual-query','?sha256='+a.expected_sha256)]:
  path='/'+a.asset_path.lstrip('/')+suffix;url=urllib.parse.urljoin(a.base_url,path);requested=datetime.datetime.now(datetime.timezone.utc).isoformat()
  try:response=urllib.request.urlopen(url,timeout=30)
  except urllib.error.HTTPError as error:response=error
  with response:
   b=response.read();rows.append({'label':label,'requestPath':path,'status':response.status,'mediaType':response.headers.get('Content-Type'),'contentEncoding':response.headers.get('Content-Encoding'),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'prefixHex':b[:20].hex(),'requestedAtUTC':requested,'fetchedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'rawBodyRetained':False})
 assert rows[0]['status']==404 and rows[0]['sha256']=='b47a55e09e9d3af62b1d6a73975ca7f455b4a76cf3d39e552fef398a7bdba7a9' and rows[0]['bytes']==460
 assert all(r['status']==200 and r['sha256']==a.expected_sha256 for r in rows[1:])
 d={'scope':'Current rear-stage geometry HTTP probe; no asset mutation and no historical hash overwritten. Caller supplies task overlay base URL.','requests':rows,'conclusion':'b47 is the literal-star path404 HTML body, not geometry or a compression variant; exact and query routes return identical intended gzip bytes.'};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(d,indent=2)+'\n');print(json.dumps(rows,indent=2))
if __name__=='__main__':main()
