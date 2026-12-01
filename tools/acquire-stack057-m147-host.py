#!/usr/bin/env python3
"""Actual exact M147 linked program/guide acquisition; private originals and timestamped receipts."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request
p=argparse.ArgumentParser();p.add_argument('--private',type=pathlib.Path,required=True);a=p.parse_args();a.private.mkdir(parents=True,exist_ok=True)
requests=[('factory-image.bin','https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1190/M147-Module-ASR-CI03T-Tinyu-V2.bin'),('custom-guide.html','https://docs.m5stack.com/en/guide/module_asr/custom_firmware'),('arduino-guide.html','https://docs.m5stack.com/en/arduino/projects/module/module_asr'),('uiflow-docs.html','https://uiflow-micropython.readthedocs.io/en/latest/module/asr.html')]
def fetch(item):
 name,url=item;dest=a.private/name;receipt=a.private/(name+'.receipt.json');assert not dest.exists()and not receipt.exists(),'Do not overwrite actual acquisition'
 now=datetime.datetime.now(datetime.timezone.utc).isoformat();limit=12*1024*1024
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source-review/1.0'}),timeout=45)as r:
   b=r.read(limit+1);assert len(b)<=limit,'Source exceeds explicit bound';dest.write_bytes(b);d=dict(url=url,resolvedUrl=r.url,status=r.status,fetchedAt=now,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),file=name,privateOnly=True,executed=False)
 except Exception as e:d=dict(url=url,status='failed',attemptedAt=now,errorType=type(e).__name__,message=str(e),file=name)
 receipt.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n');return d
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
 results=list(pool.map(fetch,requests))
(a.private/'http-acquisitions.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n');print(json.dumps(results,ensure_ascii=False))
