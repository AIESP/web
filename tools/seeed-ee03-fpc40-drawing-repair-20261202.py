#!/usr/bin/env python3
"""Replace EE03 J1 solid envelope with source-dimensional connector exterior; internal profiles estimated."""
import argparse,pathlib,json,hashlib,copy,math,importlib.util,base64,numpy as np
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
ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--pcb',type=pathlib.Path,required=True);ap.add_argument('--before-workspace',type=pathlib.Path);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();dig=lambda b:hashlib.sha256(b).hexdigest();read=lambda p:json.loads(p.read_text());write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'));t=read(e/'targets.json');pid=t['productId'];assert sha(a.pcb)==t['pcbSha256'];before=(a.before_workspace.resolve()if a.before_workspace else W)/t['beforeEvidencePath'];assert sha(before/'change-plan.json')==t['beforePlanSha256'];cp=read(before/'change-plan.json');assert all(sha(before/'payload'/f['path'])==f['afterSha256']for f in cp['files']);rel=pathlib.Path('web/platform/assets')/pid;src=before/'payload'/rel;dst=e/'payload'/rel;dst.mkdir(parents=True,exist_ok=True);old=read(src/'model.json');m=copy.deepcopy(old);plan=read(src/'model-plan.json');sources=read(src/'source-manifest.json');raw=(src/'geometry.bin').read_bytes();spec=importlib.util.spec_from_file_location('pcb',W/'tools/derive-seeed-pcb-plans.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);tree=p.parse(a.pcb.read_text());props=lambda f:{x[1]:x[2]for x in p.elems(f,'property')};fp=next(f for f in p.elems(tree,'footprint')if props(f).get('Reference')=='J1');assert props(fp)['Value']=='AFC24-S40FIA-00';at=list(map(float,p.one(fp,'at')));pads=[{'id':x[1],'at':p.one(x,'at'),'size':p.one(x,'size')}for x in p.elems(fp,'pad')];assert len(pads)==42;assert[p['id']for p in pads[:40]]==list(map(str,range(1,41)));theta=math.radians(at[2]);B=np.array([[0,-1],[-1,0]]);R=np.array([[math.cos(theta),math.sin(theta)],[-math.sin(theta),math.cos(theta)]]);origin=np.array(plan['pcbDerivation']['sourceCoordinatesOriginMm']);M=np.eye(4);M[:2,:2]=B @ R;M[:2,3]=B @ (np.array(at[:2])-origin);M[2,3]=.8;assert np.linalg.det(M[:3,:3])<-.999999
box=lambda x,y,z,dx,dy,dz:BRepPrimAPI_MakeBox(gp_Pnt(x,y,z),dx,dy,dz).Shape();poly=BRepBuilderAPI_MakePolygon()
for x,y in[(-11.75,.25),(11.75,.25),(11.8,5.15),(-11.8,5.15)]:poly.Add(gp_Pnt(x,y,.1))
poly.Close();housing=BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(poly.Wire()).Face(),gp_Vec(0,0,1.9)).Shape();cavity=box(-10.3,3.05,.65,20.6,2.11,.7);housing=BRepAlgoAPI_Cut(housing,cavity).Shape();seat=box(-10.3,.25,1.65,20.6,1.05,.36);housing=BRepAlgoAPI_Cut(housing,seat).Shape();latch=box(-10.3,.25,1.65,20.6,1.05,.35);metals=[]
for i in range(40):
 x=9.75-i*.5;metals.extend([box(x-.075,-.65,0,.15,.9,.2),box(x-.075,3.05,.65,.15,1.85,.1),box(x-.075,3.05,1.25,.15,1.85,.1)])
nails=[box(x-.4,2.4,0,.8,1.5,.1)for x in[-11.4,11.4]];shapes={'component-j1':[housing],'component-j1-latch':[latch],'component-j1-contacts':metals,'component-j1-fitting-nails':nails};colors={'component-j1':'#deded1','component-j1-latch':'#333736','component-j1-contacts':'#bba985','component-j1-fitting-nails':'#b7b9b3'};positive=[]
for name,shape in[('latch',latch),*[(f'contact-{i}',s)for i,s in enumerate(metals)],*[(f'nail-{i}',s)for i,s in enumerate(nails)]]:
 common=BRepAlgoAPI_Common(housing,shape).Shape();props0=GProp_GProps();BRepGProp.VolumeProperties_s(common,props0)
 if props0.Mass()>1e-8:positive.append({'part':name,'volumeMm3':props0.Mass()})
