#!/usr/bin/env python3
"""Compare fresh complete production renderer exports with retained accepted inputs.

Use export-m5-legacy-review-v2.mjs into a new directory first. Fixture payloads and
original renderer receipts remain unchanged; this checker never renders or loads
old Git objects. Only own sourceFile/sourceModelFile paths are rebased by basename,
with actual texture bytes matched independently against the captured asset ledger.
"""
import argparse,gzip,hashlib,json
from pathlib import Path
R=Path(__file__).resolve().parents[1];E=R/'docs/platform/evidence/m5-accessory-delivery045-main'
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_bytes())
def normal(x):
 if isinstance(x,dict):return{k:Path(v).name if k in ['sourceFile','sourceModelFile']and isinstance(v,str)else normal(v)for k,v in x.items()}
 if isinstance(x,list):return[normal(v)for v in x]
 return x
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--current-scenes',type=Path,required=True);a=p.parse_args();proof=read(E/'integration-identity.json');ledger={Path(r['file']).parts[-2:][0]+'/'+Path(r['file']).name:r for r in proof['currentAssetBlobs']}
 for r in read(E/'accepted-input-fixtures.json')['files']:
  b=(E/r['file']).read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256']
 for r in proof['models']:
  ident=r['id'];asset=R/'web/platform/assets'/ident;old=json.loads(gzip.decompress((E/(ident+'-accepted-scene.json.gz')).read_bytes()));new=read(a.current_scenes/(ident+'.json'));assert sha((asset/'model.json').read_bytes())==old['modelSha256']==new['modelSha256']==r['modelSha256'];assert normal(old)==normal(new),'Complete actual renderer input changed: '+ident
  for t in old['textures']:
   if'sourceFile'in t:
    name=Path(t['sourceFile']).name;b=(asset/name).read_bytes();record=ledger[ident+'/'+name];assert len(b)==record['bytes']and sha(b)==record['sha256']
  receipt=read(E/(ident+'-accepted-render-receipt.json'));model=next(m for m in receipt['models']if m['id']==ident);assert model['modelSha256']==r['modelSha256'];print(ident,'complete original/current renderer inputs identical')
 print('5 reviewed existing identities; no old Git or source checkout needed; no new rendering/GPU or guest acceptance')
if __name__=='__main__':main()
