#!/usr/bin/env python3
"""Owned K151 inspection replay: exact7fe before plus independent2metadata after, no sharedwrites."""
import argparse,json,hashlib,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--runtime-root',type=Path,required=True);p.add_argument('--before-assets',type=Path,required=True);p.add_argument('--product',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();assert not a.out.exists();E=a.evidence;d=json.loads((E/'k151-inspection-change-plan.json').read_bytes());receipt=json.loads((E/'k151-inspection-browser-final.json').read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for r in receipt['variants'][1]['runtimeSources']:assert sha(a.runtime_root/r['path'])==r['sha256'],r['path']
for path,h in d['preconditions'].items():assert sha(a.before_assets/Path(path).name)==h
P=a.out/'web/platform';P.mkdir(parents=True)
for f in(a.runtime_root/'web/platform').glob('*.js'):shutil.copy2(f,P/f.name)
shutil.copytree(a.runtime_root/'web/platform/vendor',P/'vendor')
for suffix in ['','-before']:
 D=P/'assets'/('m5stack-k151'+suffix);shutil.copytree(a.before_assets,D)
 if not suffix:
  for r in d['finalAssets']:f=E/r['source'];assert sha(f)==r['sha256'];shutil.copy2(f,D/f.name)
shutil.copy2(a.product,a.out/'product.json');shutil.copy2(E/'k151-wiring-source-check.json',a.out/'source-check.json');shutil.copy2(Path(__file__).with_name('m5stack-k151-inspection-browser-20261202.html'),a.out/'index.html');print('Prepared owned18847 browserroot; actualruntime andbefore/afterSHA guards passed. Useownheadlesswrapper, closebrowserandserverafterchecks.')
