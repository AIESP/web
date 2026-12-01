#!/usr/bin/env python3
"""Strict schemas/own references/raw facets and every-file offline reconstruction."""
import argparse,hashlib,importlib.util,json,pathlib,struct,tempfile
import numpy as np
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
R=pathlib.Path(__file__).resolve().parents[1];q=argparse.ArgumentParser();q.add_argument('id');a=q.parse_args();A=R/'web/platform/assets'/a.id;D=R/'docs/platform/evidence'/a.id/'functional-five';D.mkdir(parents=True,exist_ok=True);sha=lambda b:hashlib.sha256(b).hexdigest();mb=(A/'model.json').read_bytes();m=json.loads(mb);p=json.loads((A/'model-plan.json').read_bytes());kb=(R/'web/platform/knowledge'/(a.id+'.json')).read_bytes();k=json.loads(kb);schemas={q.name:json.loads(q.read_bytes())for q in(R/'web/platform/schemas').glob('*.json')};registry=Registry().with_resources((n,Resource.from_contents(v))for n,v in schemas.items());Draft202012Validator(schemas['knowledge.schema.json'],registry=registry,format_checker=FormatChecker()).validate(k);Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=registry,format_checker=FormatChecker()).validate(p['candidate'])
def refs(v,known):
 if isinstance(v,dict):
  if 'sourceIds'in v:assert set(v['sourceIds'])<=known,(v.get('id'),set(v['sourceIds'])-known)
  for x in v.values():refs(x,known)
 elif isinstance(v,list):
  for x in v:refs(x,known)
for doc,sources in[(m,m['provenance']['sources']),(k,k['sources'])]:
 ids={x['id']for x in sources};assert len(ids)==len(sources);refs(doc,ids)
for f,h in m['artifacts'].items():assert sha((A/f).read_bytes())==h,f
for s in m['provenance']['sources']:
 if (A/s['archiveName']).exists():
  b=(A/s['archiveName']).read_bytes();assert len(b)==s['bytes']and sha(b)==s['sha256']
 else:assert 'intentionally not mirrored'in s['notes'],'Absent original must be explicit retention boundary'
for item in p['inputs']:
 b=(A/item['file']).read_bytes();assert len(b)==item['bytes']and sha(b)==item['sha256']
native=[];binary=(A/'geometry.bin').read_bytes();assert len(p.get('native',[]))==len(m['parts'])
for spec,part in zip(p.get('native',[]),m['parts']):
 b=(A/spec['sourceFile']).read_bytes();ids=spec['rawFaceIndices'];raw=np.array([struct.unpack_from('<12fH',b,84+50*i)[3:12]for i in ids]).reshape(-1,3,3);M=np.array(spec['matrixRows']);expected=raw@M[:3,:3].T+M[:3,3];values=np.frombuffer(binary,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,3,6);actual=values[:,:,:3].astype(np.float64);normal=values[:,:,3:].astype(np.float64);error=float(abs(actual-expected).max());assert error<.0001;cross=np.cross(actual[:,1]-actual[:,0],actual[:,2]-actual[:,0]);direction=cross/np.linalg.norm(cross,axis=1)[:,None];assert np.max(abs(np.linalg.norm(normal,axis=2)-1))<1e-6;hemisphere=float((normal*direction[:,None,:]).sum(2).min());assert hemisphere>0;volume=float(np.einsum('ij,ij->i',actual[:,0],np.cross(actual[:,1],actual[:,2])).sum()/6);assert volume>0
 native.append(dict(part=part['name'],sourceFaces=len(ids),maxOriginalTransformedVertexErrorMm=error,minimumCornerNormalFaceHemisphereDot=hemisphere,signedVolumeMm3=volume,sourceSha256=sha(b),scale=1))
spec=importlib.util.spec_from_file_location('functionalBuilder',R/'tools/rebuild-m5-functional-five.py');builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder);files=[]
with tempfile.TemporaryDirectory(prefix='functional-offline-')as t:
 out=pathlib.Path(t)/'out';rk,entry,rm=builder.build(A,out);expected=set(m['artifacts'])|{'model.json','model-plan.json'};assert{f.name for f in out.iterdir()if f.is_file()}==expected
 for f in sorted(expected):
  b=(out/f).read_bytes();assert b==(A/f).read_bytes(),f;files.append(dict(file=f,bytes=len(b),sha256=sha(b)))
 assert builder.encoded(rk)==kb and entry==p['candidate']and rm==m
report={'schemaVersion':'1','id':a.id,'checkerSha256':sha(pathlib.Path(__file__).read_bytes()),'modelSha256':sha(mb),'geometrySha256':sha(binary),'knowledgeSha256':sha(kb),'strictDraft202012KnowledgeAndCandidateFormatChecker':'passed','knowledgeSchemaSha256':sha((R/'web/platform/schemas/knowledge.schema.json').read_bytes()),'catalogSchemaSha256':sha((R/'web/platform/schemas/catalog.schema.json').read_bytes()),'ownNestedSourceReferences':'passed','sourceFilesAndExplicitRetentionBoundary':'passed','nativeSourceFaceProof':native,'offlineEveryFileAndKnowledgeByteExact':True,'offlineFileCount':len(files),'files':files,'scope':'Model bytes/source/schema only. No new electrical/pin1/mating/guest/GPU/hardware certification.'};(D/'strict-offline-native-check.json').write_text(json.dumps(report,indent=2)+'\n');print(a.id,len(files),'assets + KB byteexact; strict candidate/K, ownrefs,',sum(x['sourceFaces']for x in native),'source faces')
