#!/usr/bin/env python3
"""Independent raw closedsolid inspection and empty-directory allfile replay."""
from pathlib import Path
import argparse,json,hashlib,importlib.util,socket
import numpy as np,trimesh
from accessory_expansion_asset import write,sha
p=argparse.ArgumentParser();p.add_argument('--id',required=True);p.add_argument('--producer',required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--report-dir',type=Path,required=True);a=p.parse_args();R=Path(__file__).resolve().parents[1];src=R/'web/platform/assets'/a.id;m=json.loads((src/'model.json').read_text());assert a.id==m['id'];assert sha(R/a.producer)==m['provenance']['reproducer']['sha256'];assert sha(R/'tools/accessory_expansion_asset.py')==m['provenance']['reproducer']['helperSha256'];assert sha(R/m['provenance']['reproducer']['ownHelperFile'])==m['provenance']['reproducer']['ownHelperSha256'];raw=(src/m['binary']).read_bytes();parts=[]
for part in m['parts']:
 v=np.frombuffer(raw,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,6);assert np.isfinite(v).all();vertices,indices=np.unique(v[:,:3],axis=0,return_inverse=True);msh=trimesh.Trimesh(vertices=vertices,faces=indices.reshape(-1,3),process=False);err=float(abs(np.linalg.norm(v[:,3:],axis=1)-1).max());assert msh.is_watertight and msh.is_winding_consistent and msh.volume>0,part['name'];assert err<1e-5;parts.append(dict(name=part['name'],closed=True,consistentWinding=True,positiveVolumeMm3=float(msh.volume),unitNormalMaxError=err))
a.report_dir.mkdir(parents=True,exist_ok=True);write(a.report_dir/'generated-solids.json',dict(modelSha256=sha(src/'model.json'),method='Independent rawfloat32 vertices/triangles with exactvertexmerge; everygeneratedsolid closedpositive, consistentwinding andunitnormals. Derivedphotos/paper/UNKNOWN tested separately by actualThree, not misclassified as solids.',generatedClosedPositiveSolids=len(parts),parts=parts))
assert not a.output.exists()or not list(a.output.iterdir()),'Replay output must be empty'
def denied(*args,**kwargs):raise RuntimeError('Offline replay network disabled')
socket.create_connection=denied;socket.socket.connect=denied;socket.socket.connect_ex=denied
spec=importlib.util.spec_from_file_location('atomic_offline_target',R/a.producer);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);module.build(a.output)
old={p.name:p.read_bytes()for p in src.iterdir()if p.is_file()};new={p.name:p.read_bytes()for p in a.output.iterdir()if p.is_file()};assert old.keys()==new.keys();assert old==new,'Every outputfile must be byte-identical including model/plan/generatedtextures/stage/sourcecopies'
write(a.report_dir/'offline-rebuild.json',dict(modelSha256=sha(src/'model.json'),producer=a.producer,producerSha256=sha(R/a.producer),helperSha256=sha(R/'tools/accessory_expansion_asset.py'),emptyDirectoryNetworkDisabled=True,allFilesByteIdentical=True,fileCount=len(old),files=[dict(file=k,bytes=len(v),sha256=hashlib.sha256(v).hexdigest())for k,v in sorted(old.items())]));print(json.dumps(dict(id=a.id,modelSha256=sha(src/'model.json'),closedSolids=len(parts),allFilesIdentical=len(old))))
