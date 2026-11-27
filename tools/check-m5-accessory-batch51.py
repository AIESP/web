#!/usr/bin/env python3
"""Strict schema + own-source + final artifact checks for five source051 models."""
import hashlib,importlib.metadata,json,pathlib,platform
import numpy as np
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
R=pathlib.Path(__file__).resolve().parents[1];sha=lambda b:hashlib.sha256(b).hexdigest()
config=json.loads((R/'docs/platform/research/m5-accessory-batch51-rebuild-plan.json').read_bytes());schemas={p.name:json.loads(p.read_bytes())for p in(R/'web/platform/schemas').glob('*.json')};reg=Registry().with_resources((k,Resource.from_contents(v))for k,v in schemas.items());kv=Draft202012Validator(schemas['knowledge.schema.json'],registry=reg,format_checker=FormatChecker());av=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=reg,format_checker=FormatChecker());rows=[]
def refs(d,own,path='$'):
 if isinstance(d,dict):
  if 'sourceIds'in d:assert set(d['sourceIds'])<=own,(path,set(d['sourceIds'])-own)
  for k,v in d.items():refs(v,own,path+'.'+k)
 elif isinstance(d,list):
  for i,v in enumerate(d):refs(v,own,path+'['+str(i)+']')
for x in config['items']:
 id=x['id'];A=R/'web/platform/assets'/id;K=json.loads((R/'web/platform/knowledge'/(id+'.json')).read_bytes());kv.validate(K);known={s['id']for s in K['sources']};assert len(known)==len(K['sources']);refs(K,known)
 P=json.loads((A/'model-plan.json').read_bytes());M=json.loads((A/'model.json').read_bytes());own={s['id']for s in M['provenance']['sources']};assert own==known;refs(P,own);refs(M,own)
 for s in K['sources']:
  f=A/s['archiveName'];b=f.read_bytes();assert sha(b)==s['sha256']and len(b)==s['bytes'],(id,s['id'])
 for f,h in M['artifacts'].items():assert sha((A/f).read_bytes())==h,(id,f)
 assert M['provenance']['rebuild']['planSha256']==sha((A/'model-plan.json').read_bytes())
 for filename,field in [('rebuild-m5-accessory-batch51.py','builderSha256'),('rebuild-m5-stack-accessory-batch5.py','primitiveHelperSha256'),('requirements-model-batch51.txt','requirementsSha256')]:assert M['provenance']['rebuild'][field]==sha((R/'tools'/filename).read_bytes())
 binary=(A/'geometry.bin').read_bytes();count=0
 for p in M['parts']:
  assert p['byteOffset']==count*24;assert p['vertexCount']%3==0
  data=np.frombuffer(binary,dtype='<f4',count=p['vertexCount']*6,offset=p['byteOffset']).reshape(-1,6);assert np.isfinite(data).all();tri=data[:,:3].reshape(-1,3,3);cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);areas=np.linalg.norm(cross,axis=1);assert np.all(areas>1e-10),(id,p['name'],'degenerate-triangle');norm=data[:,3:].reshape(-1,3,3).mean(1);assert np.all(np.einsum('ij,ij->i',cross,norm)>0),(id,p['name'],'winding/normal');assert not p.get('controlId');count+=p['vertexCount']
 assert count*24==len(binary);assert all(a['allowConnections']is False for a in M['connectorAnchors']);audit=json.loads((R/'docs/platform/evidence'/id/'source-audit.json').read_bytes());assert audit['modelPlanSha256']==sha((A/'model-plan.json').read_bytes())
 rows.append({'id':id,'modelSha256':sha((A/'model.json').read_bytes()),'geometrySha256':sha(binary),'knowledgeSha256':sha((R/'web/platform/knowledge'/(id+'.json')).read_bytes()),'ownSources':len(own),'allNestedOwnSourceReferences':'passed','triangles':count//3,'zeroAreaTriangles':0,'strictDraft202012KnowledgeFormatChecker':'passed','sourceAndArtifactHashes':'passed','allAnchorsDisabled':True})
entries=json.loads((R/'docs/platform/research/m5-accessory-batch51-candidates.json').read_bytes())['items'];assert {e['id']for e in entries}=={x['id']for x in config['items']}
for e in entries:av.validate(e);assert e['model']=={'id':'visual-only','status':'visual-only'}and e['parameters']=={}
result={'schemaVersion':'1','knowledgeSchemaSha256':sha((R/'web/platform/schemas/knowledge.schema.json').read_bytes()),'method':'Actual Draft202012Validator + FormatChecker with unmodified repository schemas; recursive per-model sourceIds subset of own provenance.sources; exact retained source/artifact hashes and nondegenerate float32 winding. No catalog/route changes.','software':{'python':platform.python_version(),**{n:importlib.metadata.version(n)for n in['numpy','trimesh','shapely','jsonschema','referencing','opencv-python-headless','Pillow','scipy','lxml']}},'candidateDefinitions':len(entries),'rows':rows};(R/'docs/platform/evidence/m5-accessory-batch51/strict-check.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(rows,indent=2))
