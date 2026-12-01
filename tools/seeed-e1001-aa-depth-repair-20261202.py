#!/usr/bin/env python3
"""Register the E1001 reflective AA to its native LCD body; keep all CAD."""
import argparse,copy,hashlib,json,pathlib,shutil
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_WIRE
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root;e=a.evidence;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
t=read(e/'e1001-targets.json');pid=t['productId'];folder=root/'web/platform/assets'/pid;receipts=read(e/'e1001-source-receipts.json');prior=read(e/'e1001-change-plan.json')if(e/'e1001-change-plan.json').exists()else{};aftermap={x['path']:x['afterSha256']for x in prior.get('files',[])}
for f in t['baselineFiles']:
 assert sha(root/f['path'])in[f['sha256'],aftermap.get(f['path'])]
 if f['path'].endswith(('model.json','model-plan.json','source-manifest.json')):
  q=e/'baseline'/f['path'];q.parent.mkdir(parents=True,exist_ok=True)
  if not q.exists():assert sha(root/f['path'])==f['sha256'];shutil.copyfile(root/f['path'],q)
  assert sha(q)==f['sha256']
b=e/'baseline/web/platform/assets'/pid;m=read(b/'model.json');old=copy.deepcopy(m);pl=read(b/'model-plan.json');sources=read(b/'source-manifest.json');M=np.array(pl['matrixRows']);r=STEPControl_Reader();assert r.ReadFile(str(folder/'source.stp'))==1;r.TransferRoots();shape=r.OneShape();ss=[]
for kind,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 ex=TopExp_Explorer(shape,kind)if avoid is None else TopExp_Explorer(shape,kind,avoid)
 while ex.More():ss.append(ex.Current());ex.Next()
def bounds(s):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);q=np.array(b.Get()).reshape(2,3);v=np.array([[x,y,z,1]for x in q[:,0]for y in q[:,1]for z in q[:,2]]).dot(M.T)[:,:3];return[v.min(0).tolist(),v.max(0).tolist()]
measured={}
for name,i in t['nativeSourceComponents'].items():
 faces=[];ex=TopExp_Explorer(ss[i],TopAbs_FACE);fi=0
 while ex.More():
  f=TopoDS.Face_s(ex.Current());a1=BRepAdaptor_Surface(f)
  if a1.GetType()==GeomAbs_Plane and abs(a1.Plane().Axis().Direction().Z())>.999:
   wires=[];we=TopExp_Explorer(f,TopAbs_WIRE)
   while we.More():wires.append(bounds(we.Current()));we.Next()
   faces.append({'face':fi,'boundsMm':bounds(f),'wireBoundsMm':wires})
  fi+=1;ex.Next()
 measured[name]={'component':i,'boundsMm':bounds(ss[i]),'horizontalFaces':faces}
lcd=measured['LCD']['boundsMm'];od=np.array(lcd[1])-lcd[0];assert np.allclose(od[:2],t['manufacturerODMm'][:2]);assert abs(od[2]-t['nativeCADThicknessMm'])<1e-7;assert abs(od[2]-t['manufacturerODMm'][2])<t['manufacturerThicknessToleranceMm']
lf=max(measured['LCD']['horizontalFaces'],key=lambda f:f['boundsMm'][1][2]);va=lf['wireBoundsMm'][1];vasize=np.array(va[1])-va[0];assert np.allclose(vasize[:2],t['manufacturerVAMm'],atol=.031)
w,h=t['manufacturerAAmm'];center=[lcd[0][0]+t['manufacturerAALeftOffsetMm']+w/2,lcd[1][1]-t['manufacturerAATopOffsetMm']-h/2];z=lcd[1][2]+t['framebufferRenderOffsetMm'];after={'sizeMm':[w,h],'positionMm':center+[z],'basis':'manufacturer-panel-drawing-and-native-LCD-OD-VA-registration','sourceIds':['official-cad','e1001-panel-datasheet','e1001-official-panel-attribution'],'notes':'E1001 official panel attribution GDEY075T7 is independently constrained by native LCD OD170.2x111.2 andVA164.2x98.8 matching the manufacturer drawing170.2x111.2 and164.22x98.83. Drawingp6/p7 AA163.2x97.92, top offset3.49 and left3.50 register center[0,5.15]. Visible reflective surface uses native LCD front7.2+0.02mm render offset behind the original tapered7.5 cover. Full physical AA is allowed to remain occluded at the cover edges; no enlarged plane painted above the cover. Production lot/internal panel marking not certified.'};assert old['presentation']['screen']['sizeMm']==t['knownBefore']['sizeMm'];assert np.allclose(old['presentation']['screen']['positionMm'],t['knownBefore']['positionMm'])
for rid,sid,notes in [('gdey075t7-en','e1001-panel-datasheet','Original manufacturer PDFp6table/p7drawing; current HTML97.72mm contradicts PDF97.92 and is retained as a negative result.'),('seeed-gxepd2-readme','e1001-official-panel-attribution','Fixed official Seeed driver README attributes E1001 toGDEY075T7; identity is supported by independent native CAD OD/VA, not claimed as production-lot certification.')]:
 receipt=next(x for x in receipts if x['id']==rid);s={k:v for k,v in receipt.items()if k!='id'};s.update(id=sid,status='fetched',kind='manufacturer-display-datasheet'if rid.startswith('gdey')else'official-panel-attribution',notes=notes)
 for arr in[sources,pl['sources'],m['provenance']['sources']]:assert sid not in {x['id']for x in arr};arr.append(copy.deepcopy(s))