assert not positive,positive
note='Own EE03 J1 exact MPN AFC24-S40FIA-00 and 40x0.5mm contact pads +2 fitting pads identify manufacturer AFC24 approval-drawing 40-circuit row: A19.5 B20.6 C23.5 D23.6, bodydepth4.9, overalldepthwithtail5.8, closedheight2/open3.1. Existing solid F.Fab envelope is replaced, not hidden. New exterior white housing/black closed latch/40 rear terminals, paired inner contact strips and two fitting nails are reconstructed. Body nominal envelope/pitch from drawing; slotheight.7/center1.0/depth2.1 registration, latchseat/profile, metal strip widths/heights and detailed nail shape are explicit profile estimates, not manufacturer nativeCAD or mating precision. HostPCBfront.8 is retained; solder metal overlaps retained copper thickness.035, not zero soldercontact overlap claimed. SameSKU factory front photo shows closed latch and outward cableentry. Indicator sourceCAD connector-sized BREP32 has only6faces and21x4.15194x2mm envelope, not confirmed exactMPN detailedCAD; not transferred. Other original geometry/normals, three other anchors, AA/presentation/UNKNOWN and K1K2/USB/UFL remain exact. No new control/input/firmware behavior. Fullscreen stack/B2B/RFshield/batteryconnector remain pending.';sids=['pcb-layout','jushuo-afc24-manufacturer-drawing','ee03-front-jpg'];oldpart=next(q for q in m['parts']if q['name']=='component-j1');start=oldpart['byteOffset'];length=oldpart['vertexCount']*24;oldchunk=raw[start:start+length];newmeshes={}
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
newbody=newmeshes['component-j1'].tobytes();blob=bytearray(raw[:start]+newbody+raw[start+length:]);delta=len(newbody)-length
for part in m['parts']:
 if part['name']=='component-j1':part.update(color=colors[part['name']],basis='exact-MPN-manufacturer-drawing-exterior-profile-estimated',sourceIds=sids,notes=note,vertexCount=len(newmeshes['component-j1']),boundsMm=[newmeshes['component-j1'][:,:3].min(0).tolist(),newmeshes['component-j1'][:,:3].max(0).tolist()]);part.pop('packageGeometry',None)
 elif part['byteOffset']>start:part['byteOffset']+=delta
