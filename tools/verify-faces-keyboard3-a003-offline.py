#!/usr/bin/env python3
"""Independent rawfloat32 solids and every byte of an empty-output rebuild."""
import argparse,pathlib,json,hashlib,numpy as np,trimesh
p=argparse.ArgumentParser();p.add_argument('--reference',type=pathlib.Path,required=True);p.add_argument('--rebuilt',type=pathlib.Path,required=True);p.add_argument('--receipt',type=pathlib.Path,required=True);a=p.parse_args();sha=lambda b:hashlib.sha256(b).hexdigest();files=sorted(x.name for x in a.reference.iterdir()if x.is_file());assert files==sorted(x.name for x in a.rebuilt.iterdir()if x.is_file());rows=[]
for name in files:
 b=(a.reference/name).read_bytes();assert b==(a.rebuilt/name).read_bytes(),name;rows.append(dict(file=name,bytes=len(b),sha256=sha(b)))
m=json.loads((a.reference/'model.json').read_text());raw=(a.reference/'geometry.bin').read_bytes();parts=[]
for part in m['parts']:
 if 'byteOffset'not in part:continue
 v=np.frombuffer(raw,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,6);assert np.isfinite(v).all();err=float(abs(np.linalg.norm(v[:,3:],axis=1)-1).max());assert err<1e-5,part['name'];xyz=v[:,:3];points,index=np.unique(xyz,axis=0,return_inverse=True);mesh=trimesh.Trimesh(vertices=points,faces=index.reshape(-1,3),process=False);assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>0,part['name'];parts.append(dict(name=part['name'],watertight=True,positiveSignedVolumeMm3=float(mesh.volume),unitNormalError=err))
assert len(parts)==166;a.receipt.write_text(json.dumps(dict(modelSha256=sha((a.reference/'model.json').read_bytes()),offlineAllOutputsIdentical=True,offlineFiles=rows,generatedClosedPositiveSolids=len(parts),parts=parts),indent=2)+'\n');print(len(files),'every output byte identical;',len(parts),'closed positive solids')
