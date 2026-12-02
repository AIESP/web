#!/usr/bin/env python3
"""Bind final20 geometry, exact19 survivors and actual renderer checks."""
import argparse,collections,gzip,hashlib,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--base-evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;b=a.base_evidence_root
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
read=lambda p:json.loads(p.read_text())
def load(root):
 p=root/'payload/web/platform/assets/lilygo-t-display-s3-amoled-plus/model.json';m=read(p);raw=gzip.decompress((p.parent/m['binary']).read_bytes());v=np.frombuffer(raw,dtype='<f4').reshape(-1,6);return p,m,v,{q['name']:v[q['byteOffset']//24:q['byteOffset']//24+q['vertexCount']]for q in m['parts']}
p,m,v,arrays=load(r);bp,bm,bv,old=load(b);assert sha(bp)=='4243b2679312e6d4f6ed44a02c80158d6e74aa5436c6411c0bfdc79eafce0a73';assert np.isfinite(v).all();assert abs(np.linalg.norm(v[:,3:],axis=1)-1).max()<1e-5
parts={q['name']:q for q in m['parts']};unchanged=[]
for n,x in old.items():
 if n in arrays and np.array_equal(x,arrays[n]):unchanged.append(n)
for n,q in parts.items():assert np.allclose(q['boundsMm'],[arrays[n][:,:3].min(0),arrays[n][:,:3].max(0)],atol=1e-6)
# Native source-component geometry is tracked independently of colour/name grouping.
def source_triangles(meta,buf,skip):
 out=[]
 for q in meta['parts']:
  if not q.get('sourceFile'):continue
  if q['sourceComponents']==[25] and 25 in skip:continue
  x=buf[q['byteOffset']//24:q['byteOffset']//24+q['vertexCount']]
  out.extend(t.tobytes()for t in x.reshape(-1,3,6))
 return collections.Counter(out)
assert source_triangles(bm,bv,{25})==source_triangles(m,v,{25});assert all(n in unchanged for n,q in {x['name']:x for x in bm['parts']}.items()if not q.get('sourceFile') and n!='case-front-qualified')
newsolid=[n for n in arrays if n.startswith('gpio-header14-')];meshes={}
for n in newsolid:
 x=arrays[n];mesh=trimesh.Trimesh(x[:,:3],np.arange(len(x)).reshape(-1,3),process=True);mesh.merge_vertices(digits_vertex=5);assert mesh.is_watertight and mesh.is_winding_consistent;meshes[n]=mesh
# All new socket solids vs all old derived mechanical shapes; source case clearance
# is independently proven with conservative solid outer boxes in native CAD.
pairs=[]
for n,mesh in meshes.items():
 for other,q in parts.items():
  if other==n or q.get('sourceFile')or other.startswith(('gpio-native-pads-','sd-service-pads-')):continue
  if other in newsolid and other<n:continue
  lo=np.maximum(np.array(q['boundsMm'][0]),mesh.bounds[0]);hi=np.minimum(np.array(q['boundsMm'][1]),mesh.bounds[1]);depth=hi-lo
  if np.any(depth<=1e-5):continue
  if other in ['case-front-qualified','case-rear-qualified']:continue
  x=arrays[other];target=meshes.get(other)
  if target is None:
   target=trimesh.Trimesh(x[:,:3],np.arange(len(x)).reshape(-1,3),process=True);target.merge_vertices(digits_vertex=5)
  assert target.is_watertight,(n,other,'not valid closed derived');overlap=trimesh.boolean.intersection([mesh,target],engine='manifold');volume=abs(overlap.volume);pairs.append({'parts':[n,other],'intersectionMm3':float(volume)});assert volume<1e-5,(n,other,volume)
finalfit=read(r/'female-header-final-envelope-fit.json');assert finalfit['positiveVolumeIntersections']==0 and len(finalfit['results'])==2;fit=read(r/'female-header-outer-fit-draft.json');assert all(not x['sourceNativeCandidateIntersections']and all(y['mm3']<1e-6 for y in x['familyOuterBoxIntersections'])for x in fit['results']);tf=read(r/'tf-roof-cad-repair.json');assert tf['removedMetalVolumeMm3']>.84
ports=read(r/'browser/ports-final.json');display=read(r/'browser/display-final.json');surface=read(r/'browser/surfaces-final.json');extra=read(r/'browser/extra-bearings.json');geom=sha(p.parent/m['binary']);assert sha(p)==ports['modelSha256']==display['modelSha256'];assert geom==ports['geometrySha256']==display['geometrySha256']==surface['geometrySha256']==extra['geometrySha256'];assert len(ports['finite'])==22 and len(ports['mapping'])==44 and ports['falseClearCount']==0;assert sum(len(x['checks'])for x in ports['finite'])==132;assert len(display['screen25Samples'])==25 and len(display['opaqueCoverEdge128'])==128 and len(display['sourceBearingWitnesses'])==2 and len(display['poses'])==4;assert len(extra['nativeCarrierWitnesses'])==12 and len(extra['rimBrightLineRays'])==6;assert len(surface['femaleEntries'])==28 and len(surface['openNativePadDrills'])==32 and len(surface['tfRoofSlots'])==6;assert all(not x['allowConnections']for x in m['connectorAnchors'])and len(m['connectorAnchors'])==11
out={'status':'PASS final asset-bound visual/mechanical draft; source and optical limits retained','modelSha256':sha(p),'geometrySha256':geom,'partCount':len(parts),'triangleCount':len(v)//3,'allNativeTrianglesExceptLocallyRepairedMetal25Exact':True,'all19DerivedMechanicalGeometryExceptLocalShFrontcaseRepairExact':True,'frontcaseStrictSubsetProof':'sh-case-window-repair.json','unchangedPartNames':unchanged,'closedNewFemaleSolids':newsolid,'newSocketDerivedCandidateIntersections':pairs,'nativeAndCaseConservativeClearance':'female-header-final-envelope-fit.json; two enlarged envelopes ×481 native and2case candidates','actualFiniteFrames':132,'falseClearCount':0,'actualCarrierMappings':44,'closedBlockedGroups':sorted({x['id']for x in ports['finite']if x['progress']==0 and any(not c['actualClear']for c in x['checks'])}),'expandedAll11Clear':all(c['actualClear']for x in ports['finite']if x['progress']==1 for c in x['checks']),'pin1MatingManufacturingFirmwareCertified':False,'sourceCardHolderNegativeMm3':tf['referenceCardBodyVsHolder24IntersectionMm3'],'nativeSourceInternalPairsNotNewlyCertified':True};(r/'independent-checks.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({k:out[k]for k in ['modelSha256','geometrySha256','partCount','triangleCount','closedBlockedGroups','expandedAll11Clear']}))
