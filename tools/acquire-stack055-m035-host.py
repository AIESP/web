#!/usr/bin/env python3
"""Fetch productlinked host/library docs privately; no firmware execution."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request
p=argparse.ArgumentParser();p.add_argument('--private-cache',type=pathlib.Path,required=True);p.add_argument('--known-tree',type=pathlib.Path);a=p.parse_args();a.private_cache.mkdir(parents=True,exist_ok=True)
jobs=[('host-library-tree','https://api.github.com/repos/m5stack/M5Module-GRBL-13.2/git/trees/master?recursive=1','host-library-tree.json'),('host-uiflow1-docs','https://docs.m5stack.com/en/uiflow/blockly/module/grbl','host-uiflow1-docs.html'),('host-uiflow2-docs','https://uiflow-micropython.readthedocs.io/en/latest/module/grbl.html','host-uiflow2-docs.html'),('host-easyloader','https://m5stack.oss-cn-shenzhen.aliyuncs.com/EasyLoader/Windows/MODULE/EasyLoader_GRBL13.2.exe','host-easyloader.exe')]
def get(job):
 sid,url,name=job;utc=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source/1.0'}),timeout=45)as r:b=r.read(16777217);assert len(b)<=16777216;rec=dict(id=sid,url=url,resolvedUrl=r.url,status='fetched',httpStatus=r.status,fetchedAt=utc,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),archiveName=name)
  (a.private_cache/name).write_bytes(b)
 except Exception as e:rec=dict(id=sid,url=url,status='failed',attemptedAt=utc,error=str(e))
 (a.private_cache/(sid+'.receipt.json')).write_text(json.dumps(rec,indent=2)+'\n');return rec
if a.known_tree:jobs=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
 for rec in pool.map(get,jobs):print(json.dumps(rec))
if a.known_tree or(a.private_cache/'host-library-tree.json').exists():
 tree=json.loads((a.known_tree or(a.private_cache/'host-library-tree.json')).read_text());jobs=[]
 for row in tree.get('tree',[]):
  if row['type']=='blob'and (row['path'].endswith('.h') or row['path'].endswith('.cpp') or row['path'].endswith('.ino') or row['path'].endswith('.hex')):jobs.append(('host-library-'+str(len(jobs)),'https://raw.githubusercontent.com/m5stack/M5Module-GRBL-13.2/'+tree['sha']+'/'+row['path'],'host-library-'+str(len(jobs))+pathlib.Path(row['path']).suffix))
 with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
  for rec in pool.map(get,jobs):print(json.dumps(rec))
