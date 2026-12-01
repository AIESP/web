#!/usr/bin/env python3
"""Independent audit of actual interleaved f32 positions; retains known bad frame."""
import argparse,pathlib,json,hashlib,numpy as np,trimesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base-bottom-v11-c001-c2';p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
def load(folder):
 m=json.loads((folder/'model.json').read_text());blob=(folder/m['binary']).read_bytes();rows=[]
 for part in m['parts']:
  stride=m['strideFloats'];assert stride==6;v=np.frombuffer(blob,dtype='<f4',offset=part['byteOffset'],count=part['vertexCount']*stride).reshape(-1,stride)[:,:3];mesh=trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3),process=True);rows.append(dict(name=part['name'],watertight=bool(mesh.is_watertight),positiveVolumeMm3=float(mesh.volume),actualNativeFloat32=True))
 return m,rows
folder=R/'web/platform/assets'/ID;m,rows=load(folder);assert len(rows)==121 and all(x['watertight']and x['positiveVolumeMm3']>0 for x in rows);bad=R/'docs/platform/evidence'/ID/'negative-first-f32';bm,br=load(bad);assert br[0]['name']=='bottom-black-frame'and not br[0]['watertight'];report=dict(modelSha256=sha(folder/'model.json'),geometrySha256=sha(folder/m['binary']),parts=rows,all121ClosedPositive=True,replayedRejectedFirstFrame=dict(modelSha256=sha(bad/'model.json'),geometrySha256=sha(bad/bm['binary']),firstPart=br[0],expectedFailureReproduced=True));a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print('121 current f32 solids closedpositive; rejected first frame fails as expected')
