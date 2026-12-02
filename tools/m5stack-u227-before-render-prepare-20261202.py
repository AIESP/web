#!/usr/bin/env python3
"""Prepare owned normal accessory-factory before renderer; no production aliases or permissions are changed."""
import argparse,hashlib,json,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--runtime-root',type=Path,required=True);p.add_argument('--before',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--factory-sha256',required=True);a=p.parse_args();assert not a.out.exists();P=a.out/'web/platform';P.mkdir(parents=True)
for f in(a.runtime_root/'web/platform').glob('*.js'):shutil.copy2(f,P/f.name)
for n in['vendor','locales']:shutil.copytree(a.runtime_root/'web/platform'/n,P/n)
assert hashlib.sha256((P/'manufacturer-model.js').read_bytes()).hexdigest()==a.factory_sha256;shutil.copytree(a.before/'web/platform/assets/m5stack-chain-switch-u227',P/'assets/m5stack-chain-switch-u227');F=a.out/'tools/alias-fixtures';F.mkdir(parents=True);shutil.copy2(a.before/'accessory.json',F/'m5stack-u227-before-definition.json');shutil.copy2(Path(__file__).with_name('m5stack-u227-before-render-20261202.html'),F/'m5stack-u227-before-render-20261202.html')
