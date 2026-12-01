#!/usr/bin/env python3
"""M149 exact linked guide HTTP receipts; immutable host repositories resolved separately."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request
p=argparse.ArgumentParser();p.add_argument('--private',type=pathlib.Path,required=True);a=p.parse_args();a.private.mkdir(parents=True,exist_ok=True)
items=[('arduino-guide.html','https://docs.m5stack.com/en/arduino/projects/module/module13.2_lora-1262'),('uiflow-docs.html','https://uiflow-micropython.readthedocs.io/en/latest/module/lora1262.html')]
def fetch(v):
 name,url=v;f=a.private/name;rpath=a.private/(name+'.receipt.json');assert not f.exists()and not rpath.exists(),'Preserve original acquisition';stamp=datetime.datetime.now(datetime.timezone.utc).isoformat()
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source-review/1.0'}),timeout=45)as r:
   b=r.read(2*1024*1024+1);assert len(b)<=2*1024*1024;f.write_bytes(b);out=dict(url=url,resolvedUrl=r.url,status=r.status,fetchedAt=stamp,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),file=name,privateOnly=True)
 except Exception as e:out=dict(url=url,status='failed',attemptedAt=stamp,errorType=type(e).__name__,message=str(e),file=name)
 rpath.write_text(json.dumps(out,indent=2)+'\n');return out
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as pool:rows=list(pool.map(fetch,items))
(a.private/'http-acquisitions.json').write_text(json.dumps(rows,indent=2)+'\n');print(json.dumps(rows))
