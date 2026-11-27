#!/usr/bin/env python3
"""Check schema/source consistency for the five electronic/power batch38 candidate definitions.
Pass --entries PATH for an external candidate file; shared catalogs are not edited.
"""
import argparse,hashlib,json,pathlib
import numpy as np
from jsonschema import Draft202012Validator
from referencing import Registry,Resource
R=pathlib.Path(__file__).resolve().parents[1];IDS=['m5stack-unit-ncir2-u150','m5stack-unit-lorawan-eu868-u184','m5stack-unit-glass-u158','m5stack-unit-bldc-driver-u181','m5stack-unit-rollercan-lite-u188']
p=argparse.ArgumentParser();p.add_argument('--entries',type=pathlib.Path);p.add_argument('--ids',nargs='+',choices=IDS);a=p.parse_args();selection=a.ids or IDS;schemas={p.name:json.loads(p.read_text())for p in(R/'web/platform/schemas').glob('*.json')};reg=Registry().with_resources((n,Resource.from_contents(v))for n,v in schemas.items());kv=Draft202012Validator(schemas['knowledge.schema.json'],registry=reg)
for id in selection:
 base=R/'web/platform/assets'/id;k=json.loads((R/'web/platform/knowledge'/(id+'.json')).read_text());kv.validate(k);known={s['id']for s in k['sources']};assert len(known)==len(k['sources'])
 for f in k['facts']+k['unknowns']:
  assert set(f['sourceIds'])<=known,(id,f['id']);assert f['id']!='model-support','Do not cite official hardware docs as proof of simulator support.'
 for s in k['sources']:
  if s.get('archiveName') and(base/s['archiveName']).is_file():
   b=(base/s['archiveName']).read_bytes();assert hashlib.sha256(b).hexdigest()==s['sha256'];assert len(b)==s['bytes']
 m=json.loads((base/'model.json').read_text());b=(base/m['binary']).read_bytes();assert m['strideFloats']==6;assert all(not p.get('controlId') for p in m['parts']);assert all(not p.get('allowConnections') for p in m.get('connectorAnchors',[]));assert 'UNKNOWN' in str(m)
 for file,h in m['artifacts'].items():assert hashlib.sha256((base/file).read_bytes()).hexdigest()==h
 values=np.frombuffer(b,dtype='<f4').reshape(-1,6)
 for part in m['parts']:
  start=part['byteOffset']//24;v=values[start:start+part['vertexCount']];tri=v[:,:3].reshape(-1,3,3);cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);norm=v[:,3:].reshape(-1,3,3).mean(axis=1);assert np.all(np.einsum('ij,ij->i',cross,norm)>=-1e-6),'Stored normals disagree with triangle winding'
 audit=json.loads((R/'docs/platform/evidence'/id/'source-audit.json').read_text());assert audit['modelPlanSha256']==hashlib.sha256((base/'model-plan.json').read_bytes()).hexdigest(),'stale plan hash'
 print(id,'knowledge schema/source/hash checks passed')
if a.entries:
 document=json.loads(a.entries.read_text());Draft202012Validator(schemas['catalog.schema.json'],registry=reg).validate(document)
 av=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=reg)
 for e in document['items']:av.validate(e);assert e['model']['status']=='visual-only'
 assert {e['id']for e in document['items']}==set(IDS)
 print('five candidate accessory definitions passed catalog schema')
