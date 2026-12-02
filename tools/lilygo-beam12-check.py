#!/usr/bin/env python3
"""All reconstructed mechanical pairs, actual drill tunnels and port cavity backstops."""
import argparse,gzip,hashlib,itertools,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--output',type=Path);a=ap.parse_args();r=a.evidence_root;d=r/'draft-payload/web/platform/assets/lilygo-t-beam-v1-2';m=json.loads((d/'model.json').read_text());raw=gzip.decompress((d/m['binary']).read_bytes());v=np.frombuffer(raw,'<f4').reshape(-1,6);meshes={};checks=[];sources={q['id']for q in m['provenance']['sources']};assert all(set(q['sourceIds'])<=sources for q in m['parts']+m['derivedParts']+m.get('connectorAnchors',[]))
for p in m['parts']:
 vv=v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']];mesh=trimesh.Trimesh(vv[:,:3],np.arange(len(vv)).reshape(-1,3),process=True);normal=np.linalg.norm(vv[:,3:],axis=1);assert np.isfinite(vv).all()and np.max(abs(normal-1))<.0001
 planar=p['name'].startswith('gpio-');record={'name':p['name'],'watertight':bool(mesh.is_watertight),'isVolume':bool(mesh.is_volume),'volumeMm3':float(mesh.volume),'planarVisualCopper':planar};assert planar or mesh.is_volume,record;checks.append(record);meshes[p['name']]=mesh
physical={n:q for n,q in meshes.items()if not n.startswith('gpio-')};candidate=0;positive=[];unresolved=[];touch=[]
for(an,aa),(bn,bb)in itertools.combinations(physical.items(),2):
 depth=np.minimum(aa.bounds[1],bb.bounds[1])-np.maximum(aa.bounds[0],bb.bounds[0])
 if np.any(depth<=1e-5):continue
 candidate+=1
 try:
  common=trimesh.boolean.intersection([aa,bb],engine='manifold');vol=abs(float(common.volume));record={'a':an,'b':bn,'volumeMm3':vol}
  if vol>1e-5:positive.append(record)
  elif vol>0:touch.append(record)
 except Exception as exc:unresolved.append({'a':an,'b':bn,'reason':str(exc)})
def ray(origin,direction,names=None,limit=200):
 origin=np.array(origin,float);direction=np.array(direction,float);direction/=np.linalg.norm(direction);hits=[]
 for name in names or meshes:
  tri=meshes[name].triangles;ab=tri[:,1]-tri[:,0];ac=tri[:,2]-tri[:,0];p=np.cross(np.broadcast_to(direction,ac.shape),ac);det=np.einsum('ij,ij->i',ab,p);valid=abs(det)>1e-10;inv=np.zeros(len(det));inv[valid]=1/det[valid];t=origin-tri[:,0];u=np.einsum('ij,ij->i',t,p)*inv;q=np.cross(t,ab);w=q@direction*inv;dist=np.einsum('ij,ij->i',ac,q)*inv;sel=valid&(u>=-1e-6)&(w>=-1e-6)&(u+w<=1+1e-6)&(dist>1e-5)&(dist<limit)
  if sel.any():hits.append({'part':name,'distanceMm':float(dist[sel].min())})
 return sorted(hits,key=lambda q:q['distanceMm'])
profile=json.loads((r/'native-pcb-loop-census.json').read_text());drills=[];T=np.array([16.4465,-50.0634]);boardtargets=['pcb-v12-photo-qualified-outline','gpio-26-front-copper','gpio-26-back-copper']
for q in profile:
 if abs(q['areaMm2']-np.pi*.9**2)>.001:continue
 x,y=np.array(q['centreRawXY'])+T
 for side,z,dz in [('front',10,-1),('back',-20,1)]:
  hit=ray([x,y,z],[0,0,dz],limit=40);assert not hit,{'loop':q['loop'],'side':side,'unexpectedCap':hit[:3]};drills.append({'sourceLoop':q['loop'],'side':side,'centreXYMm':[float(x),float(y)],'allPhysicalPartsAndCopperRayClear':True})
usb=meshes['micro-usb-photo-hollow-shell'].bounds;x0,y0,z0=usb[0];x1,y1,z1=usb[1];cavities=[]
for yy in np.linspace(y0+.8,y1-.8,5):
 hit=ray([x0-.05,yy,2.0],[1,0,0]);assert hit and hit[0]['part']=='micro-usb-photo-hollow-shell' and x1-x0-.7<hit[0]['distanceMm']<x1-x0+.1,hit[:3];cavities.append({'port':'micro-usb','originMm':[x0-.05,float(yy),2.0],'actualBackstop':hit[0],'notInfiniteBackgroundLeak':True})
for dy,dz in[(0,0),(.1,0),(-.1,0),(0,.1),(0,-.1)]:
 hit=ray([23.60,39.25516-50.0634+dy,6.2+dz],[-1,0,0]);assert hit and hit[0]['part']=='sma-photo-hollow-thread-reference'and 10.6<hit[0]['distanceMm']<11.0,hit[:3];cavities.append({'port':'sma','offsetYZMm':[dy,dz],'actualBackstop':hit[0],'notSealedTipAndNotInfiniteBackgroundLeak':True})
out={'modelSha256':hashlib.sha256((d/'model.json').read_bytes()).hexdigest(),'geometrySha256':hashlib.sha256((d/m['binary']).read_bytes()).hexdigest(),'allParts':checks,'mechanicalPairs':{'parts':len(physical),'allPairs':len(physical)*(len(physical)-1)//2,'positiveAabbCandidates':candidate,'positiveIntersections':positive,'unresolved':unresolved,'belowNumericalVolumeThresholdMm3':1e-5,'numericTouchSlivers':touch,'manufacturerOriginalFullAssemblyNotModifiedOrRequiredOverlapFree':True},'drillThroughRays':drills,'portCavityBackstops':cavities,'noOptionalOledOrInstalledCell':not any('oled' in p['name']or'18650-cell'in p['name']for p in m['parts']),'sourceIdsClosed':True,'matingManufacturingOrFirmwareNotCertified':True,'physicalDraftStillRequiresActualRendererPortAndUiChecks':True};(a.output or r/'physical-geometry-checks.json').write_text(json.dumps(out,indent=2)+'\n');print('Beam pairs',out['mechanicalPairs']['allPairs'],'candidates',candidate,'positive',len(positive),'unresolved',len(unresolved),'drillrays',len(drills),'cavities',len(cavities));assert not positive and not unresolved,out['mechanicalPairs']
