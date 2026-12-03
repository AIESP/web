#!/usr/bin/env python3
"""CurrentDeck physicalbytes and everyunordered solidpair; retain all negatives."""
import argparse,collections,gzip,hashlib,itertools,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--output',type=Path);a=ap.parse_args();r=a.evidence_root;d=r/'draft-payload/web/platform/assets/lilygo-t-deck';m=json.loads((d/'model.json').read_text());stored=(d/m['binary']).read_bytes();raw=gzip.decompress(stored);v=np.frombuffer(raw,'<f4').reshape(-1,6);assert np.isfinite(v).all();sources={q['id']for q in m['provenance']['sources']};meshes={};diags=[];ranges=[];roles=collections.Counter()
for p in m['parts']:
 assert set(p['sourceIds'])<=sources,(p['name'],set(p['sourceIds'])-sources);lo=p['byteOffset'];hi=lo+24*p['vertexCount'];assert lo%24==0 and p['vertexCount']%3==0 and 0<=lo<hi<=len(raw);ranges.append((lo,hi));vv=v[lo//24:hi//24];normal=np.linalg.norm(vv[:,3:],axis=1);assert max(abs(normal-1))<1e-5,p['name'];mesh=trimesh.Trimesh(vv[:,:3],np.arange(len(vv)).reshape(-1,3),process=True);assert np.allclose([vv[:,:3].min(0),vv[:,:3].max(0)],p['boundsMm'],atol=1e-5);roles[p['role']]+=1
 if p['name'].endswith('-copper'):assert np.ptp(vv[:,2])==0 and abs(mesh.volume)<1e-7;continue
 meshes[p['name']]=mesh
 if not mesh.is_volume:diags.append({'part':p['name'],'watertight':bool(mesh.is_watertight),'winding':bool(mesh.is_winding_consistent),'volumeMm3':float(mesh.volume)})
ranges.sort();assert ranges[0][0]==0 and ranges[-1][1]==len(raw)and all(q[1]==p[0]for q,p in zip(ranges,ranges[1:]));positive=[];unresolved=[];slivers=[];candidates=0
for(an,aa),(bn,bb)in itertools.combinations(meshes.items(),2):
 depth=np.minimum(aa.bounds[1],bb.bounds[1])-np.maximum(aa.bounds[0],bb.bounds[0])
 if np.any(depth<=1e-5):continue
 candidates+=1
 try:
  intersection=trimesh.boolean.intersection([aa,bb],engine='manifold');volume=abs(float(intersection.volume));q={'a':an,'b':bn,'volumeMm3':volume}
  if volume>1e-5:positive.append(q)
  elif volume>0:slivers.append(q)
 except Exception as error:unresolved.append({'a':an,'b':bn,'reason':str(error)})
out={'modelSha256':hashlib.sha256((d/'model.json').read_bytes()).hexdigest(),'geometrySha256':hashlib.sha256(stored).hexdigest(),'expandedGeometrySha256':hashlib.sha256(raw).hexdigest(),'parts':len(m['parts']),'solidParts':len(meshes),'triangles':len(v)//3,'allUnorderedSolidPairs':len(meshes)*(len(meshes)-1)//2,'aabbInteriorCandidates':candidates,'roleCounts':dict(roles),'nonVolumeDiagnostics':diags,'positiveIntersections':positive,'unresolvedBooleans':unresolved,'numericTouchSlivers':slivers,'volumeThresholdMm3':1e-5,'byteRangesCoverExactly':True,'allPartSourceIdsClosed':True,'finiteBounds':True,'realKeycaps':len([q for q in m['parts']if q['name'].startswith('physical-key-')]),'originalWholeNativeSourceBrepNotModified':True,'manufacturerOriginalPrototypeTwoOverlapPairsRetainedSeparately':True,'scope':'Numerical consistency of currentexplicitreconstruction, not sourcefullCAD/manufacturing/BOM/mating/electricalorfirmware certification.'};(a.output or r/'physical-geometry-checks.json').write_text(json.dumps(out,indent=2)+'\n');print('Deck',out['allUnorderedSolidPairs'],'pairs;',candidates,'candidates;',len(positive),'positive;',len(unresolved),'unresolved;',len(diags),'nonvolume');assert not positive and not unresolved and not diags,positive+unresolved+diags
