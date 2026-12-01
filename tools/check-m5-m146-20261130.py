#!/usr/bin/env python3
"""Strict repository schemas, own-source hashes, native generated geometry checks."""
import argparse,hashlib,json,pathlib
import numpy as np
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-cc1101-module-m146';p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True);A=R/'web/platform/assets'/ID;sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest();schemas={p.name:json.loads(p.read_text())for p in(R/'web/platform/schemas').glob('*.json')};reg=Registry().with_resources((k,Resource.from_contents(v))for k,v in schemas.items());K=json.loads((R/'web/platform/knowledge'/(ID+'.json')).read_text());Draft202012Validator(schemas['knowledge.schema.json'],registry=reg,format_checker=FormatChecker()).validate(K);C=json.loads((R/'docs/platform/research/m5-m146-20261130-candidate.json').read_text())['items'][0];Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=reg,format_checker=FormatChecker()).validate(C);M=json.loads((A/'model.json').read_text());P=json.loads((A/'model-plan.json').read_text());own={s['id']for s in K['sources']};assert len(own)==len(K['sources']);assert own=={s['id']for s in M['provenance']['sources']};sources=[]
for s in K['sources']:
 path=A/s['archiveName'];assert path.stat().st_size==s['bytes']and sha(path)==s['sha256'],s['id'];sources.append(dict(sourceId=s['id'],file=path.name,bytes=path.stat().st_size,sha256=sha(path)))
def refs(x):
 if isinstance(x,dict):
  if'sourceIds'in x:assert set(x['sourceIds'])<=own,set(x['sourceIds'])-own
  for v in x.values():refs(v)
 elif isinstance(x,list):
  for v in x:refs(v)
for data in[K,M,P]:refs(data)
for file,h in M['artifacts'].items():assert sha(A/file)==h,file
producer=M['provenance']['generator'];assert sha(R/producer['file'])==producer['sha256'];assert sha(A/'model-plan.json')==producer['planSha256'];assert sha(R/producer['helperFile'])==producer['helperSha256'];assert sha(R/producer['generatedNormalsHelperFile'])==producer['generatedNormalsHelperSha256'];binary=(A/'geometry.bin').read_bytes();count=0;flatZ=0;parts=[]
for part in M['parts']:
 assert part['byteOffset']==count*24 and part['vertexCount']%3==0;values=np.frombuffer(binary,dtype='<f4',offset=part['byteOffset'],count=part['vertexCount']*6).reshape(-1,6).astype(float);assert np.isfinite(values).all();tri=values[:,:3].reshape(-1,3,3);normals=values[:,3:].reshape(-1,3,3);cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);area=np.linalg.norm(cross,axis=1);assert np.all(area>1e-10),(part['name'],'zeroarea');assert np.all(np.einsum('ij,ij->i',cross,normals.mean(1))>0),(part['name'],'winding');assert np.allclose(np.linalg.norm(normals,axis=2),1,atol=2e-6);flat=(np.ptp(tri[:,:,2],axis=1)<1e-7)&(np.abs(cross[:,2]/area)>.999999)
 # Check the actual broad envelope planes. A horizontal tangent inside the
 # curvedM5 glyph/USB recess is not an external flatcase-plane specimen.
 planes=[part['boundsMm'][0][2],part['boundsMm'][1][2]]
 if part['name'].startswith('rear-ear-'):planes.append(6.1)
 envelope=np.logical_or.reduce([np.all(np.abs(tri[:,:,2]-z)<1e-6,axis=1)for z in planes]);flat=flat&envelope
 if part['role']!='shell'and part['name']not in['m146-main-pcb-carrier','rfmodule-visible-pcb-carrier']:flat[:]=False
 if flat.any():assert np.all(np.abs(normals[flat,:,2])>.99999),(part['name'],'flat envelope plane bent by averaged holewall normal')
 flatZ+=int(flat.sum());parts.append(dict(name=part['name'],triangles=len(tri),nondegenerate=True,windingAndUnitNormals=True,flatEnvelopeZTriangles=int(flat.sum())));count+=part['vertexCount']
assert count*24==len(binary);assert C['model']==dict(id='visual-only',status='visual-only')and C['parameters']=={};assert all(a['allowConnections']is False for a in M['connectorAnchors']);report=dict(id=ID,modelSha256=sha(A/'model.json'),geometrySha256=sha(A/'geometry.bin'),knowledgeSha256=sha(R/'web/platform/knowledge'/(ID+'.json')),strictSchemaAndFormat=True,allOwnNestedSourceIds=True,sources=sources,triangles=count//3,parts=parts,flatZTrianglesUnbent=flatZ,modelAndCandidatePartial=True,browserGPU=False,guestExecution=False,checkerFile='tools/check-m5-m146-20261130.py',checkerSha256=sha(__file__));(args.output/'strict-check.json').write_text(json.dumps(report,indent=2)+'\n');print('M146 strictKB/candidate/ownsource hashes/flatplanes pass; triangles',count//3,'flatZ',flatZ)
