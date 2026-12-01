#!/usr/bin/env python3
"""Extract fixed manufacturer AMOLED Lite STEP and audit the TP pocket repair.
Run with OCP/numpy. All transforms are rigid mm, with no scale fitting.
"""
import argparse,hashlib,importlib.util,json,math
from pathlib import Path
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut,BRepAlgoAPI_Common
from OCP.BRepOffsetAPI import BRepOffsetAPI_MakeOffsetShape
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.gp import gp_Trsf,gp_Pnt,gp_Vec
from OCP.GC import GC_MakeArcOfCircle
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge,BRepBuilderAPI_MakeWire,BRepBuilderAPI_MakeFace
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakeCylinder
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopoDS import TopoDS
from OCP.TopAbs import TopAbs_REVERSED
from OCP.BRep import BRep_Tool
from OCP.BRepTools import BRepTools
from OCP.TopLoc import TopLoc_Location

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def shapes(path):
 r=STEPControl_Reader();assert r.ReadFile(str(path)).value==1;r.TransferRoots();root=r.OneShape();out=[]
 for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
  e=TopExp_Explorer(root,kind)if avoid is None else TopExp_Explorer(root,kind,avoid)
  while e.More():out.append(e.Current());e.Next()
 return out

def volume(s):
 p=GProp_GProps();BRepGProp.VolumeProperties_s(s,p);return abs(p.Mass())
def bounds(s):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);p,q=b.CornerMin(),b.CornerMax();return np.array([[p.X(),p.Y(),p.Z()],[q.X(),q.Y(),q.Z()]])
def move(s,m):
 t=gp_Trsf();t.SetValues(*m[:3].reshape(-1).tolist());return BRepBuilderAPI_Transform(s,t,True).Shape()
def array(s,clean=False):
 if clean:BRepTools.Clean_s(s,True)
 BRepMesh_IncrementalMesh(s,.05,False,.2,False).Perform();e=TopExp_Explorer(s,TopAbs_FACE);rows=[]
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());loc=TopLoc_Location();t=BRep_Tool.Triangulation_s(f,loc)
  if t:
   for j in range(1,t.NbTriangles()+1):
    ids=list(t.Triangle(j).Get())
    if f.Orientation()==TopAbs_REVERSED:ids.reverse()
    p=np.array([[q.X(),q.Y(),q.Z()]for q in[t.Node(k).Transformed(loc.Transformation())for k in ids]]);n=np.cross(p[1]-p[0],p[2]-p[0]);n/=max(np.linalg.norm(n),1e-20);rows.extend(np.concatenate([p,np.tile(n,(3,1))],1))
  e.Next()
 return np.array(rows,dtype='<f4')
