#!/usr/bin/env python3
"""Append sameSKU-photo exterior shieldcap, never an exact-SKU CAD/internal reconstruction."""
import argparse,pathlib,json,hashlib,copy,importlib.util,gzip,numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.gp import gp_Pnt
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_EDGE,TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--photo-registration',type=pathlib.Path,required=True);ap.add_argument('--before-workspace',type=pathlib.Path);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();dig=lambda b:hashlib.sha256(b).hexdigest();write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'));t=read(e/'targets.json');assert sha(a.photo_registration)==t['photoRegistrationSha256'];photo=read(a.photo_registration);before=(a.before_workspace.resolve()if a.before_workspace else W)/t['beforeEvidencePath'];assert sha(before/'change-plan.json')==t['beforePlanSha256'];cp=read(before/'change-plan.json');assert all(sha(before/'payload'/f['path'])==f['afterSha256']for f in cp['files']);pid=t['productId'];rel=pathlib.Path('web/platform/assets')/pid;src=before/'payload'/rel;dst=e/'payload'/rel;dst.mkdir(parents=True,exist_ok=True);old=read(src/'model.json');m=copy.deepcopy(old);plan=read(src/'model-plan.json');sources=read(src/'source-manifest.json');oldbin=(src/'geometry.bin').read_bytes();skta=read(before/'source-registration.json');ufl=read(W/skta['existingUFLRegistrationPath']);usb=read(W/ufl['existingUSBRegistrationPath']);M=np.eye(4);M[:2,:2]=np.array(usb['sourcePCBToModelXYRows']);M[:2,3]=np.array(usb['sourcePCBToModelXYRows']) @ np.array(photo['reconstructionNominalCenterPCBmm'])+np.array(usb['sourcePCBToModelXYTranslationMm']);M[2,3]=usb['moduleFrontMm'];width,height=photo['reconstructionNominalCapWidthHeightMm'];z=photo['heightAbovePCBmmEstimate'];wall=photo['wallThicknessMmEstimate'];radius=photo['cornerRadiusMmEstimate']
def rounded(w,h,z0,d,r):
 body=BRepPrimAPI_MakeBox(gp_Pnt(-w/2,-h/2,z0),w,h,d).Shape();f=BRepFilletAPI_MakeFillet(body);ex=TopExp_Explorer(body,TopAbs_EDGE)
 while ex.More():
  edge=TopoDS.Edge_s(ex.Current());b=Bnd_Box();BRepBndLib.AddOptimal_s(edge,b,False,False);v=b.Get()
  if abs(v[0]-v[3])<1e-7 and abs(v[1]-v[4])<1e-7 and v[5]-v[2]>d*.9:f.Add(r,edge)
  ex.Next()
 f.Build();assert f.IsDone();return f.Shape()
outer=rounded(width,height,0,z,radius);inner=rounded(width-2*wall,height-2*wall,-.01,z-wall+.01,radius-wall);cut=BRepAlgoAPI_Cut(outer,inner);cut.Build();assert cut.IsDone();shape=cut.Shape();BRepMesh_IncrementalMesh(shape,.005,False,.12,True).Perform();vertices=[];ex=TopExp_Explorer(shape,TopAbs_FACE)
while ex.More():
 face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
 if tri:
  for i in range(1,tri.NbTriangles()+1):
   ids=list(tri.Triangle(i).Get())
   if bool(face.Orientation()==TopAbs_REVERSED)!=bool(np.linalg.det(M[:3,:3])<0):ids[1],ids[2]=ids[2],ids[1]
   points=[]
   for ix in ids:p=tri.Node(ix).Transformed(loc.Transformation());points.append((M @ np.array([p.X(),p.Y(),p.Z(),1]))[:3])
   pts=np.array(points);n=np.cross(pts[1]-pts[0],pts[2]-pts[0]);length=np.linalg.norm(n)
   if length>1e-12:
    for p in pts:vertices.append([*p,*(n/length)])
 ex.Next()
