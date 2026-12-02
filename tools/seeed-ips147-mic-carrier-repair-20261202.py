#!/usr/bin/env python3
"""Separate the existing native microphone triangles and restore its eight real pad solids."""
import argparse,pathlib,json,hashlib,copy,itertools,math,importlib.util,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_EDGE,TopAbs_REVERSED,TopAbs_IN,TopAbs_OUT,TopAbs_ON
from OCP.TopoDS import TopoDS,TopoDS_Compound
from OCP.BRep import BRep_Tool,BRep_Builder
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Cylinder
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeVertex
from OCP.BRepClass import BRepClass_FaceClassifier
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.gp import gp_Pnt
from OCP.TopLoc import TopLoc_Location
p=argparse.ArgumentParser();p.add_argument('--before',type=pathlib.Path,required=True);p.add_argument('--source-assets',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--strict-face-only',action='store_true');a=p.parse_args();W=pathlib.Path(__file__).resolve().parents[1];E=a.evidence;E.mkdir(parents=True,exist_ok=True);read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'))
def require(v,s):
 if not v:raise ValueError(s)
pid='seeed-xiao-ips-147';rel=pathlib.Path('web/platform/assets')/pid;B=a.before;D=E/'payload'/rel;D.mkdir(parents=True,exist_ok=True);require(fs(B/'model.json')=='deebd6c7dc112fc94c0062f892a74f77e746061a6a8ddd81d519870c34589107','Exact SKTA model before');old=read(B/'model.json');m=copy.deepcopy(old);plan=read(B/'model-plan.json');blob=(B/'geometry.bin').read_bytes();require(sha(blob)==old['artifacts']['geometry.bin']=='97457af53ce0d880345ba843018a2d357fb62df248ac8115f69d882175c79f02','Exact old geometry');require(fs(a.source_assets/'source.stp')==old['artifacts']['source.stp']=='24d83bb6b1d8a7e449c779fbd9a6efe8c20009994e941b2efd18276b7dca2a56','Exact own source CAD');require(fs(a.source_assets/'source-v1.kicad_pcb')=='d53062413cd1f87a27623f40240ba987d27d02a2744dfe61b05cdcc53825d95f','Own host PCB');M=np.array(plan['matrixRows']);inv=np.linalg.inv(M);reader=STEPControl_Reader();require(reader.ReadFile(str(a.source_assets/'source.stp'))==1,'Read source');reader.TransferRoots();shapes=[]
for kind,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 ex=TopExp_Explorer(reader.OneShape(),kind)if avoid is None else TopExp_Explorer(reader.OneShape(),kind,avoid)
 while ex.More():shapes.append(ex.Current());ex.Next()
def bounds(shape):
 box=Bnd_Box();BRepBndLib.AddOptimal_s(shape,box,False,False);v=box.Get();p=np.array([[x,y,z,1]for x,y,z in itertools.product([v[0],v[3]],[v[1],v[4]],[v[2],v[5]])]) @ M.T;return np.array([p[:,:3].min(0),p[:,:3].max(0)])
oldPart=next(p for p in old['parts']if p['name']=='components-848b87');require(oldPart['sourceComponents']==[3,4,1093,1094,1185,1186,1195],'Exact existing source batch');packed=np.frombuffer(blob,dtype='<f4',offset=oldPart['byteOffset'],count=oldPart['vertexCount']*6).reshape(-1,6);b0,b1=bounds(shapes[1185]),bounds(shapes[1186]);cb=np.array([np.minimum(b0[0],b1[0]),np.maximum(b0[1],b1[1])]);inside=((packed[:,:3]>=cb[0]-2e-6)&(packed[:,:3]<=cb[1]+2e-6)).all(1);mask=inside.reshape(-1,3);require(np.all(mask.all(1)|~mask.any(1)),'No triangle split by body attribution');mic=packed[inside].copy();remaining=packed[~inside].copy();require(len(mic)>0 and len(mic)+len(remaining)==oldPart['vertexCount'],'Complete batch partition');others=[]
for idx in oldPart['sourceComponents']:
 if idx in[1185,1186]:continue
 box=bounds(shapes[idx]);overlap=np.minimum(box[1],cb[1])-np.maximum(box[0],cb[0]);require(not np.all(overlap>0),'Other source bounds overlap microphone attribution box');others.append({'sourceComponent':idx,'boundsMm':box.tolist(),'positiveAABBOverlap':False})
