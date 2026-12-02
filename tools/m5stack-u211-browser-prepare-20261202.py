#!/usr/bin/env python3
"""Owned reproducible U211 normal-factory fixture; complete profile generated from exact plan."""
import argparse,copy,json,hashlib,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--runtime-root',type=Path,required=True);p.add_argument('--baseline-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();assert not a.out.exists(),'Use a fresh owned directory';E=a.evidence;d=json.loads((E/'u211-change-plan.json').read_bytes());receipt=json.loads((E/'u211-normal-factory-browser-final.json').read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for r in receipt['runtimeSources']:assert sha(a.runtime_root/r['path'])==r['sha256'],r['path']
P=a.out/'web/platform';P.mkdir(parents=True)
for f in(a.runtime_root/'web/platform').glob('*.js'):shutil.copy2(f,P/f.name)
for name in ['vendor','locales']:shutil.copytree(a.runtime_root/'web/platform'/name,P/name)
(P/'catalog').mkdir();shutil.copy2(a.baseline_root/'catalog-accessories.json',P/'catalog/accessories.json');B=a.baseline_root/'web/platform/assets'/d['itemId']
for suffix in ['','-before']:
 out=P/'assets'/(d['itemId']+suffix);shutil.copytree(B,out)
 if not suffix:
  for r in d['finalAssets']:f=E/r['source'];assert sha(f)==r['sha256'];shutil.copy2(f,out/f.name)
F=a.out/'tools/alias-fixtures';F.mkdir(parents=True);before=d['accessoryConnectionUpdates']['preconditionDefinition'];after=copy.deepcopy(before)
for u in d['accessoryConnectionUpdates']['ports']:next(x for x in after['ports']if x['id']==u['portId']).update(u['merge'])
(F/'m5stack-u211-profile.json').write_text(json.dumps({'itemId':d['itemId'],'beforeProfile':before,'profile':after}));shutil.copy2(Path(__file__).with_name('m5stack-u211-factory-20261202.html'),F/'m5stack-u211-factory-20261202.html');print('Prepared owned browserroot; staticruntimeSHA guards passed. Serveonly ownHTTP18849, use taskownedheadlessPlaywrightwrapper, closeitandstopserverafterchecking.')
