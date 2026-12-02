#!/usr/bin/env python3
"""Owned U226 normal-factory fixture; production common exact8cc conditional SHA guard."""
import argparse,copy,json,hashlib,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--runtime-root',type=Path,required=True);p.add_argument('--baseline-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--input-plan',type=Path);a=p.parse_args();assert not a.out.exists(),'Freshowned directory required';E=a.evidence;d=json.loads((a.input_plan or E/('u226-change-plan.json'if(E/'u226-change-plan.json').exists()else'u226-change-plan-draft.json')).read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(a.runtime_root/'web/platform/manufacturer-model.js')=='8cc5032e5bd4e944224d02768e3ec024a4a322ad63d4ee315ee5c3a578babe8b';P=a.out/'web/platform';P.mkdir(parents=True)
for f in(a.runtime_root/'web/platform').glob('*.js'):shutil.copy2(f,P/f.name)
for n in['vendor','locales']:shutil.copytree(a.runtime_root/'web/platform'/n,P/n)
(P/'catalog').mkdir();shutil.copy2(a.baseline_root/'catalog-accessories.json',P/'catalog/accessories.json');B=a.baseline_root/'web/platform/assets'/d['itemId']
for suffix in['','-before']:
 out=P/'assets'/(d['itemId']+suffix);shutil.copytree(B,out)
 if not suffix:
  for r in d['finalAssets']:f=E/r['source'];assert sha(f)==r['sha256'];shutil.copy2(f,out/f.name)
F=a.out/'tools/alias-fixtures';F.mkdir(parents=True);before=d['accessoryConnectionUpdates']['preconditionDefinition'];after=copy.deepcopy(before)
for u in d['accessoryConnectionUpdates']['ports']:next(x for x in after['ports']if x['id']==u['portId']).update(u['merge'])
(F/'m5stack-u226-profile.json').write_text(json.dumps({'itemId':d['itemId'],'beforeProfile':before,'profile':after}));shutil.copy2(Path(__file__).with_name('m5stack-u226-factory-20261202.html'),F/'m5stack-u226-factory-20261202.html');print('Prepared exact8cc conditional owned fixture; not central adoption.')
