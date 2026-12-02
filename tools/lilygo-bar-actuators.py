#!/usr/bin/env python3
"""Actual native rounded cap faces, not exterior debug panels or whole housing."""
import argparse,hashlib,importlib.util,json,collections
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='cb949ae0e6f94110d19e0ee639a9be9fa79263ba3db514c61191678d02861ad2';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);native=cad.shapes(a.step);cache=np.load(a.cache_dir/'bar-native.npz');faces=json.loads((r/'native-support-port-faces.json').read_text())['faces'];records=[];output={}
def valid(v):
 q=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(q[:,1,:3]-q[:,0,:3],q[:,2,:3]-q[:,0,:3]),axis=1);return q[(area>2e-12)&(np.linalg.norm(q[:,0,3:],axis=1)>.5)].reshape(-1,6)
for i,id,control in[(1,'sleep-native-cap',None),(122,'button-io38-native-cap','button-1'),(123,'reset-native-cap',None),(124,'button-boot-native-cap','boot')]:
 assert np.array_equal(cad.array(native[i]),cache[str(i)]);capfaces=list(range(44,52))+list(range(84,92))+[112];front=next(q for q in faces if q['sourceComponent']==i and q['face']==112);outer=np.array(front['boundsRawMm']);export=[];e=TopExp_Explorer(native[i],TopAbs_FACE);j=0
 while e.More():
  if j in capfaces:
   face=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());bounds=cad.bounds(face);assert np.all(bounds[0,[0,2]]>=outer[0,[0,2]]-.16)and np.all(bounds[1,[0,2]]<=outer[1,[0,2]]+.16);export.append(cad.array(face))
  e.Next();j+=1
 v=valid(np.concatenate(export));original=collections.Counter(t.tobytes()for t in valid(cache[str(i)]).reshape(-1,3,6));selected=collections.Counter(t.tobytes()for t in v.reshape(-1,3,6));assert not(selected-original);output[str(i)]=v;records.append({'nativeComponent':i,'actualCapPartId':id,'controlId':control,'sourceCapFaces':capfaces,'actualFrontActuationFace':front,'capSourceBoundsRawMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],'sourceCapMaterialFromExactSkuPhoto':'black actuator, body/library colour not metallurgy certification','unchangedNativeTriangles':True,'pixelOrFirmwareRuntimeVerified':False})
p=a.cache_dir/'bar-native-actuators.npz';np.savez_compressed(p,**output);(r/'native-actuator-carriers.json').write_text(json.dumps({'sourceIds':['bar-stage22-native-cad','bar-stage22-dwg-bottom','bar-stage22-pinmap','lilygo-t-display-bar-official-photo-0'],'recordScope':'Actual native cap face partition, no geometry rebuild/scale or extra debug panels.Only existingGPIO0/38 controls; Reset/Sleepunbound.','derivedCacheFilename':p.name,'derivedCacheSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'records':records},indent=2)+'\n');print('CAP4 exact17sourcefaces each; GPIO0native124/GPIO38native122, Reset/Sleepunbound; native Counter subsetexact')