faces=TopoDS_Compound();builder=BRep_Builder();builder.MakeCompound(faces)
for idx in[1185,1186]:
 ex=TopExp_Explorer(shapes[idx],TopAbs_FACE)
 while ex.More():builder.Add(faces,ex.Current());ex.Next()
unique=np.unique(mic[:,:3],axis=0);distances=[]
for pt in unique:
 q=inv @ np.r_[pt,1];op=BRepExtrema_DistShapeShape(BRepBuilderAPI_MakeVertex(gp_Pnt(*q[:3])).Vertex(),faces);op.Perform();require(op.IsDone(),'Actual source-face distance');distances.append(op.Value())
write(E/'initial-original-face-distance-audit.json',{'uniqueExistingBodyVertices':len(unique),'maximumDistanceMm':max(distances),'originalStrictCriterionMm':2e-6,'strictCriterionPassed':max(distances)<2e-6,'largestResiduals':[{'positionMm':unique[i].tolist(),'distanceMm':distances[i]}for i in np.argsort(distances)[-15:]],'noPayloadAssetWritesYet':True});
if a.strict_face_only:require(max(distances)<2e-6,'Original strict face-only negative retained')
boundaryRows=[]
for vi,distance in enumerate(distances):
 if distance<=2e-6:continue
 pt=unique[vi];nativePoint=inv @ np.r_[pt,1];point=gp_Pnt(*nativePoint[:3]);qualified=[]
 for component in[1185,1186]:
  state=BRepClass3d_SolidClassifier(shapes[component],point,1e-7).State()
  if state!=TopAbs_ON:continue
  edges=[];ex=TopExp_Explorer(shapes[component],TopAbs_EDGE);ei=0
  while ex.More():
   edge=TopoDS.Edge_s(ex.Current());op=BRepExtrema_DistShapeShape(BRepBuilderAPI_MakeVertex(point).Vertex(),edge);op.Perform();require(op.IsDone(),'Actual native edge distance');edges.append({'sourceEdgeOccurrence':ei,'distanceMm':op.Value(),'storedOriginalToleranceMm':BRep_Tool.Tolerance_s(edge)});ei+=1;ex.Next()
  nearest=min(edges,key=lambda r:r['distanceMm'])
  if nearest['distanceMm']<=nearest['storedOriginalToleranceMm']and abs(nearest['distanceMm']-distance)<2e-6:qualified.append({'sourceComponent':component,'fixedSolidClassifierInputToleranceMm':1e-7,'actualNativeSolidClassifier':str(state),'nearestOriginalEdge':nearest})
 require(len(qualified)==1,'Old point must be unambiguously ON own native tolerance-stitched boundary, not accepted by enlarged face threshold');boundaryRows.append({'oldUniqueVertexIndex':vi,'positionMm':pt.tolist(),'strictFaceDistanceMm':distance,'nativeBoundary':qualified[0]})
