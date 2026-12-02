#!/usr/bin/env python3
"""Partition actual source top plungers with exact triangle conservation, no exterior hit planes."""
import argparse,collections,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;s=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(s);s.loader.exec_module(cad);ss=cad.shapes(r/'sources/extracted/PCB.step');native=np.load(a.cache_dir/'ethlite-native.npz');faces=json.loads((r/'source-selected-faces.json').read_text());cache={};records=[]
def valid(v):
 tri=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1);return tri[(area>2e-12)&(np.linalg.norm(tri[:,0,3:],axis=1)>.5)].reshape(-1,6)
for i,id,control in[(571,'boot-native-top-cap','boot'),(585,'reset-native-top-cap',None)]:
 assert np.array_equal(cad.array(ss[i]),native[str(i)]);fs=next(q['faces']for q in faces if q['sourceComponent']==i);selected=[q['face']for q in fs if q['boundsMm'][1][2]>1.51001 and q['boundsMm'][0][2]>=1.51-1e-6];assert selected==[0,1,122,123,124];assert fs[123]['normal'][2]>.9999 and abs(fs[123]['surfaceCentroidMm'][2]-2.01)<1e-7;e=TopExp_Explorer(ss[i],TopAbs_FACE);j=0;out=[]
 while e.More():
  if j in selected:out.append(cad.array((getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current())))
  j+=1;e.Next()
 v=valid(np.concatenate(out));full=collections.Counter(q.tobytes()for q in valid(native[str(i)]).reshape(-1,3,6));sub=collections.Counter(q.tobytes()for q in v.reshape(-1,3,6));assert not(sub-full);cache[str(i)]=v;records.append({'sourceComponent':i,'actualCapPart':id,'controlId':control,'sourceFaces':selected,'independentTopFace':123,'nativeTopSurfacePointMm':fs[123]['surfaceCentroidMm'],'nativeTopNormal':fs[123]['normal'],'allCapSourceTrianglesByteExactSubset':True,'capTriangleCount':len(v)//3,'noInvisibleOversizedHitGeometry':True})
p=a.cache_dir/'ethlite-native-actuators.npz';np.savez_compressed(p,**cache);(r/'native-actuator-carriers.json').write_text(json.dumps({'sourceIds':['ethlite-stage25-native-archive','ethlite-stage25-wiki-image-0','lilygo-t-eth-lite-official-photo-0'],'cacheFile':p.name,'cacheSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'records':records,'originalRuntimeOnlyBootGpio0Preserved':True,'resetNotNewRuntimeControl':True},indent=2)+'\n');print('ETH two actual5face topplungers exactsubset; sourceface123 normal+Z, no debug hitplane')
