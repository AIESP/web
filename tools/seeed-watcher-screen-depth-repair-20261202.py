#!/usr/bin/env python3
"""Bind the visible image to the native touch module's actual front, not a removed shell face."""
import argparse,copy,hashlib,json,pathlib,shutil,math
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_EDGE
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface,BRepAdaptor_Curve
from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Circle
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();e=a.evidence
read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
t=read(e/'watcher-targets.json');previous=read(e/'watcher-change-plan.json')if(e/'watcher-change-plan.json').exists()else{};approved={f['path']:f['afterSha256']for p in previous.get('products',[])for f in p['files']}
for f in t['baselineFiles']:
 p=a.source_root/f['path'];assert sha(p)in[f['sha256'],approved.get(f['path'])],'Source changed: '+f['path']
 if p.name in ['model.json','model-plan.json']:
  b=e/'baseline'/f['path'];b.parent.mkdir(parents=True,exist_ok=True)
  if not b.exists():assert sha(p)==f['sha256'];shutil.copyfile(p,b)
  assert sha(b)==f['sha256']
pid=t['products'][0];base=a.source_root/'web/platform/assets'/pid;M=np.array(read(e/'baseline/web/platform/assets'/pid/'model-plan.json')['matrixRows']);reader=STEPControl_Reader();assert reader.ReadFile(str(base/'source.stp'))==1;reader.TransferRoots();root=reader.OneShape();shapes=[]
for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 ex=TopExp_Explorer(root,kind)if avoid is None else TopExp_Explorer(root,kind,avoid)
 while ex.More():shapes.append(ex.Current());ex.Next()
def tr(p):return(M @ np.array([p.X(),p.Y(),p.Z(),1]))[:3].tolist()
faces=[];circles=[]
for idx in [21,28,29]:
 ex=TopExp_Explorer(shapes[idx],TopAbs_FACE);i=0
 while ex.More():
  f=TopoDS.Face_s(ex.Current());s=BRepAdaptor_Surface(f)
  if s.GetType()==GeomAbs_Plane:
   pl=s.Plane();loc=tr(pl.Location());n=M[:3,:3] @ np.array([pl.Axis().Direction().X(),pl.Axis().Direction().Y(),pl.Axis().Direction().Z()]);g=GProp_GProps();BRepGProp.SurfaceProperties_s(f,g)
   if abs(n[2])>.999 and loc[2]>=7.99 and g.Mass()>100:faces.append({'component':idx,'face':i,'pointMm':loc,'normal':n.tolist(),'areaMm2':g.Mass()})
  i+=1;ex.Next()
 ex=TopExp_Explorer(shapes[idx],TopAbs_EDGE);seen=set()
 while ex.More():
  c=BRepAdaptor_Curve(TopoDS.Edge_s(ex.Current()))
  if c.GetType()==GeomAbs_Circle:
   v=c.Circle();q=tuple(round(x,6)for x in[*tr(v.Location()),v.Radius()])
   if abs(q[0])<.001 and abs(q[1]+2.525)<.001 and q[2]>=8 and 18<q[3]<26:seen.add(q)
  ex.Next()
 circles.extend({'component':idx,'centerMm':list(c[:3]),'radiusMm':c[3]}for c in sorted(seen))
front=next(f for f in faces if f['component']==28 and abs(f['pointMm'][2]-9.1)<1e-6);assert abs(front['areaMm2']-math.pi*24.35**2)<.01;assert any(c['component']==28 and c['centerMm'][2]==9.1 and c['radiusMm']==24.35 for c in circles)
center=[0,-2.525,front['pointMm'][2]+t['renderOffsetMm']];products=[]
for pid in t['products']:
 b=e/'baseline/web/platform/assets'/pid;m=read(b/'model.json');pl=read(b/'model-plan.json');before=copy.deepcopy(m);screen=m['presentation']['screen'];assert screen['positionMm']==[0,-2.525,9.62] and screen['sizeMm']==[36.83,36.83]
 note='Visible framebuffer is registered to native touch-module front component28 face28 atZ9.10mm plus0.02mm render offset. FormerZ9.62 followed the removed unverified protective-film claim and floated0.52mm above the retained physical front. This is a visible optical front-surface representation; internal LCD emission plane remains nativeZ8.00mm. Diameter36.83mm remains a nominal1.45-inch estimate, not calibrated AA or optical refraction.'
 screen.update(positionMm=center,basis='native-touch-module-front-surface-CAD-registration',sourceIds=['source-stp','reference-1-jpg'],notes=note)
 for obj in[m,pl]:obj['presentation']['screen']=copy.deepcopy(screen);obj['limitations']=[v for v in obj['limitations']if not v.startswith('Visible framebuffer depth:')]+['Visible framebuffer depth: front surface registration uses native touch component28 face28; not an internal LCD layer relocation. Exact visible AA diameter and optical/refraction behavior remain uncalibrated.']
 d=e/'payload/web/platform/assets'/pid;write(d/'model-plan.json',pl);m['artifacts']['model-plan.json']=sha(d/'model-plan.json');write(d/'model.json',m)
 for k in['parts','derivedParts','connectorAnchors']:assert before[k]==m[k]
 assert before['presentation']['inspectionGroups']==m['presentation']['inspectionGroups'];assert before['artifacts']['geometry.bin']==m['artifacts']['geometry.bin']
 products.append({'productId':pid,'files':[{'path':'web/platform/assets/'+pid+'/'+f,'beforeSha256':sha(b/f),'afterSha256':sha(d/f)}for f in['model.json','model-plan.json']]})
write(e/'watcher-source-registration.json',{'schemaVersion':1,'sourceCADSha256':sha(base/'source.stp'),'matrixRows':M.tolist(),'method':'Exact native STEP topology, OCP AddOptimal-independent plane/circle/area registration. Surface front is physical touch-module exterior; live pane is its optical image representation, not exact internal emission geometry.','frontSurface':front,'allRelevantFrontPlanes':faces,'centeredNativeCircularEdges':circles,'visibleFramebufferCenterMm':center,'nominalDiameterMm':36.83,'renderOffsetMm':t['renderOffsetMm'],'beforePaneFrontGapMm':.52,'afterPaneFrontGapMm':.02,'physicalLCDFrontMm':8,'touchModuleRearMm':8,'touchModuleFrontMm':9.1,'touchModuleThicknessMm':1.1,'frontHousingSeatMm':9.108075,'frontHousingRimMm':9.6,'remaining':['Exact active-area diameter absent from sourced CAD/SCH; nominal1.45inch retained','Full material optical behavior and refraction not modeled','Shared geometry variant identity remains scoped to existing source transfer; not blanket SKU mechanical certification']})
write(e/'watcher-change-plan.json',{'schemaVersion':1,'baselineCoreCommit':'af03fec4','products':products,'unchangedFiles':[f for f in t['baselineFiles']if not f['path'].endswith(('model.json','model-plan.json'))],'catalogChanges':[],'reason':'Remove0.50mm excess framebuffer projection above native touch-module front; no entity moved/hidden and removed protective-film theory not reinstated'})
print(json.dumps({'products':len(products),'beforeZMm':9.62,'afterZMm':center[2],'physicalFrontMm':front['pointMm'][2],'geometryUnchanged':True}))
