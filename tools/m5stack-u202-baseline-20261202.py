#!/usr/bin/env python3
"""Export one physical U202 with two explicit catalog roles from fixed core/material Git blobs."""
import argparse,json,hashlib,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();BASE='e6977a60a28c5e2273d4c8bd27ea0b618b6bb609';M=a.source_root/'materials/m5stack';blob=lambda r,v,f:subprocess.check_output(['git','-C',str(r),'show',v+':'+f]);sha=lambda b:hashlib.sha256(b).hexdigest();write=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');pin=subprocess.check_output(['git','-C',str(a.source_root),'rev-parse',BASE+':materials/m5stack'],text=True).strip();assert pin=='0e13db5e23a1d9598e302a991bed1c2d6186f77f';config=json.loads(blob(a.source_root,BASE,'config/material-workspace.json'));a.out.mkdir(parents=True,exist_ok=True);rows=[];index=None
for module in['runtime','sources']:
 raw=blob(M,pin,module+'/manifest.json');assert sha(raw)==next(x['manifestSha256']for x in config['modules']if x['id']=='m5stack-'+module)
 for x in json.loads(raw)['files']:
  if x['path']=='web/platform/knowledge/index.json':index=json.loads(blob(M,pin,module+'/'+x['storage']['path']))
  if not(x['path'].startswith('web/platform/assets/m5stack-u202/')or x['path']=='web/platform/knowledge/m5stack-u202.json'):continue
  b=blob(M,pin,module+'/'+x['storage']['path']);assert sha(b)==x['sha256']and len(b)==x['bytes'];o=a.out/x['path'];o.parent.mkdir(parents=True,exist_ok=True);o.write_bytes(b);rows.append({'path':x['path'],'sha256':sha(b),'bytes':len(b),'origin':module+'/'+x['storage']['path']})
for kind,key,ids in[('products','items',['m5stack-u202']),('accessories','items',['m5stack-unit-c6l-u202']),('accessory-connections','definitions',['m5stack-unit-c6l-u202'])]:
 j=json.loads(blob(a.source_root,BASE,'web/platform/catalog/'+kind+'.json'));write(a.out/(kind+'.json'),[x for x in j[key]if x['id']in ids])
if index is None:index=json.loads(blob(a.source_root,BASE,'web/platform/knowledge/index.json'))
entries=index['entries']if'entries'in index else index['items'];write(a.out/'index-entries.json',[x for x in entries if x['id']=='m5stack-u202']);write(a.out/'baseline.json',{'coreCommit':BASE,'m5MaterialCommit':pin,'files':rows});print(json.dumps({'core':BASE,'material':pin,'files':len(rows)}))
