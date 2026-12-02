#!/usr/bin/env python3
"""Reconstruct missing K1/K2 exterior envelopes from exact-MPN drawing; native .73 conflict not transferred."""
import argparse,pathlib,json,hashlib,copy,math,importlib.util,numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakeSphere
from OCP.BRepBuilderAPI import BRepBuilderAPI_GTransform
from OCP.BRepAlgoAPI import BRepAlgoAPI_Fuse
from OCP.gp import gp_Pnt,gp_GTrsf
from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_EDGE,TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--module-pcb',type=pathlib.Path,required=True);ap.add_argument('--before-workspace',type=pathlib.Path);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();dig=lambda b:hashlib.sha256(b).hexdigest();read=lambda p:json.loads(p.read_text());write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'));t=read(e/'targets.json');pid=t['productId'];assert sha(a.module_pcb)==t['modulePCBsha256'];before=(a.before_workspace.resolve()if a.before_workspace else W)/t['beforeEvidencePath'];assert sha(before/'change-plan.json')==t['beforePlanSha256'];bp=read(before/'change-plan.json');assert all(sha(before/'payload'/f['path'])==f['afterSha256']for f in bp['files']);rel=pathlib.Path('web/platform/assets')/pid;src=before/'payload'/rel;dest=e/'payload'/rel;dest.mkdir(parents=True,exist_ok=True);old=read(src/'model.json');m=copy.deepcopy(old);plan=read(src/'model-plan.json');sources=read(src/'source-manifest.json');oldbin=(src/'geometry.bin').read_bytes();assert dig(oldbin)==old['artifacts']['geometry.bin'];oldUFReg=read(before/'source-registration.json');usbReg=read(W/oldUFReg['existingUSBRegistrationPath']);B=np.array(usbReg['sourcePCBToModelXYRows']);trans=np.array(usbReg['sourcePCBToModelXYTranslationMm']);spec=importlib.util.spec_from_file_location('pcb',W/'tools/derive-seeed-pcb-plans.py');pcb=importlib.util.module_from_spec(spec);spec.loader.exec_module(pcb);tree=pcb.parse(a.module_pcb.read_text());props=lambda f:{p[1]:p[2]for p in pcb.elems(f,'property')};R=lambda z:np.array([[math.cos(math.radians(z)),math.sin(math.radians(z))],[-math.sin(math.radians(z)),math.cos(math.radians(z))]]);body=BRepPrimAPI_MakeBox(gp_Pnt(-1.3,-.8,0),2.6,1.6,.25).Shape();fillet=BRepFilletAPI_MakeFillet(body);ex=TopExp_Explorer(body,TopAbs_EDGE)
while ex.More():
 edge=TopoDS.Edge_s(ex.Current());b=Bnd_Box();BRepBndLib.AddOptimal_s(edge,b,False,False);v=b.Get()
 if abs(v[0]-v[3])<1e-7 and abs(v[1]-v[4])<1e-7 and v[5]-v[2]>.2:fillet.Add(.1,edge)
 ex.Next()
fillet.Build();assert fillet.IsDone();body=fillet.Shape()
for sx in[-1,1]:
 for sy in[-1,1]:
  ear=BRepPrimAPI_MakeBox(gp_Pnt(-1.5 if sx<0 else 1.3,sy*.3-.15,0),.2,.3,.04).Shape();f=BRepAlgoAPI_Fuse(body,ear);f.Build();assert f.IsDone();body=f.Shape()
g=gp_GTrsf()
for i in range(1,4):
 for j in range(1,5):g.SetValue(i,j,float([.625,.4,.28][i-1])if i==j else .25 if i==3 and j==4 else 0.)
