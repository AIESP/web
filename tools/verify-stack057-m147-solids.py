#!/usr/bin/env python3
"""Actual raw binary M147 solids, not declared CAD or fit evidence."""
import argparse,json,pathlib
import numpy as np,trimesh
from accessory_expansion_asset import write,sha
R=pathlib.Path(__file__).resolve().parents[1];A=R/'web/platform/assets/m5stack-module-asr-m147'
p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--asset',type=pathlib.Path,default=A);args=p.parse_args();A=args.asset;m=json.loads((A/'model.json').read_text());binary=(A/m['binary']).read_bytes();parts=[]
for part in m['parts']:
 v=np.frombuffer(binary,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,6);norm=float(np.max(np.abs(np.linalg.norm(v[:,3:],axis=1)-1)));assert norm<2e-6
 mesh=trimesh.Trimesh(vertices=v[:,:3].astype('float64'),faces=np.arange(len(v)).reshape(-1,3),process=True);assert mesh.is_watertight,part['name'];assert mesh.volume>0,part['name'];parts.append(dict(name=part['name'],watertight=True,positiveVolumeMm3=float(mesh.volume),unitNormalMaxError=norm))
write(args.output,dict(modelSha256=sha(A/'model.json'),generatedClosedPositiveSolids=len(parts),parts=parts,method='Actual current binary raw triangles merged by trimesh; unit normal, positive signedvolume and closedness. Derived sourceplanes/PCB plates separately instantiated by actual JSloader. No manufacturingCAD/physicalmating acceptance.'));print(len(parts))
