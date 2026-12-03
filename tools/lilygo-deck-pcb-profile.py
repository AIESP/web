#!/usr/bin/env python3
"""Derive original T-Deck PCB midsection only, excluding unqualified fused component envelopes."""
import argparse,hashlib,importlib.util,io,json
from pathlib import Path
import numpy as np
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy,BRepBuilderAPI_Transform
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakePrism
from OCP.collections import List_TopoDS_Shape as TopTools_ListOfShape
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED,TopAbs_WIRE
from OCP.BRepAdaptor import BRepAdaptor_Surface,BRepAdaptor_Curve
from OCP.BRepTools import BRepTools,BRepTools_WireExplorer
from OCP.TopoDS import TopoDS
from OCP.gp import gp_Pnt,gp_Vec,gp_Trsf
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;a.cache_dir.mkdir(parents=True,exist_ok=True);spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);ss=cad.shapes(r/'sources/T-Deck-PCB-3D.stp');assert len(ss)==8;original=ss[7]
def digest(s):
 stream=io.BytesIO();BRepTools.Write_s(s,stream);return hashlib.sha256(stream.getvalue()).hexdigest()
before=digest(original);arg=TopTools_ListOfShape();arg.Append(BRepBuilderAPI_Copy(original,True,False).Shape());tools=TopTools_ListOfShape();tools.Append(BRepPrimAPI_MakeBox(gp_Pnt(float(cad.bounds(original)[0,0]-1),float(cad.bounds(original)[0,1]-1),.4),float(cad.bounds(original)[1,0]-cad.bounds(original)[0,0]+2),float(cad.bounds(original)[1,1]-cad.bounds(original)[0,1]+2),.1).Shape());op=BRepAlgoAPI_Common();op.SetNonDestructive(True);op.SetArguments(arg);op.SetTools(tools);op.Build();assert op.IsDone();inter=op.Shape();e=TopExp_Explorer(inter,TopAbs_FACE);faces=[];index=0
while e.More():
 f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());s=BRepAdaptor_Surface(f);b=cad.bounds(f)
 if'Plane'in str(s.GetType())and abs(b[0,2]-.5)<1e-6 and abs(b[1,2]-.5)<1e-6:
  gp=GProp_GProps();BRepGProp.SurfaceProperties_s(f,gp);faces.append((gp.Mass(),f,index))
 index+=1;e.Next()
assert len(faces)==1,[(q[0],q[2])for q in faces];area,face,fi=faces[0];loops=[];e=TopExp_Explorer(face,TopAbs_WIRE)
while e.More():
 wire=(getattr(TopoDS,'Wire_s',None)or TopoDS.Wire)(e.Current());ex=BRepTools_WireExplorer(wire);points=[]
 while ex.More():
  edge=ex.Current();c=BRepAdaptor_Curve(edge);lo,hi=c.FirstParameter(),c.LastParameter();n=2 if'Line'in str(c.GetType())else max(24,int(abs(hi-lo)/.012)+1);vals=np.linspace(lo,hi,n)
  if edge.Orientation()==TopAbs_REVERSED:vals=vals[::-1]
  points.extend([[c.Value(t).X(),c.Value(t).Y()]for t in vals][:-1]);ex.Next()
 assert len(points)>=3;loops.append(points);e.Next()
tri=cad.array(face);T=np.array([-137.324,-116.30755,-.5]);shift=gp_Trsf();shift.SetTranslation(gp_Vec(0,0,-.5));lower=BRepBuilderAPI_Transform(face,shift,True).Shape();pcb=BRepPrimAPI_MakePrism(lower,gp_Vec(0,0,1.2)).Shape();mesh=cad.array(pcb);mesh[:,:3]+=T.astype('<f4');cache=a.cache_dir/'original-deck-pcb-profile.npz';np.savez_compressed(cache,pcb=mesh);after=digest(original);assert before==after;record={'sourceProduct':'T-Deck original PCB_16_13 mechanical envelope','sourceMainBody':7,'sourceMainVolumeIncludesUnqualifiedFusedComponentAndClosedPortEnvelopes':True,'nativeOriginalBrepSha256Before':before,'nativeOriginalBrepSha256After':after,'independentDeepCopyAndNonDestructiveBeforeFirstBuild':True,'sourcePcbFrontBackPlanesMm':[.7,-.5],'actualMidPlaneZMm':0,'sectionAreaMm2':area,'closedLoops':len(loops),'loopPointXYRawMm':loops,'localToCanonicalMatrixRows':[[1,0,0,-137.324],[0,1,0,-116.30755],[0,0,1,-.5],[0,0,0,1]],'derivedCrossSectionExtrusionThicknessMm':1.2,'cacheFile':cache.name,'cacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest(),'derivedTriangles':len(mesh)//3,'actualPcbBoundsCanonicalMm':[mesh[:,:3].min(0).tolist(),mesh[:,:3].max(0).tolist()],'notYetPhotoQualifiedForActualOriginalDeck':True,'fullSourceFusedSolidOrUnqualifiedPortEnvelopesNotAdopted':True,'wholeSourceMechanicalCadNotCurrentBomCertification':True};(r/'original-native-pcb-profile.json').write_text(json.dumps(record,indent=2)+'\n');print('OriginalDeck PCB source cross-section',len(loops),'loops area',area,'triangles',len(mesh)//3,'sourceBrepUnchanged; independent OriginalDeckphoto qualification pending')