v=np.array(vertices,dtype='<f4');note='Missing visible Plus RF shieldcap reconstructed independently from sameSKU actualfactoryphoto. Fourteen ownPCB throughholes establish imageplane homography (RMS.0144/max.0279mm residual is photo fit only); apparent cap13.1066x10.8438mm supports nominal13.1x10.8 at ownPCBcenter[148.6,106.7]. Elevatedcap parallax/camera distance unknown: XY/size +/-0.5mm is explicit visual estimate, not mechanical metrology. Height2+/-0.5mm above modeledPCBfront, wall.15/cornerR.2/materialtone are estimates. OrdinaryS3native Shield is only a height-scale reference; identity/supplier not proven and its lower.7mm intersects itsPCBtop range, so no nativegeometry is transplanted/trimmed. Thin openbottom cap keeps real enclosing surface; enclosed internals remain UNKNOWN. Overall light metal/label tone approximate; sticker printing/material layers are not reproduced. Existing UNKNOWN labels remain exact and may be physically covered on front by real opaquecap. No new interface/control/firmware or wholeproduct completion; B2B/battery/FPC50 and fullscreen stack review remain pending.';ids=['xiao-plus-native-pcb','plus-shield-front-photo','ordinary-s3-shield-height-reference'];part={'name':'xiao-rf-shield-photo','role':'component','color':'#d0d2cd','material':{'metalness':.2,'roughness':.65},'basis':'sameSKU-photo-registered-exterior-height-and-profile-estimated','sourceIds':ids,'notes':note,'sourceComponents':[],'byteOffset':len(oldbin),'vertexCount':len(v),'boundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]};assert part['name']not in[p['name']for p in m['parts']];m['parts'].append(part);plan['parts'].append({**{k:v for k,v in part.items()if k not in['byteOffset','vertexCount','boundsMm']},'geometry':{'shape':'photo-registered-thin-shield-cap','sourceToModelMatrixRows':M.tolist(),'estimatedOuterMm':[width,height,z],'wallMm':wall,'cornerRadiusMm':radius}});entries=[]
for name,id0 in[('same-sku-photo-receipt.json','plus-shield-front-photo'),('ordinary-s3-cad-receipt.json','ordinary-s3-shield-height-reference')]:
 q=read(e/name);q['id']=id0
 if id0=='ordinary-s3-shield-height-reference':q.update(extractedMemberSha256='870ad45c7af5d92324cec4c6ae65fbf86e3b049d5a97ab9ffd9039ebd73455dd',scope='Only ordinaryS3family height-scale source; no CAD geometry transferred and exactPlus shieldidentity/supplier unknown.')
 entries.append(q)
for seq in[sources,m['provenance']['sources'],plan['sources']]:
 for q in entries:assert q['id']not in{s['id']for s in seq};seq.append(copy.deepcopy(q))
for obj in[m,plan]:obj['limitations'].append(note)
base=e/'baseline'/rel;base.mkdir(parents=True,exist_ok=True)
for name in['model.json','model-plan.json','source-manifest.json']:(base/(name+'.gz')).write_bytes(gzip.compress((src/name).read_bytes(),mtime=0))
(dst/'geometry.bin').write_bytes(oldbin+v.tobytes());(dst/'unknown-module.svg').write_bytes((src/'unknown-module.svg').read_bytes());write(dst/'model-plan.json',plan);write(dst/'source-manifest.json',sources)
for name in['geometry.bin','model-plan.json','source-manifest.json','unknown-module.svg']:m['artifacts'][name]=sha(dst/name)
write(dst/'model.json',m);tri=v[:,:3].reshape(-1,3,3);centers=tri.mean(1);normal=v[:,3:].reshape(-1,3,3).mean(1);samples=[];inverse=np.linalg.inv(M)
for x,y in[(0,0),(3,0),(-3,0),(0,3),(0,-3)]:
 target=(M @ np.array([x,y,z,1]))[:3];candidates=np.flatnonzero((normal[:,2]>.99)&(abs(centers[:,2]-(M[2,3]+z))<1e-5));found=[]
 for ix in candidates:
  pa,pb,pc=tri[ix];u=pb-pa;w=pc-pa;d=target-pa;d00=np.dot(u,u);d01=np.dot(u,w);d11=np.dot(w,w);d20=np.dot(d,u);d21=np.dot(d,w);den=d00*d11-d01*d01
  if abs(den)<1e-12:continue
  b=(d11*d20-d01*d21)/den;c=(d00*d21-d01*d20)/den;weights=np.array([1-b-c,b,c])
  if min(weights)>=-1e-7:found.append((ix,weights))
 assert found;ix,weights=found[0];samples.append({'triangleIndex':int(ix),'barycentricWeights':weights.tolist(),'modelSurfacePointMm':(weights @ tri[ix]).tolist()})
assert len({tuple(p['modelSurfacePointMm'])for p in samples})==5
write(e/'source-registration.json',{'schemaVersion':1,'productId':pid,'partName':part['name'],'sourceToModelMatrixRows':M.tolist(),'photoRegistrationSha256':t['photoRegistrationSha256'],'nominalOuterMm':[width,height,z],'positionAndXYSizeUncertaintyMm':.5,'heightUncertaintyMm':.5,'wallThicknessEstimateMm':wall,'cornerRadiusEstimateMm':radius,'actualTopSurfaceSamples':samples,'topNormal':[0,0,1],'boundsMm':part['boundsMm'],'existingSKTARegistrationPath':skta.get('existingSKTARegistrationPath',t['beforeEvidencePath']+'/source-registration.json'),'fpc40RegistrationPath':t['fpc40RegistrationPath'],'existingUFLRegistrationPath':skta['existingUFLRegistrationPath'],'limits':[note]});write(e/'negative-fixture.json',{'beforeGeometryBytes':len(oldbin),'beforeGeometrySha256':dig(oldbin),'inverse':'Old fullbinary exactprefix; alloldparts/anchors/AA/presentation/UNKNOWN preserved.'});write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'dependsOnRepairCommit':t['beforeCommit'],'beforePlanSha256':t['beforePlanSha256'],'status':'sameSKU-photo-exterior-visual-estimate-not-exact-CAD','files':[{'path':str(rel/name),'beforeSha256':sha(src/name),'afterSha256':sha(dst/name)}for name in['model.json','model-plan.json','source-manifest.json','geometry.bin']],'unchangedFiles':[{'path':str(rel/'unknown-module.svg'),'sha256':sha(dst/'unknown-module.svg')}],'catalogChanges':[],'limits':[note]});print(json.dumps({'geometrySha256':sha(dst/'geometry.bin'),'vertices':len(v),'nominalOuterMm':[width,height,z],'boundsMm':part['boundsMm']}))
