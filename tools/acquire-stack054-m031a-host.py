#!/usr/bin/env python3
"""Fetch exact linked host source/API privately; never execute modem/host firmware."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request
parser=argparse.ArgumentParser();parser.add_argument('--private-cache',type=pathlib.Path,required=True);args=parser.parse_args();p=args.private_cache;p.mkdir(parents=True,exist_ok=True)
jobs=[('host-arduino-guide','https://docs.m5stack.com/en/arduino/projects/module/module_comx_lte','host-arduino-guide.html'),('host-example-directory','https://api.github.com/repos/m5stack/M5Stack/contents/examples/Modules/COM_LTE','host-example-directory.json'),('host-uiflow1-docs','https://docs.m5stack.com/en/uiflow/blockly/module/comx_lte','host-uiflow1-docs.html'),('host-uiflow2-docs','https://uiflow-micropython.readthedocs.io/en/latest/module/lte.html','host-uiflow2-docs.html')]
def get(job):
 sid,url,name=job;utc=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source/1.0'}),timeout=45)as r:b=r.read();rec=dict(id=sid,url=url,resolvedUrl=r.url,status='fetched',httpStatus=r.status,fetchedAt=utc,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),archiveName=name)
  (p/name).write_bytes(b)
 except Exception as e:rec=dict(id=sid,url=url,status='failed',attemptedAt=utc,error=str(e))
 (p/(sid+'.receipt.json')).write_text(json.dumps(rec,indent=2)+'\n');return rec
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
 for rec in pool.map(get,jobs):print(json.dumps(rec))
jobs=[]
if(p/'host-example-directory.json').exists():
 for row in json.loads((p/'host-example-directory.json').read_text()):
  if row['type']=='file'and row['name'].endswith('.ino'):jobs.append(('host-example',row['download_url'],'host-example.ino'))
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as pool:
 for rec in pool.map(get,jobs):print(json.dumps(rec))
