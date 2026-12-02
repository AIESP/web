#!/usr/bin/env python3
"""Replace EE04 battery solid envelope with ownPCB and photo bounded PH exterior; supplier identity remains unknown."""
import argparse,pathlib,json,hashlib,copy,math,importlib.util,base64,gzip,numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakePrism
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon,BRepBuilderAPI_MakeFace
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut,BRepAlgoAPI_Common
from OCP.gp import gp_Pnt,gp_Vec
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--pcb',type=pathlib.Path,required=True);ap.add_argument('--before-workspace',type=pathlib.Path);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();dig=lambda b:hashlib.sha256(b).hexdigest();read=lambda p:json.loads(p.read_text());write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'));t=read(e/'targets.json');pid=t['productId'];assert sha(a.pcb)==t['pcbSha256'];before=(a.before_workspace.resolve()if a.before_workspace else W)/t['beforeEvidencePath'];assert sha(before/'change-plan.json')==t['beforePlanSha256'];cp=read(before/'change-plan.json');assert all(sha(before/'payload'/f['path'])==f['afterSha256']for f in cp['files']);rel=pathlib.Path('web/platform/assets')/pid;src=before/'payload'/rel;dst=e/'payload'/rel;dst.mkdir(parents=True,exist_ok=True);old=read(src/'model.json');m=copy.deepcopy(old);plan=read(src/'model-plan.json');sources=read(src/'source-manifest.json');raw=(src/'geometry.bin').read_bytes();spec=importlib.util.spec_from_file_location('pcb',W/'tools/derive-seeed-pcb-plans.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);tree=p.parse(a.pcb.read_text());props=lambda f:{x[1]:x[2]for x in p.elems(f,'property')};fp=next(f for f in p.elems(tree,'footprint')if props(f).get('Reference')=='J3');assert props(fp)['Value']=='A2001WF-02A';at=list(map(float,p.one(fp,'at')));pads=[{'id':x[1],'at':p.one(x,'at'),'size':p.one(x,'size')}for x in p.elems(fp,'pad')];assert len(pads)==4;theta=math.radians(at[2] if len(at)>2 else 0);B=np.array([[0,-1],[-1,0]]);R=np.array([[math.cos(theta),math.sin(theta)],[-math.sin(theta),math.cos(theta)]]);origin=np.array(plan['pcbDerivation']['sourceCoordinatesOriginMm']);M=np.eye(4);M[:2,:2]=B @ R;M[:2,3]=B @ (np.array(at[:2])-origin);M[2,3]=.8;host=np.array(next(part.get('matrixRows',np.eye(4).tolist())for part in plan['parts']if part['name']=='component-j3'));M=host @ M;assert np.linalg.det(M[:3,:3])<-.999999
box=lambda x,y,z,dx,dy,dz:BRepPrimAPI_MakeBox(gp_Pnt(x,y,z),dx,dy,dz).Shape()
housing=box(-3.95,-1.6,.05,7.9,6.0,5.45)
# Family envelope is dimensional; below inner profiles are explicitly estimated.
housing=BRepAlgoAPI_Cut(housing,box(-2.5,-.8,.65,5.0,5.21,4.15)).Shape()
# Two top slots visible in ownSKU factory photos. Fine widths/depths estimated.
for x in[-2.0,2.0]:housing=BRepAlgoAPI_Cut(housing,box(x-.2,.1,4.79,.4,4.31,.72)).Shape()
metals=[]
for x in[-1.,1.]:
 metals.extend([box(x-.25,-1.1,2.85,.5,4.35,.5),box(x-.25,-3.2,0,.5,2.1,.2),box(x-.25,-1.15,.15,.5,.5,2.7)])
# Solder tabs are nominal surface conductors at ownPCB pad positions; hidden paths unknown.
nails=[box(x-.35,1.6,0,.7,2.8,.15)for x in[-3.35,3.35]]
# Explicit estimated insert seats; original manufacturer triangle data are not being cut.
for seat in metals+nails:housing=BRepAlgoAPI_Cut(housing,seat).Shape()
shapes={'component-j3':[housing],'component-j3-contacts':metals,'component-j3-fitting-tabs':nails};colors={'component-j3':'#deded1','component-j3-contacts':'#b7b9b3','component-j3-fitting-tabs':'#b7b9b3'};positive=[]
for name,shape in[(f'contact-{i}',shape)for i,shape in enumerate(metals+nails)]:
 common=BRepAlgoAPI_Common(housing,shape).Shape();mass=GProp_GProps();BRepGProp.VolumeProperties_s(common,mass)
 if mass.Mass()>1e-8:positive.append({'part':name,'volumeMm3':mass.Mass()})
assert not positive,positive

note='Declared controller '+t['controllerId']+' own J3 sourcePCB declares A2001WF-02A with supplier SIGEYI/libraryStatus ReSpeakerV3 and local unavailable S2B-PH-SM4-TB-2.0-BAT STEP reference. Actual declared controller factory photographs show white sideentry housing and two top slots. EE02/EE04 frontphotos label wholeboard7mm; EE03/EE05 photo has no calibrated perconnector height. Common declared PH family nominal5.5mm remains bounded, not exact photogrammetry or a claim every kit shipment used identical supplierrevision. Own F.Fab outer7.9x7.6 includes rear sideflanges and mainbody7.9x6.0, pads2mm pitch. Primary JST PH family catalog S2B-PH-SM4-TB envelope7.9wide/6deep/5.5high is a declared family reference because ownPCB names this 3Dshape, not proof shippedconnector is JST; current official STEP links returnedHTML notCAD. Alternate manufacturer ZhiCheng publishes A2001WF-02A drawing with8.0+/-0.25 width/5.5+/-0.25height, sourcebrand differs from SIGEYI and nominalwidth.1 differs ownPCB/JST, retained. Existing2mm solid placeholder replaced with independent envelope housing and cavity, two2mm-pitch pins/rear tails and ownpad tabs. Cavity5.0wide/4.15high/.8rearwall, top slots.4wide, pinprofile and hiddenmetalpath/clipshape are estimates, not manufacturer nativeCAD or matingprecision. PCBfront.8 retained; contactbody intersections hidden in housing are not claimed electrically/mechanically exact. Nominal family height retains+/-0.5mm supplier/photo uncertainty and XY+/-0.25mm; finer cavity remains visualestimate, not metrology. Stablej3 observationanchor moved to nominal sideentry at ownF.Fab y4.4, profilecenter2.75 abovePCB, normaloutward; fivefocuspoints include lower/upper opening. Insert seats around the estimated metal are reconstructed cuts, not modified manufacturer CAD. No duplicateport/newinput/firmware or completeassembly claim. All other part ranges/anchors/AA/presentation/UNKNOWN remain exact.';sids=['pcb-layout','jst-ph-manufacturer-family-drawing',*t['photoSourceIds'],'a2001-alternate-manufacturer-drawing'];oldpart=next(q for q in m['parts']if q['name']=='component-j3');start=oldpart['byteOffset'];length=oldpart['vertexCount']*24;oldchunk=raw[start:start+length];newmeshes={}
for name,ss in shapes.items():
 vertices=[]
 for shape in ss:
  BRepMesh_IncrementalMesh(shape,.005,False,.12,True).Perform();ex=TopExp_Explorer(shape,TopAbs_FACE)
  while ex.More():
   face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
   if tri:
    for i in range(1,tri.NbTriangles()+1):
     ids=list(tri.Triangle(i).Get())
     if bool(face.Orientation()==TopAbs_REVERSED) != bool(np.linalg.det(M[:3,:3])<0):ids[1],ids[2]=ids[2],ids[1]
     pts=[]
     for ix in ids:v=tri.Node(ix).Transformed(loc.Transformation());pts.append((M @ np.array([v.X(),v.Y(),v.Z(),1]))[:3])
     pts=np.array(pts);n=np.cross(pts[1]-pts[0],pts[2]-pts[0]);norm=np.linalg.norm(n)
     if norm>1e-12:
      for q in pts:vertices.append([*q,*(n/norm)])
   ex.Next()
 newmeshes[name]=np.array(vertices,dtype='<f4')
newbody=newmeshes['component-j3'].tobytes();blob=bytearray(raw[:start]+newbody+raw[start+length:]);delta=len(newbody)-length
for part in m['parts']:
 if part['name']=='component-j3':part.update(color=colors[part['name']],basis='ownPCB-photo-family-reference-exterior-profile-estimated',sourceIds=sids,notes=note,vertexCount=len(newmeshes['component-j3']),boundsMm=[newmeshes['component-j3'][:,:3].min(0).tolist(),newmeshes['component-j3'][:,:3].max(0).tolist()]);part.pop('packageGeometry',None)
 elif part['byteOffset']>start:part['byteOffset']+=delta
for name,v in newmeshes.items():
 if name=='component-j3':continue
 m['parts'].append({'name':name,'role':'component','color':colors[name],'basis':'ownPCB-photo-family-reference-exterior-profile-estimated','sourceIds':sids,'footprintReference':'J3','notes':note,'sourceComponents':[],'byteOffset':len(blob),'vertexCount':len(v),'boundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]});blob.extend(v.tobytes())
transform=lambda v:(M @ np.r_[v,1])[:3].tolist();normal=(M[:3,:3] @ np.array([0,1,0])).tolist();a0=next(q for q in m['connectorAnchors']if q['id']=='j3');oldAnchor=copy.deepcopy(a0);a0.update(positionMm=transform([0,4.4,2.75]),normal=normal,tangent=(M[:3,:3] @ np.array([1,0,0])).tolist(),mouthViewSamplesMm=[transform(v)for v in[[0,4.4,2.75],[-2,4.4,2.75],[2,4.4,2.75],[0,4.4,1.0],[0,4.4,4.4]]],sourceIds=sids,basis='manufacturer-drawing-nominal-envelope-estimated-slot-profile-ownPCB',notes=note);assert a0['parentPart']=='component-j3';q=read(e/'manufacturer-drawing-receipt.json');q.update(id='jst-ph-manufacturer-family-drawing',kind='manufacturer-primary-family-catalog-reference',scope='Declared ownPCB 3Dshape reference S2B-PH-SM4-TB, latest primaryJSTcatalog page4. Shipped A2001WF/SIGEYI supplier identity unknown; not exactpartCAD. SourcePDF not copied to publicevidence.');assert q['sha256']==t['drawingSha256']
for seq in[sources,m['provenance']['sources'],plan['sources']]:assert q['id']not in{s['id']for s in seq};seq.append(copy.deepcopy(q))
q2=read(e/'alternate-A2001-drawing-receipt.json');q2.update(id='a2001-alternate-manufacturer-drawing',kind='alternate-manufacturer-same-partcode-drawing-negative',scope='Different manufacturer ZhiCheng/XinCheng branding, same A2001WF-02A code; body8.0mm differs ownPCB7.9. Not exact SIGEYI identity. Actual drawing image from primary productpage.');
for seq in[sources,m['provenance']['sources'],plan['sources']]:assert q2['id']not in{s['id']for s in seq};seq.append(copy.deepcopy(q2))
for obj in[m,plan]:obj['limitations'].append(note)
for q in plan['parts']:
 if q['name']=='component-j3':q.update(basis='ownPCB-photo-family-reference-exterior-profile-estimated',sourceIds=sids,notes=note,geometry={'shape':'drawing-reconstruction','sourceToModelMatrixRows':M.tolist(),'nominalEnvelopeMm':[7.9,7.6,5.5],'profileEstimated':True});q.pop('packageGeometry',None);q['matrixRows']=np.eye(4).tolist()
for name in list(shapes)[1:]:plan['parts'].append({k:v for k,v in next(q for q in m['parts']if q['name']==name).items()if k not in ['byteOffset','vertexCount','boundsMm']})
base=e/'baseline'/rel;base.mkdir(parents=True,exist_ok=True)
for name in['model.json','model-plan.json','source-manifest.json']:(base/(name+'.gz')).write_bytes(gzip.compress((src/name).read_bytes(),mtime=0))
(dst/'geometry.bin').write_bytes(blob);(dst/'unknown-module.svg').write_bytes((src/'unknown-module.svg').read_bytes());write(dst/'model-plan.json',plan);write(dst/'source-manifest.json',sources)
for n in['geometry.bin','model-plan.json','source-manifest.json','unknown-module.svg']:m['artifacts'][n]=sha(dst/n)
write(dst/'model.json',m);walls=[transform(v)for v in[[0,4.4,5.2],[0,4.4,.3],[-3.2,4.4,2.75],[3.2,4.4,2.75]]];write(e/'source-registration.json',{'schemaVersion':1,'productId':pid,'sourcePCBsha256':t['pcbSha256'],'sourceToModelMatrixRows':M.tolist(),'sourceFootprintProperties':props(fp),'sourceFootprintAt':at,'sourcePads':pads,'referenceEnvelopeMm':[7.9,7.6,5.5],'mainHousingMm':[7.9,6.,5.5],'nominalProfileEstimated':True,'nominalSupplierEnvelopeUncertaintyMm':{'XY':.25,'height':.5},'insertSeatsEstimated':True,'reconstructedHousingMetalPositiveIntersections':positive,'beforeAnchor':oldAnchor,'afterAnchor':a0,'actualMouthSamplesMm':a0['mouthViewSamplesMm'],'actualFrontWallSamplesMm':walls,'fixedCavityProbeSamplesMm':[transform([x,4.4,z])for x in[0,-2,-.6,.6,2]for z in[1.,2.5,4.4]],'existingBTBRegistrationPath':t['beforeEvidencePath']+'/source-registration.json','declaredControllerId':t['controllerId'],'hostPartMatrixRows':host.tolist(),'sourceSuffixMismatch':'SIGEYI A2001WF vs JST local3Dref and alternate ZhiCheng sameMPN; unknown exactsupplieridentity','limits':[note]});write(e/'negative-fixture.json',{'oldGeometrySha256':dig(raw),'oldGeometryBytes':len(raw),'oldBodyByteOffset':start,'oldBodyBytes':length,'oldBodyBase64':base64.b64encode(oldchunk).decode(),'newHousingBytes':len(newbody),'preservedSuffixBytes':len(raw)-start-length,'inverse':'Replace newhousing interval with exact864B oldsolid fixture and truncate appended newparts; other oldpart ranges are byteidentical.'});write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'dependsOnRepairCommit':'1f07bafa0cb9d63a1ad23950eaa48846bce3910a','beforePlanSha256':t['beforePlanSha256'],'status':'manufacturer-drawing-exterior-nominal-envelope-slot-and-profile-estimated','files':[{'path':str(rel/n),'beforeSha256':sha(src/n),'afterSha256':sha(dst/n)}for n in['model.json','model-plan.json','source-manifest.json','geometry.bin']],'unchangedFiles':[{'path':str(rel/'unknown-module.svg'),'sha256':sha(dst/'unknown-module.svg')}],'catalogChanges':[{'operation':'set-interface-fields','interfaceId':'battery','fields':{'modelAnchorId':'j3','modelAnchorType':'JST-PH-2','sourceIds':sids,'notes':note}}],'catalogSourceAppends':[{'operation':'append-if-id-absent-require-existing-url-match','source':{'id':v['id'],'title':title,'url':v['url'],'checkedAt':'2026-12-02','notes':'Actually fetched primary family/alternate drawing; exact raw SHA and original fetchedAt in source-manifest/model provenance. Different supplier identity retained; no derived model SHA in raw source.'}}for sid,title in[('jst-ph-manufacturer-family-drawing','JST PH manufacturer family catalog reference'),('a2001-alternate-manufacturer-drawing','Alternate A2001WF manufacturer drawing with supplier and width mismatch')]for v in[next(src for src in sources if src['id']==sid)]],'logicalCrosswalk':{'portId':'battery','anchorId':'j3','parentPart':'component-j3','existingModelAnchorId':'j3','sourceIds':sids,'notes':'Stable existinglogicalinterface; no duplicateconnector. Model mouth/profile estimate remains declared.'},'limits':[note]});print(json.dumps({'geometrySha256':sha(dst/'geometry.bin'),'addedParts':2,'mouth':a0['positionMm'],'normal':normal,'newHousingVertices':len(newmeshes['component-j3']),'bodyOverlapVolume':positive}))
