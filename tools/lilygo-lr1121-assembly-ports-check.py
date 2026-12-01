#!/usr/bin/env python3
"""All mechanical pairs, source-rigid retention, partial USB surface separation and actual loader records."""
import argparse,json,hashlib,itertools,importlib.util
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon,Point
from shapely.ops import unary_union

def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def load(path):
 m=read(path);v=np.frombuffer((path.parent/m['binary']).read_bytes(),dtype='<f4').reshape(-1,6);rows={p['name']:p for p in m['parts']};data={name:v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]for name,p in rows.items()};meshes={name:trimesh.Trimesh(vertices=a[:,:3],faces=np.arange(len(a)).reshape(-1,3),process=True)for name,a in data.items()};return m,v,rows,data,meshes

def winding(mesh,points):
 result=[];tri=mesh.triangles
 for p in points:
  a,b,c=np.moveaxis(tri-np.asarray(p),1,0);la,lb,lc=np.linalg.norm(a,axis=1),np.linalg.norm(b,axis=1),np.linalg.norm(c,axis=1);det=np.einsum('ij,ij->i',a,np.cross(b,c));den=la*lb*lc+np.einsum('ij,ij->i',a,b)*lc+np.einsum('ij,ij->i',b,c)*la+np.einsum('ij,ij->i',c,a)*lb;result.append(float(np.sum(2*np.arctan2(det,den))/(4*np.pi)))
 return result

def components(mesh):
 parent=np.arange(len(mesh.vertices))
 def find(x):
  while parent[x]!=x:parent[x]=parent[parent[x]];x=parent[x]
  return x
 for face in mesh.faces:
  a,b,c=(find(int(x))for x in face);parent[b]=parent[c]=a
 out={}
 for i in range(len(mesh.vertices)):out.setdefault(find(i),mesh.vertices[i])
 return list(out.values())

