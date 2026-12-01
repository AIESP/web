#!/usr/bin/env python3
"""Actual raw triangles and the two real loader-created M149 PCB plate solids."""
import argparse,json,pathlib,hashlib
import numpy as np,trimesh
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--scene',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
R=pathlib.Path(__file__).resolve().parents[1];A=R/'web/platform/assets/m5stack-module-lora1262-m149';m=json.loads((A/'model.json').read_text());data=(A/m['binary']).read_bytes();raw=[]
for part in m['parts']:
    v=np.frombuffer(data,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,6);err=float(np.max(np.abs(np.linalg.norm(v[:,3:],axis=1)-1)));assert err<2e-6
    mesh=trimesh.Trimesh(vertices=v[:,:3].astype('float64'),faces=np.arange(len(v)).reshape(-1,3),process=True);assert mesh.is_watertight and mesh.volume>0,part['name'];raw.append(dict(name=part['name'],watertight=True,positiveVolumeMm3=float(mesh.volume),unitNormalMaxError=err))
s=json.loads(a.scene.read_text());assert s['modelSha256']==sha(A/'model.json');boards=[]
for name in ['pcb-main','pcb-stamp']:
    g=next(g for g in s['geometry']if g['name']==name);v=np.array(g['vertices'],dtype=float).reshape(-1,3);faces=np.array(g['index']if g['index']is not None else list(range(len(v)))).reshape(-1,3);mesh=trimesh.Trimesh(vertices=v,faces=faces,process=True);assert mesh.is_watertight and mesh.volume>0,name;boards.append(dict(name=name,actualLoaderPlate=True,watertight=True,positiveVolumeMm3=float(mesh.volume),boundsMm=mesh.bounds.tolist(),triangles=len(faces)))
report=dict(modelSha256=sha(A/'model.json'),geometrySha256=hashlib.sha256(data).hexdigest(),rawClosedPositiveSolids=len(raw),rawParts=raw,actualDerivedPCBClosedPositiveSolids=len(boards),derivedBoards=boards,actualCompleteSceneSha256=sha(a.scene),method='Independent trimesh check of literal f32 raw binary and actual public JS loader plate geometry; excludes flat photo/UNKNOWN surfaces. Closed positive geometry is not manufacturing CAD or fit verification.')
write(a.output,report);print(json.dumps({k:report[k]for k in ['modelSha256','rawClosedPositiveSolids','actualDerivedPCBClosedPositiveSolids']}))
