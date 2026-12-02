#!/usr/bin/env python3
"""All physical mesh pairs, separate unchanged Classic-reference from new assembly."""
import argparse,gzip,hashlib,itertools,json,time
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;d=r/'draft-payload/web/platform/assets/lilygo-t-display-keyboard';m=json.loads((d/'model.json').read_text());v=np.frombuffer(gzip.decompress((d/m['binary']).read_bytes()),dtype='<f4').reshape(-1,6);parts=[]
for q in m['parts']:
 p=v[q['byteOffset']//24:q['byteOffset']//24+q['vertexCount']];xyz=p[:,:3];mesh=trimesh.Trimesh(vertices=xyz,faces=np.arange(len(xyz)).reshape(-1,3),process=True);mesh.merge_vertices(digits_vertex=6);mesh.remove_unreferenced_vertices();parts.append(dict(name=q['name'],mesh=mesh,bounds=mesh.bounds.tolist(),isWatertight=bool(mesh.is_watertight),volumeAbsMm3=abs(float(mesh.volume)),isZeroThickness=bool(np.ptp(xyz,axis=0).min()<1e-6)))
pairs=[];total=len(parts)*(len(parts)-1)//2;started=time.monotonic();candidates=[]
for p,q in itertools.combinations(parts,2):
 depth=np.minimum(p['bounds'][1],q['bounds'][1])-np.maximum(p['bounds'][0],q['bounds'][0])
 if min(depth)>2e-6 and not p['isZeroThickness']and not q['isZeroThickness']:candidates.append((p,q,depth))
print('Keyboard physical',len(parts),'pairs',total,'positive-AABB',len(candidates),flush=True)
for n,(p,q,depth)in enumerate(candidates):
 row={'a':p['name'],'b':q['name'],'aabbDepthMm':depth.tolist(),'scope':'unchanged-Classic-reference-pair'if p['name'].startswith('classic-')and q['name'].startswith('classic-')else'new-Keyboard-assembly-pair'}
 try:
  for x in[p,q]:assert x['isWatertight'],x['name']+' not watertight'
  common=trimesh.boolean.intersection([p['mesh'],q['mesh']],engine='manifold',check_volume=False);row.update(status='computed',intersectionMm3=abs(float(common.volume)))
 except Exception as e:row.update(status='mesh-Boolean-unresolved',intersectionMm3=None,error=str(e))
 pairs.append(row)
 if n%100==0:print(n,'/',len(candidates),round(time.monotonic()-started,2),flush=True)
report={'modelSha256':hashlib.sha256((d/'model.json').read_bytes()).hexdigest(),'geometrySha256':hashlib.sha256((d/m['binary']).read_bytes()).hexdigest(),'allPhysicalPartCount':len(parts),'allUnorderedPairs':total,'positiveAabbCandidates':len(candidates),'culledZeroThicknessOrDisjointPairs':total-len(candidates),'positiveVolumeThresholdMm3':1e-5,'parts':[{k:v for k,v in q.items()if k!='mesh'}for q in parts],'pairs':pairs,'positivePairs':[q for q in pairs if q['intersectionMm3']is not None and q['intersectionMm3']>1e-5],'unresolved':[q for q in pairs if q['intersectionMm3']is None],'meshAnalysisNeverMutatesPayload':True,'nativeReferencePairsRemainConditionalNotManufacturingCertified':True};(r/'physical-all-pairs-prototype.json').write_text(json.dumps(report,indent=2)+'\n');print('Prototype positives',len(report['positivePairs']),'unresolved',len(report['unresolved']));print([(q['a'],q['b'],round(q['intersectionMm3'],5))for q in report['positivePairs']if q['scope']=='new-Keyboard-assembly-pair'])
