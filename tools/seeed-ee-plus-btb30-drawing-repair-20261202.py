#!/usr/bin/env python3
"""Restore declared Plus J3 BTB30 exterior from manufacturer family drawing and own PCB, observation only."""
import argparse,pathlib,json,hashlib,copy,gzip,importlib.util,math,numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
from OCP.gp import gp_Pnt
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_EDGE,TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--pcb',type=pathlib.Path,required=True);ap.add_argument('--before-workspace',type=pathlib.Path);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();dig=lambda b:hashlib.sha256(b).hexdigest();write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'));t=read(e/'targets.json');assert sha(a.pcb)==t['pcbSha256'];before=(a.before_workspace.resolve()if a.before_workspace else W)/t['beforeEvidencePath'];assert sha(before/'change-plan.json')==t['beforePlanSha256'];cp=read(before/'change-plan.json');assert all(sha(before/'payload'/f['path'])==f['afterSha256']for f in cp['files']);pid=t['productId'];rel=pathlib.Path('web/platform/assets')/pid;src=before/'payload'/rel;dst=e/'payload'/rel;dst.mkdir(parents=True,exist_ok=True);old=read(src/'model.json');m=copy.deepcopy(old);plan=read(src/'model-plan.json');sources=read(src/'source-manifest.json');raw=(src/'geometry.bin').read_bytes();shield=read(before/'source-registration.json');ufl=read(W/shield['existingUFLRegistrationPath']);usb=read(W/ufl['existingUSBRegistrationPath']);spec=importlib.util.spec_from_file_location('pcb',W/'tools/derive-seeed-pcb-plans.py');pcb=importlib.util.module_from_spec(spec);spec.loader.exec_module(pcb);tree=pcb.parse(a.pcb.read_text());props=lambda f:{p[1]:p[2]for p in pcb.elems(f,'property')};fp=next(f for f in pcb.elems(tree,'footprint')if props(f).get('Reference')=='J3');assert props(fp)['MPN']=='LBF11-G30P-BOR';assert pcb.one(fp,'layer')==['F.Cu'];at=list(map(float,pcb.one(fp,'at')));theta=math.radians(at[2]if len(at)>2 else 0);R=np.array([[math.cos(theta),math.sin(theta)],[-math.sin(theta),math.cos(theta)]]);B=np.array(usb['sourcePCBToModelXYRows']);M=np.eye(4);M[:2,:2]=B @ R;M[:2,3]=B @ np.array(at[:2])+np.array(usb['sourcePCBToModelXYTranslationMm']);M[2,3]=usb['moduleFrontMm'];pads=[{'id':p[1],'at':pcb.one(p,'at'),'size':pcb.one(p,'size'),'net':pcb.one(p,'net')}for p in pcb.elems(fp,'pad')];assert len(pads)==34;box=lambda x,y,z,dx,dy,dz:BRepPrimAPI_MakeBox(gp_Pnt(x,y,z),dx,dy,dz).Shape()
def roundbox(w,h,z,d,r):
 body=box(-w/2,-h/2,z,w,h,d);fillet=BRepFilletAPI_MakeFillet(body);ex=TopExp_Explorer(body,TopAbs_EDGE)
 while ex.More():
  edge=TopoDS.Edge_s(ex.Current());b=Bnd_Box();BRepBndLib.AddOptimal_s(edge,b,False,False);v=b.Get()
  if abs(v[0]-v[3])<1e-7 and abs(v[1]-v[4])<1e-7 and v[5]-v[2]>d*.9:fillet.Add(r,edge)
  ex.Next()
 fillet.Build();assert fillet.IsDone();return fillet.Shape()
body=roundbox(7.52,2.45,.05,1.09,.1);body=BRepAlgoAPI_Cut(body,box(-3.46,-.925,.30,6.92,1.85,.85)).Shape()
for x in[-1.6,1.6]:
 pocket=roundbox(1.0,.25,.18,.13,.1);from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
 from OCP.gp import gp_Trsf,gp_Vec
 tr=gp_Trsf();tr.SetTranslation(gp_Vec(x,0,0));pocket=BRepBuilderAPI_Transform(pocket,tr,True).Shape();body=BRepAlgoAPI_Cut(body,pocket).Shape()
metal=[]
for p in pads:
 x,y=map(float,p['at'][:2]);side=1 if y>0 else-1;w=.15 if int(p['id'])<=30 else .35;metal.append(box(x-w/2,1.225 if side>0 else-1.485,0,w,.26,.10))
 if int(p['id'])<=30:metal.append(box(x-.075,.825 if side>0 else-.925,.35,.15,.10,.70))
