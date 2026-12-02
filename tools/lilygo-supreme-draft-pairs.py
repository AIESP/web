#!/usr/bin/env python3
"""Actual derived draft solid pair check, preserving all original arrays and native bracket."""
import argparse,gzip,hashlib,itertools,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;dest=r/'draft-payload/web/platform/assets/lilygo-t-beam-supreme';model=dest/'model.json';m=json.loads(model.read_text());data=gzip.decompress((dest/m['binary']).read_bytes());v=np.frombuffer(data,dtype='<f4').reshape(-1,6);meshes={};rows=[]
for p in m['parts']:
 z=v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount'],:3];mesh=trimesh.Trimesh(vertices=z.copy(),faces=np.arange(len(z)).reshape(-1,3),process=True);meshes[p['name']]=mesh
pairs=[]
for p,q in itertools.combinations(m['parts'],2):
 aa=np.array(p['boundsMm']);bb=np.array(q['boundsMm']);overlap=np.minimum(aa[1],bb[1])-np.maximum(aa[0],bb[0]);rec={'a':p['name'],'b':q['name']}
 if np.any(overlap<1e-6):rec.update(status='no-positive-AABB',intersectionMm3=0.)
 else:
  try:z=trimesh.boolean.intersection([meshes[p['name']],meshes[q['name']]],engine='manifold');rec.update(status='computed',intersectionMm3=abs(float(z.volume)))
  except Exception as e:rec.update(status='unresolved',error=str(e))
 pairs.append(rec)
assert hashlib.sha256(data).hexdigest()==hashlib.sha256(v.tobytes()).hexdigest();record={'modelSha256':hashlib.sha256(model.read_bytes()).hexdigest(),'allParts':len(m['parts']),'allPairs':len(pairs),'partsWatertight':{n:x.is_watertight for n,x in meshes.items()},'pairs':pairs,'positivePairs':[q for q in pairs if q.get('intersectionMm3',0)>1e-5],'unresolved':[q for q in pairs if q['status']=='unresolved'],'allOriginalInputBytesUnchanged':True,'isAcceptance':False};(r/'initial-physical-draft-pairs.json').write_text(json.dumps(record,indent=2)+'\n');print('DRAFT pairs',len(pairs),'positive',record['positivePairs'],'unresolved',record['unresolved'])