for name,v in newmeshes.items():
 if name=='component-j1':continue
 m['parts'].append({'name':name,'role':'component','color':colors[name],'basis':'exact-MPN-manufacturer-drawing-exterior-profile-estimated','sourceIds':sids,'footprintReference':'J1','notes':note,'sourceComponents':[],'byteOffset':len(blob),'vertexCount':len(v),'boundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]});blob.extend(v.tobytes())
transform=lambda v:(M @ np.r_[v,1])[:3].tolist();normal=(M[:3,:3] @ np.array([0,1,0])).tolist();a0=next(q for q in m['connectorAnchors']if q['id']=='j1');oldAnchor=copy.deepcopy(a0);a0.update(positionMm=transform([0,5.15,1.0]),normal=normal,tangent=(M[:3,:3] @ np.array([1,0,0])).tolist(),mouthViewSamplesMm=[transform([x,5.15,1.0])for x in[0,-9,-4.5,4.5,9]],sourceIds=sids,basis='manufacturer-drawing-nominal-envelope-estimated-slot-profile-ownPCB',notes=note);assert a0['parentPart']=='component-j1';q=read(e/'manufacturer-drawing-receipt.json');q.update(id='jushuo-afc24-manufacturer-drawing',kind='manufacturer-approval-drawing-distributor-mirror',scope='Exact AFC24-S40FIA-00 family row40; manufacturer drawing page2; no nativeCAD. SourcePDF carries publiccompanycontactdetails; do not copyrawPDF into publicevidence.');assert q['sha256']==t['drawingSha256']
for seq in[sources,m['provenance']['sources'],plan['sources']]:assert q['id']not in{s['id']for s in seq};seq.append(copy.deepcopy(q))
for obj in[m,plan]:obj['limitations'].append(note)
for q in plan['parts']:
 if q['name']=='component-j1':q.update(basis='exact-MPN-manufacturer-drawing-exterior-profile-estimated',sourceIds=sids,notes=note,geometry={'shape':'drawing-reconstruction','sourceToModelMatrixRows':M.tolist(),'nominalEnvelopeMm':[23.6,4.9,2.0],'profileEstimated':True});q.pop('packageGeometry',None)
for name in list(shapes)[1:]:plan['parts'].append({k:v for k,v in next(q for q in m['parts']if q['name']==name).items()if k not in ['byteOffset','vertexCount','boundsMm']})
base=e/'baseline'/rel;base.mkdir(parents=True,exist_ok=True)
for name in['model.json','model-plan.json','source-manifest.json']:(base/name).write_bytes((src/name).read_bytes())
(dst/'geometry.bin').write_bytes(blob);(dst/'unknown-module.svg').write_bytes((src/'unknown-module.svg').read_bytes());write(dst/'model-plan.json',plan);write(dst/'source-manifest.json',sources)
for n in['geometry.bin','model-plan.json','source-manifest.json','unknown-module.svg']:m['artifacts'][n]=sha(dst/n)
write(dst/'model.json',m);walls=[transform([x,5.15,z])for x,z in[(0,1.6),(0,.4),(-10.9,1),(10.9,1)]];write(e/'source-registration.json',{'schemaVersion':1,'productId':pid,'sourcePCBsha256':t['pcbSha256'],'sourceToModelMatrixRows':M.tolist(),'sourceFootprintProperties':props(fp),'sourceFootprintAt':at,'sourcePads':pads,'manufacturerDrawingRow40':{'A':19.5,'B':20.6,'C':23.5,'D':23.6,'bodyDepth':4.9,'overallDepthWithTails':5.8,'closedHeight':2.,'openHeight':3.1,'pitch':.5},'modelClosedLatchOnly':True,'estimatedProfile':{'slotWidthMm':20.6,'slotHeightMm':.7,'slotCenterAbovePCBmm':1.,'slotDepthMm':2.1,'latchMm':[20.6,1.05,.35],'contactStripWidthsMm':.15,'innerStripThicknessMm':.1,'fittingNailMm':[.8,1.5,.1]},'beforeAnchor':oldAnchor,'afterAnchor':a0,'actualMouthSamplesMm':a0['mouthViewSamplesMm'],'actualFrontWallSamplesMm':walls,'newSolidPositiveHousingIntersections':positive,'existingUFLRegistrationPath':t['existingUFLRegistrationPath'],'existingSKTARegistrationPath':t['beforeEvidencePath']+'/source-registration.json','limits':[note]});write(e/'negative-fixture.json',{'oldGeometrySha256':dig(raw),'oldGeometryBytes':len(raw),'oldBodyByteOffset':start,'oldBodyBytes':length,'oldBodyBase64':base64.b64encode(oldchunk).decode(),'newHousingBytes':len(newbody),'preservedSuffixBytes':len(raw)-start-length,'inverse':'Replace newhousing interval with exact864B oldsolid fixture and truncate appended newparts; other oldpart ranges are byteidentical.'});write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'dependsOnRepairCommit':'b1f07b8989a2000dc95772b04a271ce721355cc9','beforePlanSha256':t['beforePlanSha256'],'status':'manufacturer-drawing-exterior-nominal-envelope-slot-and-profile-estimated','files':[{'path':str(rel/n),'beforeSha256':sha(src/n),'afterSha256':sha(dst/n)}for n in['model.json','model-plan.json','source-manifest.json','geometry.bin']],'unchangedFiles':[{'path':str(rel/'unknown-module.svg'),'sha256':sha(dst/'unknown-module.svg')}],'catalogChanges':[],'logicalCrosswalk':{'portId':'epaper-fpc','anchorId':'j1','parentPart':'component-j1','existingModelAnchorId':'j1','sourceIds':sids,'notes':'Stable existinglogicalinterface; no duplicateconnector. Model mouth/profile estimate remains declared.'},'limits':[note]});print(json.dumps({'geometrySha256':sha(dst/'geometry.bin'),'addedParts':3,'mouth':a0['positionMm'],'normal':normal,'newHousingVertices':len(newmeshes['component-j1']),'bodyOverlapVolume':positive}))