require(len(unique)==774 and len(boundaryRows)==1,'Exact historical mic mesh boundary footprint');boundaryProof={'schemaVersion':1,'totalOldUniqueVertices':len(unique),'originalStrictFaceCriterionMm':2e-6,'strictFaceOnlyCriterionPassed':False,'strictFacePoints':len(unique)-len(boundaryRows),'nativeBoundaryPoints':boundaryRows,'otherFiveBodiesDisjoint':True,'allOldBodyTrianglesRetainedByteForByte':True,'nativeTolerancesAndInputClassifierToleranceUnchanged':True,'noSharedRayEpsilonChange':True};write(E/'native-boundary-qualification.json',boundaryProof)
# OwnPCB semantic identity and physical top-port observation, no pin mapping or transport behavior.
spec=importlib.util.spec_from_file_location('pcb',W/'tools/derive-seeed-pcb-plans.py');pcb=importlib.util.module_from_spec(spec);spec.loader.exec_module(pcb);tree=pcb.parse((a.source_assets/'source-v1.kicad_pcb').read_text());props=lambda fp:{q[1]:q[2]for q in pcb.elems(fp,'property')};foot=next(fp for fp in pcb.elems(tree,'footprint')if props(fp).get('Reference')=='MIC1');require(props(foot)['Value']=='ZTS6131'and'Top Port'in props(foot)['Description'],'Actual own mic part/port direction');capFaces=[];ex=TopExp_Explorer(shapes[1186],TopAbs_FACE)
while ex.More():capFaces.append(TopoDS.Face_s(ex.Current()));ex.Next()
port=BRepAdaptor_Surface(capFaces[0]);top=BRepAdaptor_Surface(capFaces[32]);require(port.GetType()==GeomAbs_Cylinder and abs(port.Cylinder().Radius()-.325)<1e-12 and top.GetType()==GeomAbs_Plane,'Original actual acoustic aperture cylinder0/top32');q=port.Cylinder().Location();center=(M @ np.array([q.X(),q.Y(),q.Z(),1]))[:3];require(np.max(np.abs(center-np.array([0,-20.58,2.98])))<1e-10,'Actual aperture center, not body center');n=top.Plane().Axis().Direction();normal=M[:3,:3] @ np.array([n.X(),n.Y(),n.Z()]);require(np.max(np.abs(normal-np.array([0,0,1])))<1e-10,'Actual outward top plane');q=inv @ np.r_[center,1];require(BRepClass_FaceClassifier(capFaces[32],gp_Pnt(*q[:3]),1e-7).State()==TopAbs_OUT,'Topface hole center is void');samples=[];sampleProof=[]
for i in range(8):
 angle=2*math.pi*(i+.5)/8;pt=center+np.array([.4*math.cos(angle),.4*math.sin(angle),0]);q=inv @ np.r_[pt,1];state=BRepClass_FaceClassifier(capFaces[32],gp_Pnt(*q[:3]),1e-7).State();require(state in[TopAbs_IN,TopAbs_ON],'Actual annular cap-face sample');samples.append(pt.tolist());sampleProof.append({'positionMm':pt.tolist(),'radiusMm':.4,'actualSourceComponent':1186,'sourceFace':32,'faceClassifier':str(state)})
# Eight genuine pads fit into source-base cavities; retain actual Boolean negative against a bbox-only misclassification.
newPadVertices=[];padRows=[];contactRows=[]
for idx in range(1187,1195):
 common=BRepAlgoAPI_Common(shapes[1185],shapes[idx]);common.Build();require(common.IsDone(),'Actual native pad/base Common');g=GProp_GProps();BRepGProp.VolumeProperties_s(common.Shape(),g);require(abs(g.Mass())<1e-9,'Source pad/base actual intersection');contactRows.append({'sourcePair':[1185,idx],'actualCommonVolumeMm3':g.Mass()});shape=shapes[idx];BRepMesh_IncrementalMesh(shape,.01,False,.24,True).Perform();ex=TopExp_Explorer(shape,TopAbs_FACE);fi=0;start=len(newPadVertices)
 while ex.More():
  f=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(f,loc)
  if tri:
   for ti in range(1,tri.NbTriangles()+1):
    ids=list(tri.Triangle(ti).Get())
    if f.Orientation()==TopAbs_REVERSED:ids[1],ids[2]=ids[2],ids[1]
    pts=[]
    for ni in ids:q=tri.Node(ni).Transformed(loc.Transformation());pts.append((M @ np.array([q.X(),q.Y(),q.Z(),1]))[:3])
    pts=np.array(pts);nn=np.cross(pts[1]-pts[0],pts[2]-pts[0]);length=np.linalg.norm(nn)
    if length>1e-12:
     for pt in pts:newPadVertices.append([*pt,*(nn/length)])
  fi+=1;ex.Next()
 require(fi==6,'Own actual sixface pad');padRows.append({'sourceComponent':idx,'sourceFaces':fi,'boundsMm':bounds(shape).tolist(),'newPadVertexOffset':start,'newPadVertexCount':len(newPadVertices)-start})
