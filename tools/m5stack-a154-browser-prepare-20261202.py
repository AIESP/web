#!/usr/bin/env python3
"""Owned exact70594/528 A154 actualfactory replay site with conservative readonly kit observations."""
import argparse,copy,json,hashlib,shutil
from pathlib import Path
p=argparse.ArgumentParser()
for k in ['runtime-root','baseline-root','evidence','out']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--input-plan',type=Path)
a=p.parse_args();assert not a.out.exists();E=a.evidence;planPath=a.input_plan or E/'a154-change-plan-draft.json';d=json.loads(planPath.read_bytes());assert hashlib.sha256((a.runtime_root/'web/platform/manufacturer-model.js').read_bytes()).hexdigest()=='52862602a72faccc27a2ef5f8ca8557a5d6031bbf3fd6e2fde9be2523ce32ca2';P=a.out/'web/platform';P.mkdir(parents=True)
for f in(a.runtime_root/'web/platform').glob('*.js'):shutil.copy2(f,P/f.name)
for n in ['vendor','locales']:shutil.copytree(a.runtime_root/'web/platform'/n,P/n)
(P/'catalog').mkdir();shutil.copy2(a.baseline_root/'catalog-accessories.json',P/'catalog/accessories.json');B=a.baseline_root/'web/platform/assets'/d['itemId']
for suffix in ['','-before']:
 O=P/'assets'/(d['itemId']+suffix);shutil.copytree(B,O)
 if not suffix:
  for x in d['finalAssets']:src=E/x['source'];assert hashlib.sha256(src.read_bytes()).hexdigest()==x['sha256'];shutil.copy2(src,O/src.name)
u=d['accessoryConnectionUpdates'];before=u['preconditionDefinition'];after=copy.deepcopy(before)
for x in u['existingPortMerges']:next(q for q in after['ports']if q['id']==x['portId']).update(x['merge'])
for q in u['addSourceBoundPorts']:assert not any(x['id']==q['id']for x in after['ports']);after['ports'].append(q)
assert after.get('displayPorts')==u['displayPortsBefore'];after['displayPorts']=u['addDisplayOnlyPorts'];F=a.out/'tools/alias-fixtures';F.mkdir(parents=True);(F/'m5stack-a154-profile.json').write_text(json.dumps({'itemId':d['itemId'],'beforeProfile':before,'profile':after},ensure_ascii=False,indent=2)+'\n');shutil.copy2(Path(__file__).with_name('m5stack-a154-factory-20261202.html'),F/'m5stack-a154-factory-20261202.html');print('Prepared owned70594/528 replay, no adoption.')
