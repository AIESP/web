#!/usr/bin/env python3
"""Compare complete prior/current render inputs for unchanged objects.

For LAN/DMX compare the complete canonical payload. For the3 changed modules
compare all31 topcarrier/pins geometry/UV and every full material/transform
record in original/gold/purple and expanded views. No modelSHA stripping is
used to claim whole-model equality for these3 changed models.
"""
import argparse,gzip,hashlib,json
from pathlib import Path
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--repo',type=Path,required=True);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--write',type=Path,required=True);a=ap.parse_args();r=a.repo.resolve();ev=r/'docs/platform/evidence/accessory-expansion-batch54';before=ev/'negatives/mbus-lower-pose-before';prefix=str(r)+'/'
def normalize(o):
 if isinstance(o,str):return '$REPO/'+o[len(prefix):]if o.startswith(prefix)else o
 if isinstance(o,list):return [normalize(v)for v in o]
 if isinstance(o,dict):return {k:normalize(v)for k,v in o.items()}
 return o
canonical=lambda d:json.dumps(d,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode();sha=lambda b:hashlib.sha256(b).hexdigest();rows=[]
for e in json.loads((r/'docs/platform/research/accessory-batch54-entries.json').read_text()):
 id=e['id'];new=normalize(json.loads((a.scenes/(id+'.json')).read_text()));old=json.loads(gzip.decompress((before/(id+'-actual-scene.json.gz')).read_bytes()))
 if e['sku']in['K012-B-V12','M128']:
  left,right=canonical(old),canonical(new);assert left==right
  rows.append(dict(id=id,scope='Complete normalized actual render payload byte identity; only exact repository path prefix normalized, no fields removed',beforeSha256=sha(left),afterSha256=sha(right),identical=True,newCpuViews=0,reusedCpuViews=12 if e['sku']=='K012-B-V12'else 21));continue
 names={q['name']for q in new['geometry']if q['name']=='mbus-top-carrier'or q['name'].startswith('mbus-pin-')};assert len(names)==31
 def upper(d):return dict(geometry=[q for q in d['geometry']if q['name']in names],variants={k:[q for q in v if q['name']in names]for k,v in d['variants'].items()},expanded=[q for q in d['expanded']if q['name']in names])
 left,right=canonical(upper(old)),canonical(upper(new));assert left==right
 rows.append(dict(id=id,scope='All31 top carrier/pin meshes/UV plus complete original/gold/purple/expanded transforms and materials unchanged',beforeSha256=sha(left),afterSha256=sha(right),identical=True,partCount=31))
a.write.write_text(json.dumps(dict(schemaVersion='1',historicalSourceCommit='abc1717ff921637b0728a1b0aa087d002f630654',normalization='Exact resolved repository prefix only, as capture-review-inputs.py; UTF8 ensure_ascii=False sortedkeys compactJSON',results=rows),indent=2)+'\n');print('Unchanged complete LAN/DMX payloads and3x31 top M-Bus object records verified')
