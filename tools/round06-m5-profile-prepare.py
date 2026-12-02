#!/usr/bin/env python3
"""Restore generated normal-factory profile fixtures from hydrated stage contracts.
Does not launch a browser, adopt catalogs, or claim historical GPU equivalence.
"""
import argparse,copy,hashlib,json,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--hydrated-root',type=Path,required=True);p.add_argument('--runtime-root',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();assert not a.output.exists();a.output.mkdir(parents=True);E=a.hydrated_root/'docs/platform/evidence/ports-m5stack-20261201';F=a.output/'tools/alias-fixtures';F.mkdir(parents=True)
for token in ['u206','u207','u209','u210','u211']:
 d=json.loads((E/(token+'-change-plan.json')).read_bytes());u=d['accessoryConnectionUpdates'];before=u['preconditionDefinition'];after=copy.deepcopy(before)
 for op in u['ports']:next(x for x in after['ports'] if x['id']==op['portId']).update(op['merge'])
 b=json.dumps({'itemId':d['itemId'],'beforeProfile':before,'profile':after}).encode();(F/('m5stack-'+token+'-profile.json')).write_bytes(b);src=a.hydrated_root/'tools'/('m5stack-'+token+'-factory-20261202.html');shutil.copy2(src,F/src.name)
helper=a.runtime_root/'tools/alias-fixtures/accessory-source-aliases.js';expected='700f460ed7eb457c3329d1485c6034d61176cbb0e5d52aa119cbe4de28bc9892';assert hashlib.sha256(helper.read_bytes()).hexdigest()==expected,'Historical helper SHA mismatch; do not silently substitute current code';shutil.copy2(helper,F/helper.name)
print(json.dumps({'profiles':5,'scope':'source-equivalent generated profiles; original historical raw fixture bytes not independently re-signed','runtimeAndAssets':'caller must supply byte-bound runtime/material inputs from each replay receipt; no firmware executed'}))
