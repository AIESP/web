#!/usr/bin/env python3
"""Audit actual stored f32 positions, never producer-native double coordinates."""
import argparse,pathlib,json,hashlib,numpy as np,trimesh
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();a=R/'web/platform/assets/m5stack-module-4encodermotor-m138';m=json.loads((a/'model.json').read_text());b=(a/m['binary']).read_bytes();rows=[]
for p in m['parts']:
 assert m['strideFloats']==6;v=np.frombuffer(b,dtype='<f4',offset=p['byteOffset'],count=p['vertexCount']*6).reshape(-1,6)[:,:3];t=trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3),process=True);assert t.is_watertight and t.volume>0,p['name'];rows.append(dict(name=p['name'],actualNativeFloat32=True,watertight=True,volumeMm3=float(t.volume)))
assert len(rows)==216;args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(dict(modelSha256=hashlib.sha256((a/'model.json').read_bytes()).hexdigest(),geometrySha256=hashlib.sha256(b).hexdigest(),all216ClosedPositive=True,parts=rows),indent=2)+'\n');print('216 actualf32 closed positive')
