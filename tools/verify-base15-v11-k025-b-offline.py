#!/usr/bin/env python3
"""Two genuine empty outputs, every byte and actual float32 closed-solid validation."""
import argparse,pathlib,json,hashlib,numpy as np,trimesh
p=argparse.ArgumentParser();p.add_argument('--reference',type=pathlib.Path,required=True);p.add_argument('--rebuilt',type=pathlib.Path,action='append',required=True);p.add_argument('--receipt',type=pathlib.Path,required=True);a=p.parse_args();assert len(a.rebuilt)==2;sha=lambda b:hashlib.sha256(b).hexdigest();files=sorted(p.name for p in a.reference.iterdir()if p.is_file());rows=[]
for name in files:
 b=(a.reference/name).read_bytes()
 for folder in a.rebuilt:
  assert files==sorted(p.name for p in folder.iterdir()if p.is_file());assert b==(folder/name).read_bytes(),name
 rows.append(dict(file=name,bytes=len(b),sha256=sha(b)))
m=json.loads((a.reference/'model.json').read_text());raw=(a.reference/'geometry.bin').read_bytes();parts=[]
for part in m['parts']:
 v=np.frombuffer(raw,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,6);assert np.isfinite(v).all();err=float(abs(np.linalg.norm(v[:,3:],axis=1)-1).max());assert err<1e-5,part['name'];points,index=np.unique(v[:,:3],axis=0,return_inverse=True);mesh=trimesh.Trimesh(vertices=points,faces=index.reshape(-1,3),process=False);assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>0,part['name'];parts.append(dict(name=part['name'],watertight=True,positiveSignedVolumeMm3=float(mesh.volume),unitNormalError=err))
assert len(parts)==123;r=dict(modelSha256=sha((a.reference/'model.json').read_bytes()),twoActualEmptyDirectoryBuildsAllOutputsIdentical=True,offlineFiles=rows,generatedClosedPositiveSolids=len(parts),parts=parts);a.receipt.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(dict(modelSha256=r['modelSha256'],twoActualEmptyBuilds=True,allFileBytesEqual=len(files),closedPositiveFloat32Solids=len(parts))))