pads=np.array(newPadVertices,dtype='<f4');micVerts=np.concatenate([mic,pads]);newbin=bytearray(blob);newPart=next(p for p in m['parts']if p['name']==oldPart['name']);newPart.update(byteOffset=len(newbin),vertexCount=len(remaining),sourceComponents=[i for i in oldPart['sourceComponents']if i not in[1185,1186]],boundsMm=[remaining[:,:3].min(0).tolist(),remaining[:,:3].max(0).tolist()]);newbin.extend(remaining.tobytes());sids=['official-cad','reference-2-png','ips147-kicad-tht-layout'];note='OwnSKU MIC1=ZTS6131 andTopPort on actualhostPCB; ownphoto shows thisfrontmic. Native cap1186 cylinderface0 aperturediameter.65 at[0,-20.58,2.98], normal+Z fromtopface32, not geometricbodycenterY-20. Eight actualannularface samples radius.4; centerclassifiedvoid. Originalface-only2e-6mm check remainsnegative for1/774olduniquevertex (.0008381973mm), but nativeSolidClassifier fixed1e-7 saysON and sourceedge storedtol.0028748603mm bounds thisstitchedboundary; no tolerance/coordinate change or currentimporter byte-reproduction claim. Separate original1185/1186 triangles byte-for-byte from oldcolorbatch, retainotherbatchvertices andfulloldbinprefix, no secondmic or movedgeometry. Restore exact8sourcepad solids1187-1194 atoriginalmatrix: actual8Common(base,pad) all0 despitebboxcontainment; original bbox-only overlapguess withdrawn. Base/cap andall8pads one rigidcarrier. Uniformgray visualestimate preserved; sourcephoto not exactshipmentMPN/opticalmetrology. Observationonly/acousticopening, no pins/connections/audio/firmware capability added. UnchangedoriginalFPC1195 almostfully intersectsLCM1207(13.8607625449mm3) andits8omittedcontacts insideLCM, fullscreenstack/realpixeldepth remainHOLD; do notmoveLCD to fitnominaloverall12.6. Original PCBbody1.11vsdesign1.6 andRF/BTBindependentseats remainunknown.';micPart={'name':'mic1-native','role':'component','color':oldPart['color'],'sourceFile':'source.stp','sourceComponents':list(range(1185,1195)),'sourceIds':sids,'basis':'ownSKU-native-source-exact-triangle-reassignment-and-native-pad-restoration','notes':note,'byteOffset':len(newbin),'vertexCount':len(micVerts),'boundsMm':[micVerts[:,:3].min(0).tolist(),micVerts[:,:3].max(0).tolist()]};m['parts'].append(micPart);newbin.extend(micVerts.tobytes());pgray=next(p for p in plan['parts']if p['name']==oldPart['name']);pgray['components']=newPart['sourceComponents'];pnew={k:v for k,v in micPart.items()if k not in['byteOffset','vertexCount','boundsMm']};pnew.update(file='source.stp',components=micPart['sourceComponents'],geometry={'mode':'retain-source-body-exact-triangles-and-restore-native-pad-solids','matrixRows':M.tolist(),'linearDeflectionMm':.01,'angularDeflectionRadians':.24});plan['parts'].append(pnew);anchor={'id':'mic-acoustic','type':'Acoustic-port','parentPart':'mic1-native','positionMm':center.tolist(),'normal':[0,0,1],'tangent':[1,0,0],'mouthViewSamplesMm':samples,'sourceIds':sids,'allowConnections':False,'basis':micPart['basis'],'notes':note};m['connectorAnchors'].append(anchor);removed=[]
for label,obj in[('model',m),('model-plan',plan)]:
 for ri,row in enumerate(obj['omittedComponents']):
  oldrow=row['components'];gone=[{'index':i,'sourceComponent':v}for i,v in enumerate(oldrow)if 1187<=v<=1194]
  if gone:removed.append({'document':label,'omittedRowIndex':ri,'removed':gone});row['components']=[i for i in oldrow if not 1187<=i<=1194]
