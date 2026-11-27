#!/usr/bin/env python3
"""Check schema/source consistency for the five For Stack candidate definitions.
Pass --entries PATH for an external candidate file; shared catalogs are not edited.
"""
import argparse,hashlib,json,pathlib
from jsonschema import Draft202012Validator
from referencing import Registry,Resource
R=pathlib.Path(__file__).resolve().parents[1];IDS=['m5stack-module-bus-m024','m5stack-module-extport-core2-m123','m5stack-module-proto-m001','m5stack-module-proto132-m032','m5stack-module-servo2-m014b']
p=argparse.ArgumentParser();p.add_argument('--entries',type=pathlib.Path);a=p.parse_args();schemas={p.name:json.loads(p.read_text())for p in(R/'web/platform/schemas').glob('*.json')};reg=Registry().with_resources((n,Resource.from_contents(v))for n,v in schemas.items());kv=Draft202012Validator(schemas['knowledge.schema.json'],registry=reg)
for id in IDS:
 base=R/'web/platform/assets'/id;k=json.loads((R/'web/platform/knowledge'/(id+'.json')).read_text());kv.validate(k);known={s['id']for s in k['sources']};assert len(known)==len(k['sources'])
 for f in k['facts']+k['unknowns']:
  assert set(f['sourceIds'])<=known,(id,f['id']);assert f['id']!='model-support','Do not cite official hardware docs as proof of simulator support.'
 for s in k['sources']:
  if s.get('archiveName') and(base/s['archiveName']).is_file():
   b=(base/s['archiveName']).read_bytes();assert hashlib.sha256(b).hexdigest()==s['sha256'];assert len(b)==s['bytes']
 m=json.loads((base/'model.json').read_text());b=(base/m['binary']).read_bytes();assert m['strideFloats']==6;assert all(not p.get('controlId') for p in m['parts']);assert all(not p.get('allowConnections') for p in m.get('connectorAnchors',[]));assert 'UNKNOWN' in str(m)
 for file,h in m['artifacts'].items():assert hashlib.sha256((base/file).read_bytes()).hexdigest()==h
 audit=json.loads((R/'docs/platform/evidence'/id/'source-audit.json').read_text());assert audit['modelPlanSha256']==hashlib.sha256((base/'model-plan.json').read_bytes()).hexdigest(),'stale plan hash'
 print(id,'knowledge schema/source/hash checks passed')
if a.entries:
 document=json.loads(a.entries.read_text());Draft202012Validator(schemas['catalog.schema.json'],registry=reg).validate(document)
 av=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=reg)
 for e in document['items']:av.validate(e);assert e['model']['status']=='visual-only'
 assert {e['id']for e in document['items']}==set(IDS)
 print('five candidate accessory definitions passed catalog schema')
