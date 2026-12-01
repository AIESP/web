#!/usr/bin/env python3
"""Official resources acquisition, private cache only; never execute firmware."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request
parser=argparse.ArgumentParser();parser.add_argument('--private-cache',type=pathlib.Path,required=True);args=parser.parse_args();p=args.private_cache;p.mkdir(parents=True,exist_ok=True)
jobs=[('host-easyloader','https://m5stack.oss-cn-shenzhen.aliyuncs.com/EasyLoader/Windows/BASE/EasyLoader_LAN_BASE.exe','host-easyloader.exe'),('host-web-example','https://raw.githubusercontent.com/m5stack/M5Stack/master/examples/Modules/Base_PoE/LAN_W5500/WebServer/WebServer.ino','host-web-example.ino'),('host-rs485-example','https://raw.githubusercontent.com/m5stack/M5Stack/master/examples/Modules/Base_PoE/RS_485/RS_485.ino','host-rs485-example.ino'),('host-uiflow-docs','https://docs.m5stack.com/en/uiflow/blockly/base/lan_base','host-uiflow-docs.html')]
def get(job):
 sid,url,name=job;utc=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source/1.0'}),timeout=45)as r:b=r.read();record=dict(id=sid,url=url,resolvedUrl=r.url,status='fetched',httpStatus=r.status,fetchedAt=utc,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),archiveName=name)
  (p/name).write_bytes(b)
 except Exception as e:record=dict(id=sid,url=url,status='failed',attemptedAt=utc,error=str(e))
 (p/(sid+'.receipt.json')).write_text(json.dumps(record,indent=2)+'\n');return record
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
 for result in pool.map(get,jobs):print(json.dumps(result))
