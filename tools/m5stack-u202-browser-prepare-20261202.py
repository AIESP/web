#!/usr/bin/env python3
"""Owned two-role U202 browser source fixture; pin actual common source, never edit it here."""
import argparse,json,hashlib,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--runtime-root',type=Path,required=True);p.add_argument('--before',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--factory-sha256',required=True);a=p.parse_args();assert not a.out.exists();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(a.runtime_root/'web/platform/manufacturer-model.js')==a.factory_sha256;d=json.loads((a.evidence/'u202-change-plan-draft.json').read_text());P=a.out/'web/platform';P.mkdir(parents=True)
for f in(a.runtime_root/'web/platform').glob('*.js'):shutil.copy2(f,P/f.name)
for n in['vendor','locales']:shutil.copytree(a.runtime_root/'web/platform'/n,P/n)
(P/'catalog').mkdir()
for kind in['accessories','products']:
 items=json.loads((a.before/(kind+'.json')).read_text())
 for op in d['catalogLeafUpdates']:
  if op['path']!='web/platform/catalog/'+kind+'.json':continue
  row=next(x for x in items if x['id']==op['itemId']);node=row
  for key in op['field'][:-1]:node=node[key]
  key=op['field'][-1]
  if op.get('beforeAbsent'):assert key not in node
  else:assert node[key]==op['before']
  node[key]=op['after']
 (P/'catalog'/(kind+'.json')).write_text(json.dumps({'items':items},ensure_ascii=False))
for suffix in['','-before']:
 out=P/'assets'/('m5stack-u202'+suffix);shutil.copytree(a.before/'web/platform/assets/m5stack-u202',out)
 if not suffix:
  for r in d['finalAssets']:f=a.evidence/r['source'];assert sha(f)==r['sha256'];shutil.copy2(f,out/f.name)
F=a.out/'tools/alias-fixtures';F.mkdir(parents=True);u=d['accessoryConnectionUpdates'];(F/'m5stack-u202-profile.json').write_text(json.dumps({'itemId':u['definitionId'],'productId':'m5stack-u202','beforeProfile':u['preconditionDefinition'],'profile':u['afterDefinition'],'factorySha256':a.factory_sha256},ensure_ascii=False));shutil.copy2(Path(__file__).with_name('m5stack-u202-factory-20261202.html'),F/'m5stack-u202-factory-20261202.html');print('Owned source fixture prepared with pinned factory',a.factory_sha256)