for obj in[m,pl]:
 obj['presentation']['screen']=copy.deepcopy(after);obj['limitations']=[x for x in obj['limitations']if '160'not in x or '96'not in x]+['This repair registers only the E1001 source-constrained AA and visible reflective plane. The original cover and all native triangles remain unchanged; real edge/oblique occlusion is preserved. Source native LCD thickness1.20mm is within manufacturer1.25+/-0.10; no hidden support, optical refraction, production lot, complete mechanical stack or firmware certification. E1002 is a different panel and not changed by this patch.']
dest=e/'payload/web/platform/assets'/pid;write(dest/'model-plan.json',pl);write(dest/'source-manifest.json',sources);m['artifacts']['model-plan.json']=sha(dest/'model-plan.json');m['artifacts']['source-manifest.json']=sha(dest/'source-manifest.json');write(dest/'model.json',m)
for k in['parts','derivedParts','connectorAnchors']:assert old[k]==m[k]
assert old['presentation']['inspectionGroups']==m['presentation']['inspectionGroups'];assert m['artifacts']['geometry.bin']==sha(folder/'geometry.bin')
edges={'left':center[0]-w/2-lcd[0][0],'right':lcd[1][0]-center[0]-w/2,'top':lcd[1][1]-center[1]-h/2,'bottom':center[1]-h/2-lcd[0][1]};cover=measured['cover'];front=max(cover['horizontalFaces'],key=lambda f:f['boundsMm'][1][2]);rear=min(cover['horizontalFaces'],key=lambda f:f['boundsMm'][0][2]);registration={'schemaVersion':1,'productId':pid,'matrixRows':M.tolist(),'measured':measured,'sourceDrawingAAmm':[w,h],'sourceDrawingAAEdgeOffsetsMm':edges,'sourceDrawingAAcenterMm':center,'sourceNativeLCDFrontMm':lcd[1][2],'sourceCoverFrontMm':front['boundsMm'][1][2],'sourceCoverFrontOpeningMm':front['wireBoundsMm'][1],'sourceCoverRearOpeningMm':rear['wireBoundsMm'][1],'sourceVADeltaCADMinusPDFMm':(vasize[:2]-t['manufacturerVAMm']).tolist(),'beforeScreen':old['presentation']['screen'],'afterScreen':after,'beforeAboveLCDFrontMm':old['presentation']['screen']['positionMm'][2]-lcd[1][2],'afterRenderOffsetMm':z-lcd[1][2],'framebufferBelowCoverFrontMm':front['boundsMm'][1][2]-z,'method':'Original CAD topology via OCP AddOptimal; original manufacturer table/drawing AA and top/left offsets register within same native LCD OD/VA; unchanged native tapered cover clips real rays. Optical refraction and hidden support not modeled.','negativeResults':[{'source':'manufacturerHTMLproduct396','AAmm':[163.2,97.72],'accepted':False,'reason':'Original both-language PDF table and drawing say97.92; square.204pitch480 also97.92.'},{'source':'old-pane','AAmm':[160,96],'frontMm':8.21,'reason':'7.3 fitted dimensions inherited by E1001 and pane put above its cover instead of native reflective layer.'}],'unchangedGeometrySha256':sha(folder/'geometry.bin')};write(e/'e1001-source-registration.json',registration)
files=[{'path':'web/platform/assets/'+pid+'/'+f,'beforeSha256':sha(b/f),'afterSha256':sha(dest/f)}for f in['model.json','model-plan.json','source-manifest.json']];write(e/'e1001-change-plan.json',{'schemaVersion':1,'baselineCoreCommit':t['baselineCoreCommit'],'baselineSeeedMaterialHead':t['baselineSeeedMaterialHead'],'productId':pid,'files':files,'unchangedFiles':[f for f in t['baselineFiles']if f['path'].endswith(('geometry.bin','source.stp'))],'catalogChanges':[],'status':'source-AA-native-depth-candidate-reviewed-with-retained-cover-occlusion','scope':'AA-and-native-reflective-front-registration-only','excluded':['E1002 thickness conflict','Any runtime or catalog change','Full assembly certification']});print(json.dumps({'AAmm':[w,h],'centerMm':center+[z],'coverRecessMm':registration['framebufferBelowCoverFrontMm'],'edgesMm':edges,'geometryUnchanged':True}))
