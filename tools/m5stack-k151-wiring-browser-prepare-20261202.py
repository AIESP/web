#!/usr/bin/env python3
"""Prepare owned browser root; never overwrite shared runtime/material paths."""
import argparse,hashlib,json,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--runtime-root',type=Path,required=True);p.add_argument('--baseline-root',type=Path,required=True);p.add_argument('--after',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();assert not a.out.exists(),'Use a fresh owned directory';a.out.mkdir(parents=True);P=a.out/'web/platform';P.mkdir(parents=True);sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();receipt=json.loads((a.evidence/'k151-wiring-browser-final.json').read_bytes())
for x in receipt['variants'][1]['runtimeSources']:assert sha(a.runtime_root/x['path'])==x['sha256'],x['path']
for f in (a.runtime_root/'web/platform').glob('*.js'):shutil.copy2(f,P/f.name)
shutil.copytree(a.runtime_root/'web/platform/vendor',P/'vendor');base=a.baseline_root/'web/platform/assets/m5stack-k151'
for suffix in ['','-before']:
 out=P/'assets'/('m5stack-k151'+suffix);shutil.copytree(base,out)
 if not suffix:
  for f in a.after.iterdir():shutil.copy2(f,out/f.name)
shutil.copy2(a.baseline_root/'product.json',a.out/'product.json');shutil.copy2(a.evidence/'k151-wiring-source-check.json',a.out/'source-check.json');shutil.copy2(Path(__file__).with_name('m5stack-k151-wiring-browser-20261202.html'),a.out/'index.html');print('Prepared owned browser root; run HTTP18845 and the wrapper-owned headless Chrome replay. Runtime six-SHA guards passed.')
