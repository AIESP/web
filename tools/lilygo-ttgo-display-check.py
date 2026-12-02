#!/usr/bin/env python3
"""Independent final stored geometry, native survivors, mechanical pair audit."""
import argparse,collections,gzip,hashlib,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);ap.add_argument('--require-browser',action='store_true');a=ap.parse_args();r=a.evidence_root;p=r/'payload/web/platform/assets/lilygo-ttgo-t-display';m=json.loads((p/'model.json').read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();raw=gzip.decompress((p/m['binary']).read_bytes());v=np.frombuffer(raw,dtype='<f4').reshape(-1,6);assert np.isfinite(v).all();assert abs(np.linalg.norm(v[:,3:],axis=1)-1).max()<1e-5;parts={q['name']:q for q in m['parts']};arrays={n:v[q['byteOffset']//24:q['byteOffset']//24+q['vertexCount']]for n,q in parts.items()};assert sum(q['vertexCount']*24 for q in m['parts'])==len(raw)
for n,q in parts.items():assert np.allclose(q['boundsMm'],[arrays[n][:,:3].min(0),arrays[n][:,:3].max(0)],atol=1e-6)
native=np.load(a.cache_dir/'ttgo-display-native.npz');frame=np.array(m['sourceTransform']['matrixRows']);R=frame[:3,:3];t=frame[:3,3]
def canonical(v):
 out=v.copy();out[:,:3]=v[:,:3]@R.T+t;out[:,3:]=v[:,3:]@R.T;return out

def valid(v):
 q=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(q[:,1,:3]-q[:,0,:3],q[:,2,:3]-q[:,0,:3]),axis=1);return q[(area>2e-12)&(np.linalg.norm(q[:,0,3:],axis=1)>.5)].reshape(-1,6)
replaced={652,665,694,695,702}|set(range(582,593));omitted=set(range(20,404))|{718,719,722,723};actual=collections.Counter(t.tobytes()for n,q in parts.items()if q.get('sourceFile')for t in arrays[n].reshape(-1,3,6));expected=collections.Counter(t.tobytes()for i in range(725)if i not in replaced|omitted for t in canonical(valid(native[str(i)])).reshape(-1,3,6));assert actual==expected;nativecan={i:canonical(valid(native[str(i)]))for i in range(725)if i not in omitted and len(native[str(i)])};meshes={};planar=[]
for n,q in parts.items():
 if q.get('sourceFile'):continue
 if n.startswith('gpio-pad-row')or n=='display-observed-black-border':planar.append(n);continue
 x=arrays[n];mesh=trimesh.Trimesh(x[:,:3],np.arange(len(x)).reshape(-1,3),process=True);mesh.merge_vertices(digits_vertex=5);assert mesh.is_watertight and mesh.is_winding_consistent,(n,'derived closed solid required');meshes[n]=mesh
pairs=[]
for k,(n,mesh)in enumerate(meshes.items()):
 for other,target in list(meshes.items())[k+1:]:
  depth=np.minimum(mesh.bounds[1],target.bounds[1])-np.maximum(mesh.bounds[0],target.bounds[0]);volume=0.
  if np.all(depth>1e-5):
   intersection=trimesh.boolean.intersection([mesh,target],engine='manifold');volume=float(abs(intersection.volume));assert np.isfinite(volume)
  pairs.append({'parts':[n,other],'intersectionMm3':volume});assert volume<1e-5,(n,other,volume)
# True native reset-cap extension clears every other individual native envelope.
shaft=meshes['reset-observed-actuator'];resetcandidates=[]
for i,buf in nativecan.items():
 if i in replaced:continue
 b=np.array([buf[:,:3].min(0),buf[:,:3].max(0)]);depth=np.minimum(b[1],shaft.bounds[1])-np.maximum(b[0],shaft.bounds[0])
 if np.all(depth>1e-5):resetcandidates.append(i)
assert not resetcandidates,resetcandidates
uartcandidates=[]
for name in['usb-uart-observed-qfn-body','usb-uart-observed-qfn-terminals']:
 b=meshes[name].bounds
 for i,buf in nativecan.items():
  if i in replaced:continue
  nb=np.array([buf[:,:3].min(0),buf[:,:3].max(0)])
  if np.all(np.minimum(b[1],nb[1])-np.maximum(b[0],nb[0])>1e-5):uartcandidates.append([name,i])
assert not uartcandidates,uartcandidates
for i in[694,695]:
 b=np.array([nativecan[i][:,:3].min(0),nativecan[i][:,:3].max(0)])
 for n in ['button-'+str(i)+'-base','button-'+str(i)+'-metal-frame','button-'+str(i)+'-round-actuator']:assert np.all(meshes[n].bounds[0]>=b[0]-1e-5)and np.all(meshes[n].bounds[1]<=b[1]+1e-5)
pcbback=min(arrays['pcb-main'][:,2]);assert meshes['observed-metal-can-base'].bounds[1,2]<=pcbback+1e-6;qualified=json.loads((r/'lcd-hidden-carrier-repair.json').read_text());assert not qualified['finalPositivePairs'];assert qualified['allNativeComponentAndPcbCoordinatesUnchanged'];assert qualified['minimumRemainingTopWebMm']>.0399;assert sha(a.cache_dir/qualified['derivedCacheFilename'])==qualified['derivedCacheSha256'];assert np.array_equal(arrays['display-qualified-substrate'],canonical(valid(np.load(a.cache_dir/qualified['derivedCacheFilename'])['substrate'])));assert len(m['connectorAnchors'])==6 and all(q['allowConnections']is False for q in m['connectorAnchors']);assert sum(1 for q in m['parts']if q.get('controlId'))==2;assert len(json.loads((r/'native-pad-visual-records.json').read_text())['padRecords'])==24
assert np.allclose(m['presentation']['screen']['positionMm'][:2],np.mean(np.array(next(x for x in json.loads((r/'reconstruction-preview.json').read_text())['derivedSourceReplacements']if x.get('component')==702)['originalBoundsMm']),axis=0)[:2],atol=1e-5),'LCD LIVE centre must remain actual native display centre'
flex=json.loads((r/'observed-flex-reconstruction.json').read_text());assert not flex['nativePositivePairs'];assert sha(a.cache_dir/flex['derivedCacheFilename'])==flex['derivedCacheSha256'];assert np.array_equal(arrays['lcd-observed-flex'],valid(np.load(a.cache_dir/flex['derivedCacheFilename'])['flex']))
result={'status':'stored geometry/native source and mechanical draft checks pass; browser binding required separately','modelSha256':sha(p/'model.json'),'geometrySha256':sha(p/m['binary']),'partCount':len(parts),'triangleCount':len(v)//3,'sourceEntities':725,'nativeGeometrySurvivorsExact':True,'nativePlaceholdersExplicitlyReconstructed':sorted(replaced),'fittedHeaderComponentsNotStock':list(range(20,404)),'sourceEmptyNoTriangleEntities':[718,719,722,723],'closedDerivedSolids':list(meshes),'allDerivedSolidPairs':pairs,'positiveDerivedPairs':[],'appearanceOnlyZeroThicknessParts':planar,'resetActuatorAllNativeBoundsClear':True,'observedQfnAllRemainingNativeBoundsClear':True,'nativeLcdCarrierSourceRepair':'lcd-hidden-carrier-repair.json','sourceOriginalNegatives':'native-mechanical-placeholder-intersections.json','maxNormalLengthError':float(abs(np.linalg.norm(v[:,3:],axis=1)-1).max()),'nativeSourceInternalElectronicsManufacturingNotCertified':True,'physicalMatingFirmwareFullOpticalCalibration':False}
if a.require_browser:
 ports=json.loads((r/'browser/ports-final.json').read_text());display=json.loads((r/'browser/display-final.json').read_text());assert ports['modelSha256']==display['modelSha256']==result['modelSha256'];assert ports['geometrySha256']==display['geometrySha256']==result['geometrySha256'];assert len(ports['finite'])==12 and sum(len(x['checks'])for x in ports['finite'])==72 and len(ports['mapping'])==24 and ports['falseClearCount']==0;assert all(q['actualClear']for row in ports['finite']if row['id']!='lcd-flex-carrier-internal'for q in row['checks']);assert len(display['screen25Samples'])==25 and len(display['opaqueEdge128'])==128 and len(display['glassSubstrateContacts'])==2 and len(display['actualNativePcbBearingWitnesses'])==5 and len(display['poses'])==4;result.update(status='PASS final actual-loader/native source and physical display/carrier draft; no manufacturing/full optics/firmware promotion',actualFiniteFrames=72,falseClearCount=0,actualCarrierMappings=24,allExternalClosedAndExpandedVisualGroupsClear=True,internalFlexGenericViewResultsRetained=True,screenAa25=25,coverEdge128=128,glassSubstrateContacts=2,nativeBearingWitnesses=5,rigidPoses=4)
(r/'independent-checks.json').write_text(json.dumps(result,indent=2)+'\n');print('PASS',len(parts),'parts, native survivors exact,',len(pairs),'derived pairs0positive, resetallnativeclear, qualifiedsourcecarrier19pairs0positive; browser',a.require_browser)
