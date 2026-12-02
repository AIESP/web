#!/usr/bin/env python3
"""Export U2240594 baseline by pinned material objects; never use transitional assembled assets."""
import argparse,json,hashlib,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();BASE='0594b2d199e559904c7c17a4cb6cdc19847d4b83';M=a.source_root/'materials/m5stack';sha=lambda b:hashlib.sha256(b).hexdigest();blob=lambda repo,rev,path:subprocess.check_output(['git','-C',str(repo),'show',rev+':'+path]);pin=subprocess.check_output(['git','-C',str(a.source_root),'rev-parse',BASE+':materials/m5stack'],text=True).strip();config=json.loads(blob(a.source_root,BASE,'config/material-workspace.json'));rows=[]
for module in ['runtime','sources']:
 raw=blob(M,pin,module+'/manifest.json');assert sha(raw)==next(x['manifestSha256']for x in config['modules']if x['id']=='m5stack-'+module)
 for x in json.loads(raw)['files']:
  if not x['path'].startswith('web/platform/assets/m5stack-chain-buzzer-u224/'):continue
  b=blob(M,pin,module+'/'+x['storage']['path']);assert sha(b)==x['sha256']and len(b)==x['bytes'];out=a.out/x['path'];out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(b);rows.append({'path':x['path'],'sha256':sha(b),'bytes':len(b),'materialStorage':module+'/'+x['storage']['path']})
catalogRaw=blob(a.source_root,BASE,'web/platform/catalog/accessories.json');(a.out/'catalog-accessories.json').write_bytes(catalogRaw);definition=next(x for x in json.loads(catalogRaw)['items']if x['id']=='m5stack-chain-buzzer-u224');(a.out/'accessory.json').write_text(json.dumps(definition,ensure_ascii=False,indent=2)+'\n');profile=next(x for x in json.loads(blob(a.source_root,BASE,'web/platform/catalog/accessory-connections.json'))['definitions']if x.get('catalogId')=='m5stack-chain-buzzer-u224');(a.out/'profile.json').write_text(json.dumps(profile,ensure_ascii=False,indent=2)+'\n');receipt={'coreCommit':BASE,'m5MaterialCommit':pin,'files':rows};(a.out/'baseline-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'coreCommit':BASE,'materialCommit':pin,'files':len(rows)}))