dome=BRepBuilderAPI_GTransform(BRepPrimAPI_MakeSphere(1.,0.,math.pi/2).Shape(),g,True).Shape();f=BRepAlgoAPI_Fuse(body,dome);f.Build();assert f.IsDone();body=f.Shape();b=Bnd_Box();BRepBndLib.AddOptimal_s(body,b,False,False);nativeBounds=list(b.Get());assert np.allclose(nativeBounds,[-1.5,-.8,0,1.5,.8,.53],atol=1e-6);BRepMesh_IncrementalMesh(body,.003,False,.12,True).Perform();records=[];blob=bytearray(oldbin);note='ExactPlusPCB K1/K2 declares SKTAAAE010/311021459; reconstructed only visiblepackage exterior from AlpsDrawingNo1 (manufacturerpaper mirrored bydistributor, currentofficialpage independently confirms body2.6x1.6x.53). Overallterminal length3mm, bodyXYandheight +/-0.1mm per drawing. Domefootprint1.25x.8mm/bodyshoulder.25mm/cornerR.1/earprofile are visualdrawing estimates, not dimensionedmanufacturerCAD or knowninternalcontacts. The officialordinaryS3 native SKTAAAE010v1 bounds have.73mm totalheight versus .53+/-0.1; that prototype is not transferred, scaled, or silentlyre-registered. OwnPlus K1/K2 footprints establish XY/rotation and modeledPCBfront2.6mm establishes nominalmountplane; hostmodulebottom1mm/.2mmgap estimate remains. Surfacecolors are approximate; no newcontrolId/input/firmware behavior or ports added. Originalanchors, alloldgeometry/presentation/AA and fullUFL/USB/FPC/IO repair remain exact; RFshield/B2B/J1FPC50 and fullstackqueue pending.';sids=['xiao-plus-native-pcb','alps-skta-drawing-mirror','alps-skta-primary-product','plus-control-front-illustration']
for ref in['K1','K2']:
 fp=next(f for f in pcb.elems(tree,'footprint')if props(f).get('Reference')==ref);assert props(fp)['Value']=='SKTAAAE010/311021459';at=list(map(float,pcb.one(fp,'at')));M=np.eye(4);M[:2,:2]=B @ R(at[2]) @ np.diag([1,-1]);M[:2,3]=B @ at[:2]+trans;M[2,3]=usbReg['moduleFrontMm'];assert np.linalg.det(M[:3,:3])>.999999;vertices=[];ex=TopExp_Explorer(body,TopAbs_FACE)
 while ex.More():
  face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
  if tri:
   for i in range(1,tri.NbTriangles()+1):
    ids=list(tri.Triangle(i).Get())
    if face.Orientation()==TopAbs_REVERSED:ids[1],ids[2]=ids[2],ids[1]
    pts=[]
    for ix in ids:v=tri.Node(ix).Transformed(loc.Transformation());pts.append((M @ np.array([v.X(),v.Y(),v.Z(),1]))[:3])
    pts=np.array(pts);n=np.cross(pts[1]-pts[0],pts[2]-pts[0]);length=np.linalg.norm(n)
    if length>1e-12:
     for p in pts:vertices.append([*p,*(n/length)])
  ex.Next()
 v=np.array(vertices,dtype='<f4');name='xiao-skta-'+ref.lower();assert name not in[p['name']for p in m['parts']];part={'name':name,'role':'component','color':'#979c95','basis':'exact-MPN-manufacturer-drawing-exterior-reconstruction-profile-estimated','footprintReference':ref,'sourcePartNumber':'SKTAAAE010','sourceIds':sids,'sourceComponents':[],'notes':note,'byteOffset':len(blob),'vertexCount':len(v),'boundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]};m['parts'].append(part);blob.extend(v.tobytes());tri=v[:,:3].reshape(-1,3,3);centres=tri.mean(1);native=np.linalg.solve(M[:3,:3],(centres-M[:3,3]).T).T;norm=v[:,3:].reshape(-1,3,3).mean(1);normLocal=(M[:3,:3].T @ norm.T).T;good=np.flatnonzero((native[:,2]>.35)&(normLocal[:,2]>.3));targets=[]
 for x,y in[(0,0),(.3,0),(-.3,0),(0,.2),(0,-.2)]:
  ix=min(good,key=lambda i:(native[i,0]-x)**2+(native[i,1]-y)**2);targets.append({'triangleIndex':int(ix),'nativeBarycenterMm':native[ix].tolist(),'modelBarycenterMm':centres[ix].tolist()})
 p={k:q for k,q in part.items()if k not in['byteOffset','vertexCount','boundsMm']};p['geometry']={'shape':'manufacturer-drawing-exterior','sourceToModelMatrixRows':M.tolist(),'nominalBodyMm':[2.6,1.6,.53],'nominalTerminalLengthMm':3.,'unDimensionedProfileEstimate':{'bodyShoulderHeightMm':.25,'domeRadiiMm':[.625,.4,.28],'cornerRadiusMm':.1,'earMm':[.2,.3,.04]}};plan['parts'].append(p);records.append({'reference':ref,'partName':name,'sourceFootprintProperties':props(fp),'sourceFootprintAt':at,'sourcePadGeometry':[{'id':p[1],'at':pcb.one(p,'at'),'size':pcb.one(p,'size'),'net':pcb.one(p,'net')}for p in pcb.elems(fp,'pad')],'sourceToModelMatrixRows':M.tolist(),'modelBoundsMm':part['boundsMm'],'normal':(M[:3,:3] @ np.array([0,0,1])).tolist(),'actualSurfaceSamples':targets,'sourceControlMeaning':'RESET/CHIP_PU'if ref=='K1'else'BOOT/GPIO0','runtimeControlIdAdded':False})
q=read(e/'manufacturer-drawing-receipt.json');q['id']='alps-skta-drawing-mirror';entries=[q,{'id':'alps-skta-primary-product','url':'https://tech.alpsalpine.com/e/products/detail/SKTAAAE010/','status':'linked','kind':'manufacturer-specification','notes':'Currentprimarypage publicly lists2.6x1.6x.53. DirectlocalHTML/GIF/PDFrequests returned403; webtool couldread publicpage/catalog. No rawHTTParchivehash or fetchedtime invented for thislink.'}]
q=read(e/'plus-front-pinout.png.receipt.json');q['id']='plus-control-front-illustration';q['kind']='manufacturer-pinout-illustration';q['notes']='SamePlusSKU frontillustration identifies R/RESET and B/BOOT; dimensions from exactMPN manufacturerdrawing, not screenshotmetric.';entries.append(q)
for seq in[sources,m['provenance']['sources'],plan['sources']]:
 for q in entries:assert q['id']not in{x['id']for x in seq};seq.append(copy.deepcopy(q))
for q in[m,plan]:q['limitations'].append(note)
base=e/'baseline'/rel;base.mkdir(parents=True,exist_ok=True)
for n in['model.json','model-plan.json','source-manifest.json']:(base/n).write_bytes((src/n).read_bytes())
(dest/'geometry.bin').write_bytes(blob);(dest/'unknown-module.svg').write_bytes((src/'unknown-module.svg').read_bytes());write(dest/'model-plan.json',plan);write(dest/'source-manifest.json',sources)
for n in['geometry.bin','model-plan.json','source-manifest.json','unknown-module.svg']:m['artifacts'][n]=sha(dest/n)
write(dest/'model.json',m);write(e/'source-registration.json',{'schemaVersion':1,'productId':pid,'parts':records,'manufacturerNominalBodyMm':[2.6,1.6,.53],'manufacturerNominalTerminalLengthMm':3.,'manufacturerXYAndHeightToleranceMm':.1,'nativeReconstructionBoundsMm':nativeBounds,'allExistingPartBytesAndAnchorsAndPresentationExact':True,'existingUFLRegistrationPath':t['beforeEvidencePath']+'/source-registration.json','existingUFLChangePlanPath':t['beforeEvidencePath']+'/change-plan.json','regressionKind':oldUFReg['regressionKind'],'nativeCADNotAdopted':{'sourceStepSha256':'870ad45c7af5d92324cec4c6ae65fbf86e3b049d5a97ab9ffd9039ebd73455dd','partDefinition':'SKTAAAE010 v1','boundsMm':[-1.545,-.8,0,1.545,.8,.73],'heightDifferenceFromNominalMm':.2,'datumOrVersionDifferenceUnresolved':True},'limits':[note]});write(e/'negative-fixture.json',{'beforeGeometryBytes':len(oldbin),'beforeGeometrySha256':dig(oldbin),'inverse':'Old fullbinary remains exactprefix; reconstruct from candidateafter without oldpayload copy.'});write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'dependsOnRepairCommit':'322de72d74ed9bece05439eaf23b0172f93d6d0c','beforePlanSha256':t['beforePlanSha256'],'status':'manufacturer-drawing-visible-package-reconstruction-profile-estimate','files':[{'path':str(rel/n),'beforeSha256':sha(src/n),'afterSha256':sha(dest/n)}for n in['model.json','model-plan.json','source-manifest.json','geometry.bin']],'unchangedFiles':[{'path':str(rel/'unknown-module.svg'),'sha256':sha(dest/'unknown-module.svg')}],'catalogChanges':[],'limits':[note]});print(json.dumps({'addedParts':len(records),'nativeEnvelopeMm':nativeBounds,'afterGeometryBytes':len(blob),'geometrySha256':dig(bytes(blob))}))
