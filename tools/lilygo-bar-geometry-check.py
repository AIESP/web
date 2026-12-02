#!/usr/bin/env python3
"""Audit final stored Bar geometry, native triangle identity and all new solids."""
import argparse,collections,gzip,hashlib,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;p=r/'payload/web/platform/assets/lilygo-t-display-bar';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();m=json.loads((p/'model.json').read_text());raw=gzip.decompress((p/m['binary']).read_bytes());v=np.frombuffer(raw,dtype='<f4').reshape(-1,6);assert np.isfinite(v).all();assert abs(np.linalg.norm(v[:,3:],axis=1)-1).max()<1e-5;parts={q['name']:q for q in m['parts']};assert len(parts)==len(m['parts']);arrays={n:v[q['byteOffset']//24:q['byteOffset']//24+q['vertexCount']]for n,q in parts.items()};assert sum(q['vertexCount']*24 for q in m['parts'])==len(raw);assert sha(p/m['binary'])==m['artifacts'][m['binary']]
for n,q in parts.items():assert np.allclose(q['boundsMm'],[arrays[n][:,:3].min(0),arrays[n][:,:3].max(0)],atol=1e-6)
audit=json.loads((r/'native-export-audit.json').read_text());cache=a.cache_dir/audit['cacheFilename'];assert sha(cache)==audit['cacheSha256'];native=np.load(cache);frame=np.array(m['sourceTransform']['matrixRows']);R=frame[:3,:3];t=frame[:3,3]
def canonical(v):
 out=v.copy();out[:,:3]=v[:,:3]@R.T+t;out[:,3:]=v[:,3:]@R.T;return out
def valid(v):
 q=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(q[:,1,:3]-q[:,0,:3],q[:,2,:3]-q[:,0,:3]),axis=1);return q[(area>2e-12)&(np.linalg.norm(q[:,0,3:],axis=1)>.5)].reshape(-1,6)
actual=collections.Counter(q.tobytes()for n,p in parts.items()if p.get('sourceFile')for q in arrays[n].reshape(-1,3,6));expected=collections.Counter(q.tobytes()for i in range(len(native.files))for q in canonical(valid(native[str(i)])).reshape(-1,3,6));assert actual==expected,'All effective native triangles must survive exact multiset comparison, including split PCB faces and actual button caps';assert sum(actual.values())==audit['effectiveTriangles'];meshes={};planar=[]
for n,q in parts.items():
 if q.get('sourceFile'):continue
 if n in['gpio-header-native-13p-copper','display-observed-black-border']:planar.append(n);continue
 x=arrays[n];mesh=trimesh.Trimesh(x[:,:3],np.arange(len(x)).reshape(-1,3),process=True);mesh.merge_vertices(digits_vertex=5);assert mesh.is_watertight and mesh.is_winding_consistent,(n,'New solid must be closed and winding consistent');meshes[n]=mesh
pairs=[]
for i,(name,mesh)in enumerate(meshes.items()):
 for other,target in list(meshes.items())[i+1:]:
  depth=np.minimum(mesh.bounds[1],target.bounds[1])-np.maximum(mesh.bounds[0],target.bounds[0]);volume=0.
  if np.all(depth>1e-5):volume=float(abs(trimesh.boolean.intersection([mesh,target],engine='manifold').volume));assert np.isfinite(volume)
  pairs.append({'parts':[name,other],'intersectionMm3':volume})
positive=[q for q in pairs if q['intersectionMm3']>1e-5];result={'status':'PASS numerical stored native/derived geometry; separate optical/ports/carrier validation still required'if not positive else'REJECTED new solid interpenetration','modelSha256':sha(p/'model.json'),'geometrySha256':sha(p/m['binary']),'nativeEffectiveTrianglesPreserved':sum(actual.values()),'nativeEntities':len(native.files),'nativeExactTriangleMultiset':True,'noNativeGeometryMovesOrScale':True,'partCount':len(parts),'triangleCount':len(v)//3,'closedNewSolids':list(meshes),'allNewSolidPairs':pairs,'newPositivePairs':positive,'appearanceOnlyZeroThicknessParts':planar,'maxNormalLengthError':float(abs(np.linalg.norm(v[:,3:],axis=1)-1).max()),'nativeSourceInternalPairsNotManufacturingCertified':True,'physicalMatingFirmwareOpticalCalibration':False}
(r/('negative-final-derived-interferences.json'if positive else'native-and-support-draft-checks.json')).write_text(json.dumps(result,indent=2)+'\n');assert not positive,positive;print('PASS all',len(native.files),'native entities/',sum(actual.values()),'effective triangles exact;',len(meshes),'new solids/',len(pairs),'pairs0positive')