def common(a,b):
 op=BRepAlgoAPI_Common(a,b);op.Build();assert op.IsDone();return volume(op.Shape())

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--native-dir',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--extract',action='store_true');a=ap.parse_args();a.cache_dir.mkdir(parents=True,exist_ok=True);a.evidence_root.mkdir(parents=True,exist_ok=True)
 boardpath=a.native_dir/'PCB_3D.step';smallpath=a.native_dir/'t-display-amoled-lite.stp';assert sha(boardpath)=='856662804a9a6dcd3829429e7a74b08fc848f2832a14fd5afe6b951e872c5274' and sha(smallpath)=='4beafd20ef37e069bcc63191fdc9483a66ce7671be5efb081ba0e409315af990';board=shapes(boardpath);small=shapes(smallpath);assert len(board)==1237 and len(small)==4
 cylinders=[];e=TopExp_Explorer(board[0],TopAbs_FACE);index=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());surface=BRepAdaptor_Surface(f)
  if 'Cylinder'in str(surface.GetType()):
   c=surface.Cylinder();p=c.Location();n=c.Axis().Direction();cylinders.append({'face':index,'radiusMm':c.Radius(),'axisPointMm':[p.X(),p.Y(),p.Z()],'axisNormal':[n.X(),n.Y(),n.Z()],'orientationReversed':f.Orientation()==TopAbs_REVERSED})
  e.Next();index+=1
 write(a.evidence_root/'native-pcb-cylinders.json',cylinders)
 faces=[]
 for index,shape in enumerate(small):
  e=TopExp_Explorer(shape,TopAbs_FACE);faceindex=0
  while e.More():
   f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());surface=BRepAdaptor_Surface(f);row={'solid':index,'face':faceindex,'type':str(surface.GetType()),'boundsMm':bounds(f).tolist()}
   if 'Plane'in row['type']:
    n=surface.Plane().Axis().Direction();p=surface.Plane().Location();sign=-1 if f.Orientation()==TopAbs_REVERSED else 1;row.update(planePointMm=[p.X(),p.Y(),p.Z()],normal=[sign*n.X(),sign*n.Y(),sign*n.Z()])
   faces.append(row);e.Next();faceindex+=1
 write(a.evidence_root/'display-holder-source-faces.json',faces)

 if a.extract:
  for path,ss in [(boardpath,board),(smallpath,small)]:
   spec=importlib.util.spec_from_file_location('style',Path(__file__).with_name('lilygo-native-step-styles.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);styles=module.read_step_styles(path);assert len(styles)==len(ss);assert all(np.allclose(row['exactBoundsMm'],bounds(shape),atol=1e-5)for row,shape in zip(styles,ss));write(a.evidence_root/(path.name+'-styles.json'),styles);arrays=[array(s)for s in ss];np.savez_compressed(a.cache_dir/('amoled-lite-'+path.name+'.npz'),**{str(i):x for i,x in enumerate(arrays)});write(a.evidence_root/(path.name+'-parts.json'),[{'index':i,'triangles':len(x)//3,'boundsMm':bounds(s).tolist()}for i,(s,x)in enumerate(zip(ss,arrays))])
 # Native TP has square +Y corners; the fixed official photo shows four rounded corners.
 # Match the existing native -Y R3 corners at +Y, preserving envelope and thickness.
 tpbounds=bounds(small[1]);lo,hi=tpbounds;cy=(lo[1]+hi[1])/2;w=hi[0]-lo[0];h=hi[1]-lo[1];r=3.;z=lo[2];depth=hi[2]-lo[2];wire=BRepBuilderAPI_MakeWire()
 def point(x,y):return gp_Pnt(x,y+cy,z)
 for angle in [-math.pi/2,0,math.pi/2,math.pi]:
  cx=(w/2-r)if math.cos(angle+math.pi/4)>0 else-(w/2-r);yy=(h/2-r)if math.sin(angle+math.pi/4)>0 else-(h/2-r)
  p1=point(cx+r*math.cos(angle),yy+r*math.sin(angle));pm=point(cx+r*math.cos(angle+math.pi/4),yy+r*math.sin(angle+math.pi/4));p2=point(cx+r*math.cos(angle+math.pi/2),yy+r*math.sin(angle+math.pi/2));wire.Add(BRepBuilderAPI_MakeEdge(GC_MakeArcOfCircle(p1,pm,p2).Value()).Edge())
  nextangle=angle+math.pi/2;ncx=(w/2-r)if math.cos(nextangle+math.pi/4)>0 else-(w/2-r);ncy=(h/2-r)if math.sin(nextangle+math.pi/4)>0 else-(h/2-r);endp=point(ncx+r*math.cos(nextangle),ncy+r*math.sin(nextangle));wire.Add(BRepBuilderAPI_MakeEdge(p2,endp).Edge())
 glass=BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(wire.Wire()).Face(),gp_Vec(0,0,depth)).Shape();assert BRepCheck_Analyzer(glass).IsValid()
 np.save(a.cache_dir/'amoled-lite-tp-four-corners.npy',array(glass,True))
 o=BRepOffsetAPI_MakeOffsetShape();o.PerformByJoin(glass,.05,1e-6);assert o.IsDone();cut=BRepAlgoAPI_Cut(small[2],o.Shape());cut.Build();assert cut.IsDone();glassfixed=cut.Shape()
 # Source component 73 (SOD-123) intersects the source PMMA internal floor.
 # Retain all board geometry; add a local internal component relief, estimated .05mm.
 d=np.diag([-1.,-1.,1.,1.]);d[:3,3]=[12.4074995369,25.4269997627,0]
 diode=move(board[73],d);off=BRepOffsetAPI_MakeOffsetShape();off.PerformByJoin(diode,.05,1e-6);nativeDiodeOffsetSucceeded=off.IsDone()
 # Native detailed package offset fails in OCCT; retain the failure and use its
 # exact AABB expanded .05mm for the derived internal relief, explicitly estimated.
 db=bounds(diode);lo=db[0]-.05;size=db[1]-db[0]+.1;tool=BRepPrimAPI_MakeBox(gp_Pnt(*lo.tolist()),*size.tolist()).Shape();relief=BRepAlgoAPI_Cut(glassfixed,tool);relief.Build();assert relief.IsDone();fixed=relief.Shape();np.save(a.cache_dir/'amoled-lite-pmma-repaired.npy',array(fixed,True))
 repair={'nativeTpVolumeMm3':volume(small[1]),'derivedFourCornerTpVolumeMm3':volume(glass),'tpCornerRepairRadiusMm':3,'tpCornerRadiusPhotoEstimateToleranceMm':.5,'nativeDiodeOffsetSucceeded':nativeDiodeOffsetSucceeded,'nativePmmaVolumeMm3':volume(small[2]),'duplicatePmmaVolumeMm3':volume(small[3]),'duplicateIntersectionMm3':common(small[2],small[3]),'originalGlassPmmaIntersectionMm3':common(small[1],small[2]),'fourCornerGlassOriginalPmmaIntersectionMm3':common(glass,small[2]),'repair':'Photo-qualified four-corner TP offset+.05mm and source SOD-123 component73 AABB+.05mm cut from PMMA interior only; estimated clearance, not manufacturer revised CAD','repairClearanceMm':.05,'glassPocketOnlyPmmaVolumeMm3':volume(glassfixed),'diodeOriginalIntersectionMm3':common(diode,glassfixed),'diodeRepairedIntersectionMm3':common(diode,fixed),'diodeReliefRemovedMm3':volume(glassfixed)-volume(fixed),'repairedPmmaVolumeMm3':volume(fixed),'removedPmmaVolumeMm3':volume(small[2])-volume(fixed),'repairedGlassPmmaIntersectionMm3':common(glass,fixed),'originalBoundsMm':bounds(small[2]).tolist(),'repairedBoundsMm':bounds(fixed).tolist(),'estimatedNotManufacturerRevisedCAD':True};write(a.evidence_root/'pmma-pocket-repair.json',repair)
 R=np.array([[0,1,0],[-1,0,0],[0,0,1.]]);S=np.array([[0,-1,0],[1,0,0],[0,0,1.]]);centre=np.array([12.4074995369,25.4269997627,0]);bm=np.eye(4);bm[:3,:3]=R;bm[:3,3]=-R@centre;sm=np.eye(4);sm[:3,:3]=S
 targets=[('photo-qualified-TP',move(glass,sm)),('repaired-PMMA',move(fixed,sm))];targetbounds={name:bounds(s)for name,s in targets};results=[];candidates=0
 for i,s in enumerate(board):
  b=bounds(s);corners=np.array([[x,y,z]for x in b[:,0]for y in b[:,1]for z in b[:,2]]);transformed=(corners-centre)@R.T;b=np.array([transformed.min(0),transformed.max(0)])
  for name,t in targets:
   tb=targetbounds[name]
   if np.min(np.minimum(b[1],tb[1])-np.maximum(b[0],tb[0]))<=1e-7:continue
   candidates+=1;v=common(move(s,bm),t);results.append({'boardSourceComponent':i,'target':name,'intersectionMm3':v})
  if i%200==0:print('board audit',i,flush=True)
 out={'sourceFiles':{p.name:{'sha256':sha(p),'bytes':p.stat().st_size}for p in [boardpath,smallpath]},'sourceComponents':len(board),'boardNativeBrepValid':BRepCheck_Analyzer(board[0]).IsValid(),'boardToCanonical':bm.tolist(),'smallToCanonical':sm.tolist(),'candidatePairs':candidates,'nativeComponentsVsGlassAndCarrier':results,'positiveVolumePairs':[x for x in results if x['intersectionMm3']>1e-6],'nativeElectronicInternalPairsNotCertified':True,'nativePCBDisplayCarrierAlignmentSource':'Fixed native board bounds centre recenter then Z-90; small assembly Z+90. Source USB/board pockets and store photo orientation checked independently; no scale fitting.'};write(a.evidence_root/'native-assembly-intersections.json',out);write(a.evidence_root/'native-cache-files.json',{p.name:{'sha256':sha(p),'bytes':p.stat().st_size}for p in [a.cache_dir/'amoled-lite-PCB_3D.step.npz',a.cache_dir/'amoled-lite-t-display-amoled-lite.stp.npz',a.cache_dir/'amoled-lite-pmma-repaired.npy',a.cache_dir/'amoled-lite-tp-four-corners.npy']});print('done candidates',candidates,'positive',out['positiveVolumePairs'],flush=True)
if __name__=='__main__':main()