shapes={'xiao-btb-30-drawing':[body],'xiao-btb-30-contacts':metal};colors={'xiao-btb-30-drawing':'#333635','xiao-btb-30-contacts':'#bda777'};note='Plus ownPCB J3 declares LianXingWang LBF11-G30P-BOR and34pads (30contacts+4extra solderpads). PrimaryLXW family drawing page1 header LBF**-G**P-BOR01: heightcode11=1.14H,30P A7.52 B5.60 C1.50, pitch.4, bodydepth2.45/inner1.85/withleads2.97,height1.14+/-0.15; length/depth +/-0.2. PCB omitted01 suffix and manufacturerpage10pin/30pin +1.14/1.15 template inconsistencies are retained, not exact shippedrevision/mating proof. OwnFP F.Fab7.53x2.376 differs nominalbody7.52x2.45; ownrowpadcenters+/-1.15 differ recommendedlandpattern; sourcephysicaltails may extend.01 past nominalownpadend, no solderfitcertification. Exterior blackframe/30innercontactstrips/30tails+4extra soldertabs independently reconstructed, not SenseHiroseCAD transplanted. Innerfloor.30/base.05, wall/end/profile, two shallow1x.25 recesses, stripthickness/materialRGB are explicit profileestimates; hidden metalpath/actual recess throughdepth remain UNKNOWN. Extra32 pad is sourceNC, others31/33/34 sourceGND; no inferred allgroundmapping or electrical pins exposed. Center observationmouth on unmated topplane1.14 above ownmodulePCB; normal+Z follows visiblemanufacturerisometric and actualPlusfrontphoto. No pin1/matingcertification/firmware claim. Existing anchors/oldgeometry/UNKNOWN/AA/presentation/input exact; RFcap estimatedgaps and otherremaining mechanicalqueue retained.';sids=['xiao-plus-native-pcb','lxw-lbf-header-drawing','plus-shield-front-photo'];blob=bytearray(raw);partrecords=[]
for name,ss in shapes.items():
 vs=[]
 for shape in ss:
  BRepMesh_IncrementalMesh(shape,.005,False,.12,True).Perform();ex=TopExp_Explorer(shape,TopAbs_FACE)
  while ex.More():
   face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
   if tri:
    for i in range(1,tri.NbTriangles()+1):
     ids=list(tri.Triangle(i).Get())
     if bool(face.Orientation()==TopAbs_REVERSED)!=bool(np.linalg.det(M[:3,:3])<0):ids[1],ids[2]=ids[2],ids[1]
     pts=[]
     for ix in ids:p=tri.Node(ix).Transformed(loc.Transformation());pts.append((M @ np.array([p.X(),p.Y(),p.Z(),1]))[:3])
     pts=np.array(pts);n=np.cross(pts[1]-pts[0],pts[2]-pts[0]);norm=np.linalg.norm(n)
     if norm>1e-12:
      for p in pts:vs.append([*p,*(n/norm)])
   ex.Next()
 v=np.array(vs,dtype='<f4');part={'name':name,'role':'component','color':colors[name],'basis':'manufacturer-LBF11-family-drawing-ownPCB-exterior-profile-estimated-suffix-unknown','sourceIds':sids,'footprintReference':'Plus:J3','notes':note,'sourceComponents':[],'byteOffset':len(blob),'vertexCount':len(v),'boundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]};assert name not in[p['name']for p in m['parts']];m['parts'].append(part);blob.extend(v.tobytes());plan['parts'].append({**{k:v for k,v in part.items()if k not in['byteOffset','vertexCount','boundsMm']},'geometry':{'shape':'manufacturer-drawing-exterior','sourceToModelMatrixRows':M.tolist(),'nominalEnvelopeMm':[7.52,2.97,1.14],'profileEstimated':True}});partrecords.append(part)
transform=lambda p:(M @ np.r_[p,1])[:3].tolist();anchor={'id':'xiao-btb-30','type':'BTB-30-0.4','parentPart':'xiao-btb-30-drawing','positionMm':transform([0,0,1.14]),'normal':[0,0,1],'tangent':(M[:3,:3] @ np.array([1,0,0])).tolist(),'mouthViewSamplesMm':[transform([x,0,1.14])for x in[0,-2.4,-1.2,1.2,2.4]],'sourceIds':sids,'allowConnections':False,'basis':'manufacturer-ownPCB-LBF11-drawing-observation-mouth-profile-estimated','notes':note};assert anchor['id']not in[a['id']for a in m['connectorAnchors']];m['connectorAnchors'].append(anchor);q=read(e/'manufacturer-drawing-receipt.json');assert q['sha256']==t['drawingSha256'];q.update(id='lxw-lbf-header-drawing',kind='manufacturer-family-drawing',scope='Page1 30pin/height11/headerP family BOR01. SourcePCB declaresBOR without01; suffixrevision/landpattern differences unresolved; exteriorreference only, no manufacturerCAD.')
for seq in[sources,m['provenance']['sources'],plan['sources']]:assert q['id']not in{s['id']for s in seq};seq.append(copy.deepcopy(q))
for obj in[m,plan]:obj['limitations'].append(note)
base=e/'baseline'/rel;base.mkdir(parents=True,exist_ok=True)
for name in['model.json','model-plan.json','source-manifest.json']:(base/(name+'.gz')).write_bytes(gzip.compress((src/name).read_bytes(),mtime=0))
(dst/'geometry.bin').write_bytes(blob);(dst/'unknown-module.svg').write_bytes((src/'unknown-module.svg').read_bytes());write(dst/'model-plan.json',plan);write(dst/'source-manifest.json',sources)
for name in['geometry.bin','model-plan.json','source-manifest.json','unknown-module.svg']:m['artifacts'][name]=sha(dst/name)
write(dst/'model.json',m);walls=[transform([x,y,1.14])for x,y in[(0,1.08),(0,-1.08),(3.60,0),(-3.60,0)]];write(e/'source-registration.json',{'schemaVersion':1,'productId':pid,'sourceFootprintProperties':props(fp),'sourceFootprintLayer':'F.Cu','sourceFootprintAt':at,'sourcePads':pads,'sourceToModelMatrixRows':M.tolist(),'nominalManufacturerEnvelopeMm':[7.52,2.97,1.14],'actualFramePart':partrecords[0],'actualMetalPart':partrecords[1],'afterAnchor':anchor,'actualMouthSamplesMm':anchor['mouthViewSamplesMm'],'actualTopFrameSamplesMm':walls,'sourceSuffixMismatch':{'pcb':'LBF11-G30P-BOR','manufacturerFamily':'LBF11-G30P-BOR01','exactOrderingRevisionUnknown':True},'sourcePadPatternDifference':{'ownRowCenterAbsoluteMm':1.15,'manufacturerRecommendedRowCenterAbsoluteMm':1.35,'nominalLeadEndOverOwnPadEndMm':.01,'doNotClaimSolderFit':True},'profileEstimates':{'innerOpeningLengthMm':6.92,'floorTopMm':.30,'baseStandoffMm':.05,'endWallMm':.30,'sideWallMm':.30,'recessesMm':[1.0,.25,.12],'innerMetalThicknessMm':.10,'tailThicknessMm':.10},'existingShieldRegistrationPath':t['beforeEvidencePath']+'/source-registration.json','limits':[note]});write(e/'negative-fixture.json',{'beforeGeometryBytes':len(raw),'beforeGeometrySha256':dig(raw),'inverse':'Old geometry exactprefix; old threeJSON storedgzip with unchanged rawbyte SHA, no oldfullpayload copy.'});iface={'id':'xiao-btb-30','name':'XIAO BTB 30-pin (observation)','type':anchor['type'],'external':True,'pins':[],'sourceIds':sids,'modelAnchorId':anchor['id'],'modelAnchorType':anchor['type'],'notes':note};records={s['id']:s for s in sources};appends=[]
for sid in sids:
 s=records[sid];appends.append({'operation':'append-if-id-absent-require-existing-url-match','source':{'id':sid,'title':{'xiao-plus-native-pcb':'Seeed Plus V1.1 native KiCad','lxw-lbf-header-drawing':'LXW LBF header manufacturer drawing','plus-shield-front-photo':'Seeed XIAO ESP32S3 Plus actual front photograph'}[sid],'url':s['url'],'checkedAt':s['fetchedAt'][:10],'notes':'Actual fetched source, exact rawSHA/fetchedAt in model provenance/source manifest; this catalogentry does not contain derivedmodel hashes.'}})
write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'dependsOnRepairCommit':'97fa39d795a97302261f88fc5f1d41e40ecf54b1','beforePlanSha256':t['beforePlanSha256'],'status':'LBF11-manufacturer-family-drawing-exterior-suffix-and-profile-bounded-observation-only','files':[{'path':str(rel/name),'beforeSha256':sha(src/name),'afterSha256':sha(dst/name)}for name in['model.json','model-plan.json','source-manifest.json','geometry.bin']],'unchangedFiles':[{'path':str(rel/'unknown-module.svg'),'sha256':sha(dst/'unknown-module.svg')}],'catalogChanges':[{'operation':'add-observation-interface','productId':pid,'fields':iface}],'catalogSourceAppends':appends,'limits':[note]});print(json.dumps({'partsAdded':2,'anchor':anchor['positionMm'],'type':anchor['type'],'geometrySha256':sha(dst/'geometry.bin')}))
