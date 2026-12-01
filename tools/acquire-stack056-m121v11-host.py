#!/usr/bin/env python3
"""Retrieve only exact productlinked technicalsource; raw debug/workspace logs excluded."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request
p=argparse.ArgumentParser();p.add_argument('--private-cache',type=pathlib.Path,required=True);a=p.parse_args();a.private_cache.mkdir(parents=True,exist_ok=True)
jobs=[('host-tutorial','https://docs.m5stack.com/en/arduino/projects/module/module13.2_4relay_v1.1','host-tutorial.html')]
for repo,paths in [('M5Module-4Relay',['README.md','src/Module_4RELAY.cpp','src/Module_4RELAY.h','examples/Module_4RELAY_M5Core/Module_4RELAY_M5Core.ino','examples/Module_4RELAY_M5Core2/Module_4RELAY_M5Core2.ino']),('M5Module-4Relay-Internal-FW',['README.md','Inc/main.h','Inc/i2c_ex.h','Src/main.c','Src/i2c_ex.c','Src/gpio.c','MDK-ARM/RelayX4.uvprojx'])]:
 tree=json.loads((a.private_cache/(repo+'-tree-connector.json')).read_text());by={x['path']:x for x in tree['tree']}
 for path in paths:
  assert path in by;sid=('internal-'if repo.endswith('Internal-FW')else'host-')+pathlib.Path(path).stem.lower().replace('.','-')+'-'+pathlib.Path(path).suffix[1:];jobs.append((sid,'https://raw.githubusercontent.com/m5stack/'+repo+'/'+tree['sha']+'/'+path,sid+pathlib.Path(path).suffix))
def get(job):
 sid,url,name=job;utc=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source/1.0'}),timeout=45)as r:b=r.read(2097153);assert len(b)<=2097152;rec=dict(id=sid,url=url,resolvedUrl=r.url,status='fetched',httpStatus=r.status,fetchedAt=utc,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),archiveName=name)
  (a.private_cache/name).write_bytes(b)
 except Exception as e:rec=dict(id=sid,url=url,status='failed',attemptedAt=utc,error=str(e))
 (a.private_cache/(sid+'.receipt.json')).write_text(json.dumps(rec,indent=2)+'\n');return rec
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
 for rec in pool.map(get,jobs):print(json.dumps(rec))