for obj in[m,plan]:obj['limitations'].append(note)
(D/'geometry.bin').write_bytes(newbin);write(D/'model-plan.json',plan);m['artifacts']['geometry.bin']=fs(D/'geometry.bin');m['artifacts']['model-plan.json']=fs(D/'model-plan.json');write(D/'model.json',m);(E/'baseline'/rel).mkdir(parents=True,exist_ok=True)
for n in['model.json','model-plan.json']:(E/'baseline'/rel/n).write_bytes((B/n).read_bytes())
registration={'schemaVersion':1,'productId':pid,'sourceCADsha256':fs(a.source_assets/'source.stp'),'beforeModelSha256':fs(B/'model.json'),'beforeGeometrySha256':sha(blob),'beforeGeometryBytes':len(blob),'sourceMatrixRows':M.tolist(),'oldPackedPart':oldPart,'newPackedPart':newPart,'micPart':micPart,'afterAnchor':anchor,'existingMicBodyVertexCount':len(mic),'restoredNativePadVertices':len(pads),'remainingOtherPackedVertexCount':len(remaining),'oldMicBodyBytesSha256':sha(mic.tobytes()),'remainingOtherPackedBytesSha256':sha(remaining.tobytes()),'uniqueExistingBodyVertices':len(unique),'actualMaximumOriginalFaceDistanceMm':max(distances),'strictFaceOnlyCriterionPassed':False,'nativeBoundaryQualification':boundaryProof,'otherFiveSourceBodiesDisjointAABB':others,'actualMicNativePadRows':padRows,'actualBasePadCommonOperations':8,'actualBasePadCommonRows':contactRows,'actualApertureSourceFace':0,'actualApertureDiameterMm':.65,'actualTopSourceFace':32,'holeCenterClassifier':'TopAbs_OUT','actualAnnularSampleProof':sampleProof,'ownPCBFootprint':{'id':foot[1],'properties':props(foot),'at':pcb.one(foot,'at'),'padCount':len(list(pcb.elems(foot,'pad')))},'removedOmissionEntries':removed,'allOtherPartsAnchorsAAPresentationInputExact':True,'limits':[note]};write(E/'source-registration.json',registration);write(E/'negative-fixture.json',{'beforeModelSha256':fs(B/'model.json'),'beforeGeometrySha256':sha(blob),'beforeGeometryBytes':len(blob),'beforeAnchorCount':len(old['connectorAnchors']),'beforePartCount':len(old['parts']),'wrongBodyCenterYMinus20IsNotApertureCenter':True});iface={'id':'mic-acoustic','name':'麦克风声学开口（仅观察）','type':'Acoustic-port','external':True,'pins':[],'sourceIds':sids,'modelAnchorId':'mic-acoustic','modelAnchorType':'Acoustic-port','notes':note};write(E/'change-plan.json',{'schemaVersion':1,'productId':pid,'beforeCommit':'ce76c2497fa8ed8d0cb8a4774f1c44dd2bddcc41','beforePlanPath':'docs/platform/evidence/seeed-ips147-skta-keys-20261202/change-plan.json','beforePlanSha256':'85a1cfa367e9de7815711cb4514b744f8b58e30c9a50fd8e71a82ccaf559c361','files':[{'path':str(rel/n),'beforeSha256':fs(B/n),'afterSha256':fs(D/n)}for n in['model.json','model-plan.json','geometry.bin']],'unchangedFiles':[{'path':str(rel/n),'sha256':h}for n,h in old['artifacts'].items()if n not in['geometry.bin','model-plan.json']],'catalogChanges':[{'operation':'add-observation-interface','productId':pid,'fields':iface}],'catalogSourceAppends':[{'operation':'require-existing-id-exact-url','id':sid,'url':next(q for q in m['provenance']['sources']if q['id']==sid)['url']}for sid in sids],'logicalCrosswalk':[{'portId':'mic-acoustic','anchorId':'mic-acoustic','sourceIds':sids,'notes':note}],'limits':[note]});print(json.dumps({'afterModelSha256':fs(D/'model.json'),'existingMicBodyVertices':len(mic),'remainingOtherPackedVertices':len(remaining),'newPadVertices':len(pads),'newReadonlyAnchors':1,'newRuntimeInputs':0,'maximumOriginalFaceDistanceMm':max(distances),'actualPadBaseCommonVolumes':[r['actualCommonVolumeMm3']for r in contactRows],'appendedGeometryBytes':len(newbin)-len(blob)}))
