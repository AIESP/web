#!/usr/bin/env python3
"""Restore only the actual same-SKU RF socket solids at their original placement."""
import argparse,pathlib,json,hashlib,copy,itertools,math,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_REVERSED,TopAbs_IN,TopAbs_ON
from OCP.TopoDS import TopoDS
from OCP.BRep import BRep_Tool
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Cylinder
from OCP.BRepClass import BRepClass_FaceClassifier
from OCP.gp import gp_Pnt
from OCP.TopLoc import TopLoc_Location
p=argparse.ArgumentParser();p.add_argument('--before',type=pathlib.Path,required=True);p.add_argument('--source-assets',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--source-map',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence;E.mkdir(parents=True,exist_ok=True)
if(E/'freeze.json').exists():raise SystemExit('Frozen evidence; use an independent correction')
read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'))
def require(v,n):
 if not v:raise ValueError(n)
pid='seeed-xiao-ips-096';rel=pathlib.Path('web/platform/assets')/pid;B=a.before;D=E/'payload'/rel;D.mkdir(parents=True,exist_ok=True);old=read(B/'model.json');m=copy.deepcopy(old);plan=read(B/'model-plan.json');oldPlan=copy.deepcopy(plan);oldbin=(B/'geometry.bin').read_bytes();M=np.array(plan['matrixRows']);require(fs(B/'model.json')=='0107f0997bf7639c5f2a3191f50963e4de161f43ffa493b7580713c6314153e9','Exactd87 before');require(sha(oldbin)==old['artifacts']['geometry.bin'],'Old binary');require(fs(a.source_assets/'source.stp')==old['artifacts']['source.stp']=='63b50ed6999b1c30703467371548a2994077a7a58fecdee2cf707c8be3aaa495','Own source CAD');mapping=read(a.source_map);require(mapping['beforeModelSha256']==fs(B/'model.json'),'Source map before');wanted=[1063,1064,1065];require(all(i not in{v for p in old['parts']for v in p.get('sourceComponents',[])}for i in wanted),'Already present');leaves=[r for r in mapping['selectedNativeLeaves']if r['path'][-1]['definition'].startswith('MICRO-RFB01')];require([[q['sourceComponent']for q in r['mapped']]for r in leaves]==[[1063],[1064],[1065]],'Exact own leaf identity')
r=STEPControl_Reader();require(r.ReadFile(str(a.source_assets/'source.stp'))==1,'Read source');r.TransferRoots();shapes=[]
for kind,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 e=TopExp_Explorer(r.OneShape(),kind)if avoid is None else TopExp_Explorer(r.OneShape(),kind,avoid)
 while e.More():shapes.append(e.Current());e.Next()
vs=[];faceRows=[];componentRows=[];mouth=None;ringFace=None
for idx in wanted:
 shape=shapes[idx];BRepMesh_IncrementalMesh(shape,.01,False,.24,True).Perform();e=TopExp_Explorer(shape,TopAbs_FACE);faceIndex=0;start=len(vs)
 while e.More():
  f=TopoDS.Face_s(e.Current());ad=BRepAdaptor_Surface(f);row={'sourceComponent':idx,'face':faceIndex,'surfaceType':str(ad.GetType())}
  if ad.GetType()==GeomAbs_Cylinder:
   c=ad.Cylinder();q=c.Location();d=c.Axis().Direction();row.update(radiusMm=c.Radius(),axisLocationMm=(M @ np.array([q.X(),q.Y(),q.Z(),1]))[:3].tolist(),axisDirection=(M[:3,:3] @ np.array([d.X(),d.Y(),d.Z()])).tolist())
  if idx==1063 and faceIndex==17:
   require(ad.GetType()==GeomAbs_Plane,'Actual annular mouth face17');q=ad.Plane().Location();mouth=(M @ np.array([q.X(),q.Y(),q.Z(),1]))[:3].tolist();ringFace=f
  loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(f,loc);first=len(vs)
  if tri:
   for ti in range(1,tri.NbTriangles()+1):
    ids=list(tri.Triangle(ti).Get())
    if f.Orientation()==TopAbs_REVERSED:ids[1],ids[2]=ids[2],ids[1]
    pts=[]
    for ni in ids:
     q=tri.Node(ni).Transformed(loc.Transformation());pts.append((M @ np.array([q.X(),q.Y(),q.Z(),1]))[:3])
    pts=np.array(pts);n=np.cross(pts[1]-pts[0],pts[2]-pts[0]);ln=np.linalg.norm(n)
    if ln>1e-12:
     for pt in pts:vs.append([*pt,*(n/ln)])
  row.update(vertexOffset=first,vertexCount=len(vs)-first);faceRows.append(row);faceIndex+=1;e.Next()
 componentRows.append({'sourceComponent':idx,'sourceLeafDefinition':leaves[wanted.index(idx)]['path'][-1]['definition'],'sourceAssemblyPath':leaves[wanted.index(idx)]['path'],'sourceFaceCount':faceIndex,'newVertexOffset':start,'newVertexCount':len(vs)-start,'originalBoundsMm':leaves[wanted.index(idx)]['boundsMm']})
require([r['sourceFaceCount']for r in componentRows]==[62,69,18],'Actual original face counts');require(mouth is not None,'Mouth');samples=[];sampleRows=[];inv=np.linalg.inv(M)
for i in range(8):
 ang=2*math.pi*(i+.5)/8;pt=np.array(mouth)+np.array([.925*math.cos(ang),.925*math.sin(ang),0]);q=inv @ np.r_[pt,1];classifier=BRepClass_FaceClassifier(ringFace,gp_Pnt(*q[:3]),1e-7);require(classifier.State()in[TopAbs_IN,TopAbs_ON],'Actual sample not in source annular mouth face');samples.append(pt.tolist());sampleRows.append({'angleDegrees':math.degrees(ang),'positionMm':pt.tolist(),'radiusMm':.925,'sourceComponent':1063,'sourceFace':17,'actualFaceClassifier':str(classifier.State())})
verts=np.array(vs,dtype='<f4');require(np.isfinite(verts).all(),'Finite source vertices');sids=['official-cad','reference-2-png'];note='OwnSKU manufacturer STEP original placed MICRO-RFB01-S00-02/H00-02/T00-03 three solids62/69/18faces retained; no EE or otherproduct U.FL reference geometry. Ownoverviewphoto shows a populated unplugged circular RFsocket leftofBTB below the module shield; photo cannot prove everyshipment exactMICRO-RFB01 MPN/revision. Original source placement/matrix andall3solids preserved; silvergray uniform material is a visualestimate, not measuredmetal/insulator optics. Actual outer shell face17 defines mouthplane, radius.925mm eight sourceface-classified annular samples; normal-Z. No cable, antenna, optional batteryplug, SDcard or duplicate socket is added. Observation-only/no pins/connections/RFperformance/firmware or wholeassembly certification. Own096 sourcePCBversion, existing AA10.8x21.7 and unresolved2mm rear layer/support depth retained. Original mouth [4.78,1.70895,-2.240212775233] is independently read from this096 face17; no147 pose transfer.'
part={'name':'xiao-rf-native','role':'component','color':'#bdb9ad','basis':'ownSKU-native-original-placed-CAD-and-ownPhoto-populated-unplugged-socket','sourceIds':sids,'sourceComponents':wanted,'notes':note,'byteOffset':len(oldbin),'vertexCount':len(verts),'boundsMm':[verts[:,:3].min(0).tolist(),verts[:,:3].max(0).tolist()]};m['parts'].append(part);newplan={k:copy.deepcopy(v)for k,v in part.items()if k not in['byteOffset','vertexCount','boundsMm']};newplan.update(file='source.stp',components=wanted,geometry={'shape':'exact-native-source-topology','matrixRows':M.tolist(),'linearDeflectionMm':.01,'angularDeflectionRadians':.24});plan['parts'].append(newplan);anchor={'id':'rf-antenna','type':'RF-Coax','parentPart':part['name'],'positionMm':mouth,'normal':[0,0,-1],'tangent':[1,0,0],'mouthViewSamplesMm':samples,'sourceIds':sids,'allowConnections':False,'basis':part['basis'],'notes':note};m['connectorAnchors'].append(anchor);removed=[]
for label,obj in [('model',m),('model-plan',plan)]:
 for rowIndex,row in enumerate(obj['omittedComponents']):
  removals=[{'index':i,'sourceComponent':v}for i,v in enumerate(row['components'])if v in wanted]
  if removals:removed.append({'document':label,'omittedRowIndex':rowIndex,'removed':removals});row['components']=[v for v in row['components']if v not in wanted]
for obj in[m,plan]:obj['limitations'].append(note)
(D/'geometry.bin').write_bytes(oldbin+verts.tobytes());write(D/'model-plan.json',plan);m['artifacts']['geometry.bin']=fs(D/'geometry.bin');m['artifacts']['model-plan.json']=fs(D/'model-plan.json');write(D/'model.json',m)
(E/'baseline'/rel).mkdir(parents=True,exist_ok=True)
for n in['model.json','model-plan.json']:(E/'baseline'/rel/n).write_bytes((B/n).read_bytes())
registration={'schemaVersion':1,'productId':pid,'sourceCADsha256':old['artifacts']['source.stp'],'beforeModelSha256':fs(B/'model.json'),'beforePlanSha256':fs(B/'model-plan.json'),'sourceMatrixRows':M.tolist(),'sourceMapCanonicalSha256':sha(json.dumps(mapping,sort_keys=True,separators=(',',':')).encode()),'sourceComponents':componentRows,'sourceFaces':faceRows,'mouthSourceComponent':1063,'mouthSourceFace':17,'mouthCenterMm':mouth,'mouthNormal':[0,0,-1],'sourceSampleClassification':sampleRows,'afterPart':part,'afterAnchor':anchor,'originalBinaryPrefixBytes':len(oldbin),'originalBinaryPrefixSha256':sha(oldbin),'appendedGeometryBytes':len(verts.tobytes()),'removedOmissionEntries':removed,'allOriginalPartsAnchorsAAPresentationInputExact':True,'sameSKUPhotoAssemblyMode':'Populated unplugged RFsocket on module rear; no cable/plug/card installed by this repair. Exact shipment manufacturer/revision unknown.','existingFourAnchorIDs':[a['id']for a in old['connectorAnchors']],'limits':[note]};write(E/'source-registration.json',registration);write(E/'negative-fixture.json',{'beforeGeometryBytes':len(oldbin),'beforeGeometrySha256':sha(oldbin),'beforePartCount':len(old['parts']),'beforeAnchorCount':len(old['connectorAnchors']),'beforeModelSha256':fs(B/'model.json'),'beforePlanSha256':fs(B/'model-plan.json'),'inverse':'Strip one appended part and anchor, restore recorded omission indices and original limitations; binary prefix exact. Full original model/plan baseline is private only.'});iface={'id':'rf-antenna','name':'Native RF antenna socket (readonly observation)','type':'RF-Coax','external':True,'pins':[],'sourceIds':sids,'modelAnchorId':'rf-antenna','modelAnchorType':'RF-Coax','notes':note};write(E/'change-plan.json',{'schemaVersion':1,'productId':pid,'beforeCommit':'d87ea6b53d5bc91ec320fba8e82901bc914b084a','beforePlanPath':'docs/platform/evidence/seeed-ips096-native-contact-pads-20261202/change-plan.json','beforePlanSha256':'db9dd671557218548ea0362f6536577b3442caa1df8b3ee4b0e62a2212f24258','files':[{'path':str(rel/n),'beforeSha256':fs(B/n),'afterSha256':fs(D/n)}for n in['model.json','model-plan.json','geometry.bin']],'unchangedFiles':[{'path':str(rel/n),'sha256':h}for n,h in old['artifacts'].items()if n not in['geometry.bin','model-plan.json']],'catalogChanges':[{'operation':'add-observation-interface','productId':pid,'fields':iface}],'catalogSourceAppends':[{'operation':'require-existing-id-exact-url','id':sid,'url':next(s for s in old['provenance']['sources']if s['id']==sid)['url']}for sid in sids],'logicalCrosswalk':[{'portId':'rf-antenna','anchorId':'rf-antenna','sourceIds':sids,'notes':note}],'limits':[note]});print(json.dumps({'sourceComponents':wanted,'sourceFaces':sum(r['sourceFaceCount']for r in componentRows),'vertices':len(verts),'mouth':mouth,'actualSourceFaceSamples':len(samples),'appendedGeometryBytes':len(verts.tobytes()),'afterModelSha256':fs(D/'model.json')}))