def allpairs(meshes):
 rows=[]
 for (n1,a),(n2,b)in itertools.combinations(meshes.items(),2):
  row={'parts':[n1,n2],'closedVolumesAvailable':bool(a.is_watertight and b.is_watertight)}
  if np.any(a.bounds[1]<=b.bounds[0])or np.any(b.bounds[1]<=a.bounds[0]):row.update(method='disjoint-part-AABB',intersectionVolumeMm3=0.)
  elif row['closedVolumesAvailable']:
   hit=trimesh.boolean.intersection([a,b],engine='manifold');row.update(method='closed-solid-Manifold-intersection',intersectionVolumeMm3=abs(float(hit.volume))if len(hit.vertices) else 0.)
   if row['intersectionVolumeMm3']>1e-6:row['intersectionBoundsMm']=hit.bounds.tolist()
  else:
   ta,tb=a.triangles,b.triangles;count=int(((ta.min(1)[:,None,:]<=tb.max(1)[None,:,:])&(tb.min(1)[None,:,:]<=ta.max(1)[:,None,:])).all(2).sum());row.update(method='partial-source-surface-triangle-AABB',overlappingTriangleAabbs=count,intersectionVolumeMm3=None)
   if count==0:
    opened,closed=(a,b)if not a.is_watertight else(b,a)
    if closed.is_watertight:
     values=winding(closed,components(opened));assert all(abs(v)<1e-4 for v in values);row['openConnectedComponentWindingNumbers']=values;row['allSurfaceComponentsOutsideClosedSolid']=True
   else:row['scope']='BorrowednativeUSBinternalpartregistrationunchanged; thesearepartialsurfaces, no watertightvolumeormatingcertification.'
  if row['intersectionVolumeMm3'] is not None:assert np.isfinite(row['intersectionVolumeMm3'])
  rows.append(row)
 return rows

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--base-model',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--native-dir',type=Path,required=True);ap.add_argument('--family-model',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;path=r/'payload/web/platform/assets/lilygo-t-display-s3-pro-lr1121/model.json';m,v,parts,data,meshes=load(path);base,bv,bparts,bdata,bmeshes=load(a.base_model);plan=read(r/'corrective-assembly-plan.json');b=read(r/'browser/checks.json');assert sha(path)==plan['afterModelSha256']==b['modelSha256'];assert sha(path.parent/'geometry.bin')==m['artifacts']['geometry.bin']==b['geometrySha256'];assert np.isfinite(v).all()and max(abs(np.linalg.norm(v[:,3:],axis=1)-1))<1e-5
 assert {n for n,mesh in meshes.items()if not mesh.is_watertight}=={'usb-c-native','usb-c-tongue','usb-c-rear'};oldframes=read(a.base_model.parents[5]/'native-assembly-transforms.json')
 native=[];triangles=0
 for row in oldframes['nativeParts']:
  name=row['part'];assert sha(a.native_dir/row['file'])==row['sourceSha256'];source=trimesh.load(a.native_dir/row['file'],process=False);assert len(data[name])==len(source.faces)*3;shift=np.array(plan['correctiveTranslationsMm'].get(name,[0,0,0]));expected=bdata[name].copy();expected[:,:3]+=shift;assert np.array_equal(data[name],expected);assert np.array_equal(data[name][:,3:],bdata[name][:,3:]);matrix=np.array(row['sourceToAssemblyMatrix']);matrix[:3,3]+=shift;source_expected=source.triangles.reshape(-1,3)@matrix[:3,:3].T+matrix[:3,3];err=float(abs(data[name][:,:3]-source_expected).max());assert err<1e-5;native.append({'part':name,'triangles':len(source.faces),'sourceToCorrectedAssembly':matrix.tolist(),'maxFloat32VertexErrorMm':err,'normalsUnchanged':True});triangles+=len(source.faces)
 assert triangles==16750 and len(native)==10;before_all=allpairs(bmeshes);before=[row for row in before_all if all(name.startswith('native-')for name in row['parts'])];after=allpairs(meshes);before_rear=next(x for x in before if x['parts']==['native-rear-enclosure','native-middle-frame']);assert abs(before_rear['intersectionVolumeMm3']-877.588)<.01
 allowed={frozenset(['native-middle-frame','native-front-display-frame']):.00891231,frozenset(['native-middle-frame','native-right-key-cap']):.0000945848,frozenset(['native-middle-frame','native-left-key-cap']):.0000945228};residual=[];partial=[]
 for row in after:
  if row['intersectionVolumeMm3']is not None and row['intersectionVolumeMm3']>1e-6:
   key=frozenset(row['parts']);assert key in allowed and abs(row['intersectionVolumeMm3']-allowed[key])<1e-6;row['scope']='Exactnativecontact/tessellationresidualretained; no geometrycut orfakezero.';residual.append(row)
  if row['intersectionVolumeMm3']is None:partial.append(row)
 assert len(residual)==3;bad=[row for row in partial if row.get('overlappingTriangleAabbs',0)>0 and not set(row['parts'])<=set(['usb-c-native','usb-c-tongue','usb-c-rear'])];assert not bad,bad;write={'totalPartPairs':len(after),'closedMechanicalPairs':sum(x['closedVolumesAvailable']for x in after),'allNativePairsBefore':before,'allStage15PartPairsBefore':before_all,'allCurrentPartPairsAfter':after,'retainedNativeResiduals':residual,'partialUSBVolumeLimit':partial,'allOriginalTrianglesRetained':True};(r/'all-part-pair-checks.json').write_text(json.dumps(write,indent=2)+'\n');(r/'corrected-native-transforms.json').write_text(json.dumps({'nativeParts':native,'triangles':triangles,'noScaling':True,'noTriangleRemoved':True},indent=2)+'\n')
 # NativeopposedPCBbearingfaces, independentofchosenportmouths andvisibleprofiletriangulation.
 pcb=meshes['pcb-main'];assert pcb.is_watertight and np.allclose(pcb.extents,[31.3,68.9,1],atol=1e-4);tri=pcb.triangles;front=tri[(abs(tri[:,:,2]+4.7)<1e-5).all(1)];footprint=unary_union([Polygon(t[:,:2])for t in front]);cad=read(a.family_model.parents[5]/'pcb-source-outline.json');cx,cy=cad['centerSourceMm'];expected=Polygon([[-(x-cx),y-cy+1.75-.14956283569336]for x,y in cad['outlineSourceMm']],[[[-(x-cx),y-cy+1.75-.14956283569336]for x,y in h]for h in cad['holesSourceMm']]);expected=expected.difference(unary_union([Point(-(pad['sourceMm'][0]-cx),pad['sourceMm'][1]-cy+1.75-.14956283569336).buffer(.4,quad_segs=24)for pad in cad['servicePads']]));delta=expected.symmetric_difference(footprint).area;assert delta<.01;contacts=[]
 for carrier,z,n,face in[('native-front-display-frame',-4.7,-1,'PCBfront'),('native-middle-frame',-5.7,1,'PCBback')]:
  mesh=meshes[carrier];t=mesh.triangles;mask=(abs(t[:,:,2]-z)<1e-5).all(1)&(mesh.face_normals[:,2]*n>.99);overlap=unary_union([Polygon(p[:,:2])for p in t[mask]]).intersection(footprint);assert overlap.area>10;components=list(overlap.geoms)if overlap.geom_type=='MultiPolygon'else[overlap];witnesses=[p.representative_point()for p in components if p.area>.01];contacts.append({'nativeCarrier':carrier,'nativeFacingNormalZ':n,'nativeBearingZMm':z,'boardFace':face,'coplanarContactAreaMm2':overlap.area,'witnessXYMm':[[p.x,p.y]for p in witnesses[:8]],'closedPosePhysicalContact':True})
 (r/'pcb-bearing-checks.json').write_text(json.dumps({'source2dProfileSymmetricDifferenceMm2':delta,'boardDimensionsMm':[31.3,68.9,1],'fourSourceMountHoles':'NativefrontsourceXYmatchesfamilyDWG+Y1.75','sourceNativeBearingContacts':contacts,'gctPrimaryDrawing':'https://gct.co/files/drawings/usb4105.pdf','gctUSBComponentSurfaceZMm':-5.7,'gctTopMountMouthCentreOffsetMm':1.73,'usbMouthCentreZMm':-7.43,'traceOrInternalRouteInvented':False,'exactRevisionAndManufacturerCertifiedThicknessKnown':False},indent=2)+'\n')
 frames=[c for row in b['finite']for c in row['checks']];rays=[s for c in frames for s in c['sampleRays']];assert len(frames)==72 and len(rays)==504 and all(c['plannerClear']and c['visible']and c['targetIgnore']is None for c in frames);assert b['falseClearCount']==0 and len(b['mapping'])==24;assert len(b['screen25Samples'])==25 and len(b['fourNativeBearingSamples'])==4 and len(b['edge128Samples'])==128;assert len(b['poses'])==4 and len(b['inputs'])==3 and all(x['all10NativeVisible']for x in b['poses']);assert all(len(x['bearerChecks'])==8 and all(t['distanceMm']<1e-6 for t in x['bearerChecks'])for x in b['poses']);assert all(x['before']==x['after']and x['shellCount']==9 for x in b['appearance']);assert not b['pageErrors'];assert len(m['connectorAnchors'])==6 and all(x['allowConnections']is False for x in m['connectorAnchors']);assert all('antenna'not in x['id']for x in m['connectorAnchors'])
 spec=importlib.util.spec_from_file_location('ray',Path(__file__).with_name('lilygo-p4-edge-sockets-check.py'));ray=importlib.util.module_from_spec(spec);spec.loader.exec_module(ray);usb=next(x for x in m['connectorAnchors']if x['id']=='usb-c');p=np.array(usb['positionMm']);n=np.array(usb['normal']);up=np.cross(n,usb['tangent']);cavity=[]
 for label,height,want in[('channel',.8,9.),('tongue',0,5.5),('rim',1.5,5.)]:
  hit=ray.ray(v,p+n*5+up*height,-n);assert hit and abs(hit[0]-want)<.02;cavity.append({'label':label,'distanceMm':hit[0],'expectedMm':want,'targetIgnore':None})
 result={'status':'PASS correctedrigidmechanicalassembly withsourcecontactresiduals/partialUSBqualification;6mouthdrafts, notfullmechanicalcalibration','modelSha256':sha(path),'geometrySha256':sha(path.parent/'geometry.bin'),'beforeModelSha256':sha(a.base_model),'stage15AssemblyResultSuperseded':True,'nativeParts':10,'nativeTriangles':triangles,'allPairCount':len(after),'closedMechanicalPairs':write['closedMechanicalPairs'],'oldRearMiddleInterpenetrationMm3':before_rear['intersectionVolumeMm3'],'currentNativeResiduals':residual,'partialUsbMeshes':['usb-c-native','usb-c-tongue','usb-c-rear'],'partialUsbAllCaseSurfacesDisjointAndOutside':True,'actualAllGeometryUsbCavity':cavity,'actualBrowser':{'finiteFrames':72,'sampleRays':504,'clearFrames':72,'falseClearCount':0,'sourceAnchorPoseMappings':24,'AA':25,'nativeBearing':4,'opaquePerimeter':128,'screenPoses':4,'sideInputs':3,'physicalRegistryPromotions':0},'nativeBodyDepthMm':29,'factoryBodyDepthMm':29,'antennaDimsMm':[52.98545,110.6017],'factoryAntennaWidthLengthMm':[52,111],'unresolvedWidthRangeMm':.98545,'mainPcbShapeAndNativeSeatQualified':True,'mainPcbSource2dProfileDifferenceMm2':delta,'manufacturerCertifiedThicknessAndExactRevisionKnown':False,'backplatePcbAndInternalRFAssociationKnown':False,'threadsPin1ExactInstalledPartsCertified':False,'physicalPermissionAdded':False,'fullyCalibrated':False};(r/'independent-checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('PASS all',len(after),'partpairs/',triangles,'native triangles; source residual3 disclosed;72frames504rays/24anchorposes, no RF screw mapping')
if __name__=='__main__':main()
