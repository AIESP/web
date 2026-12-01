#!/usr/bin/env python3
"""Offline functional-resource model producer, immutable native STL face IDs.

No network, component re-discovery, scaling, private Git objects or input mutation.
Source-defined derived geometry is assembled by the actual declarative Three loader.
"""
import argparse,copy,hashlib,json,math,pathlib,struct
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[1]
def sha(b):return hashlib.sha256(b).hexdigest()
def encoded(v):return (json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
def put(p,v):p.write_bytes(encoded(v))
def build(source,out):
 source=pathlib.Path(source);out=pathlib.Path(out)
 if source.resolve()==out.resolve():raise ValueError('Rebuild into an independent output directory')
 if out.exists()and any(out.iterdir()):raise ValueError('Output must be empty')
 planBytes=(source/'model-plan.json').read_bytes();p=json.loads(planBytes);out.mkdir(parents=True,exist_ok=True)
 for item in p['inputs']:
  assert pathlib.Path(item['file']).name==item['file'],'Only declared flat local inputs'
  b=(source/item['file']).read_bytes();assert sha(b)==item['sha256']and len(b)==item['bytes'],item['file'];(out/item['file']).write_bytes(b)
 parts=[];buffers=[];offset=0
 for n in p.get('native',[]):
  b=(source/n['sourceFile']).read_bytes();count=struct.unpack_from('<I',b,80)[0];assert len(b)==84+50*count
  raw=np.array([struct.unpack_from('<12fH',b,84+50*i)[3:12]for i in range(count)],dtype=np.float64).reshape(-1,3,3);ids=n['rawFaceIndices'];assert len(set(ids))==len(ids)and all(0<=i<count for i in ids)
  M=np.array(n['matrixRows'],dtype=np.float64);assert np.max(abs(M[3]-[0,0,0,1]))<1e-12 and np.max(abs(M[:3,:3].T@M[:3,:3]-np.eye(3)))<1e-12 and abs(np.linalg.det(M[:3,:3])-1)<1e-12,'Rigid transforms only'
  tri=raw[ids]@M[:3,:3].T+M[:3,3];cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);length=np.linalg.norm(cross,axis=1);assert min(length)>1e-12;normal=cross/length[:,None];adj={}
  for i,t in enumerate(tri):
   for v in t:adj.setdefault(tuple(v),[]).append(i)
  values=[]
  for i,t in enumerate(tri):
   for v in t:
    neighbors=[j for j in adj[tuple(v)]if float(normal[j]@normal[i])>=math.cos(math.pi/4)-1e-12];smooth=cross[neighbors].sum(0);smooth/=np.linalg.norm(smooth);assert smooth@normal[i]>0;values.extend([*v,*smooth])
  data=np.asarray(values,dtype='<f4').tobytes();part={k:copy.deepcopy(v)for k,v in n.items()if k not in['sourceFile','matrixRows','rawFaceIndices']};part.update(byteOffset=offset,vertexCount=len(tri)*3,boundsMm=[tri.reshape(-1,3).min(0).tolist(),tri.reshape(-1,3).max(0).tolist()],sourceFaceCount=len(ids),sourceFaceIdsSha256=sha(encoded(ids)));parts.append(part);buffers.append(data);offset+=len(data)
 (out/'geometry.bin').write_bytes(b''.join(buffers));m=copy.deepcopy(p['metadata']);m.update(schemaVersion='1',unit='mm',binary='geometry.bin',strideFloats=6,parts=parts)
 m['provenance']['rebuild']={'builder':'tools/rebuild-m5-functional-five.py','builderSha256':sha(pathlib.Path(__file__).read_bytes()),'planSha256':sha(planBytes),'requirements':'tools/requirements-model-functional-five.txt','requirementsSha256':sha((ROOT/'tools/requirements-model-functional-five.txt').read_bytes()),'nativeMethod':'Frozen original binary-STL face IDs, exact rigid source transform and deterministic area-weighted corner normals within a45degree crease; no split/reordering/scaling during rebuild.'}
 m['artifacts']={f.name:sha(f.read_bytes())for f in sorted(out.iterdir())if f.is_file()};put(out/'model.json',m);(out/'model-plan.json').write_bytes(planBytes);return copy.deepcopy(p['knowledge']),copy.deepcopy(p['candidate']),m
if __name__=='__main__':
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('id');a.add_argument('--output',type=pathlib.Path,required=True);a.add_argument('--write-knowledge',type=pathlib.Path);a.add_argument('--write-entry',type=pathlib.Path);a=a.parse_args();k,e,m=build(ROOT/'web/platform/assets'/a.id,a.output)
 if a.write_knowledge:put(a.write_knowledge,k)
 if a.write_entry:put(a.write_entry,e)
 print(a.id,sha((a.output/'model.json').read_bytes()),sum(q['vertexCount']//3 for q in m['parts']),'native faces')
