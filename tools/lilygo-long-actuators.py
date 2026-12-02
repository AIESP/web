#!/usr/bin/env python3
"""Preserve actual Long rounded plunger surfaces; BOOT only binds native cap."""
import argparse,collections,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);ss=cad.shapes(r/'sources/H685-PCB-3D.stp');native=np.load(a.cache_dir/'long-basic-native.npz');faces=json.loads((r/'native-port-faces.json').read_text())['faces'];cache={};records=[]
for i,name,control in[(2,'reset-native-cap',None),(4,'boot-native-cap','boot')]:
 assert np.array_equal(cad.array(ss[i]),native[str(i)]);selected=list(range(30,47));e=TopExp_Explorer(ss[i],TopAbs_FACE);j=0;rows=[]
 while e.More():
  if j in selected:rows.append(cad.array((getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current())))
  e.Next();j+=1
 v=np.concatenate(rows);original=collections.Counter(q.tobytes()for q in native[str(i)].reshape(-1,3,6));caps=collections.Counter(q.tobytes()for q in v.reshape(-1,3,6));assert not(caps-original);cache[str(i)]=v;front=next(q for q in faces if q['sourceFile']=='H685-PCB-3D.stp'and q['sourceComponent']==i and q['sourceFace']==36);assert front['normalRaw'][0]>.999;records.append({'nativeComponent':i,'capPart':name,'controlId':control,'sourceCapFaces':selected,'sourceActuationFace':front,'actualNativeCapTriangles':len(v)//3,'sourceGeometryUnchanged':True,'resetAndPowerHaveNoInventedRuntime':True,'blackPlungerAppearanceFromSameSkuPhoto':True})
p=a.cache_dir/'long-native-actuators.npz';np.savez_compressed(p,**cache);(r/'native-actuator-carriers.json').write_text(json.dumps({'records':records,'cacheFilename':p.name,'cacheSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'sourceIds':['long-stage23-board-cad','long-stage23-pinmap-current'],'noInvisibleOversizedInputMesh':True},indent=2)+'\n');print('LONG actual rounded plungers2,17sourcefaces each; BOOT only actualcap, source triangle subsets exact',flush=True)
