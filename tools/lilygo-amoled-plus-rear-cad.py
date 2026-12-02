#!/usr/bin/env python3
"""Derive a photo-dimension-qualified Plus rear variant from family CAD.
No source PCB, front shell, fastening interface or whole-device scale is changed.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common,BRepAlgoAPI_Fuse
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakePrism
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS
from OCP.gp import gp_Pnt,gp_Vec
from OCP.BRepTools import BRepTools
def mod(path):
 s=importlib.util.spec_from_file_location('cad',path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
ap=argparse.ArgumentParser();ap.add_argument('--family-step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();cad=mod(Path(__file__).with_name('lilygo-amoled-lite-native.py'));assert sha(a.family_step)=='cfcff21dcfac16a98d6d72b3b9837bf0a44432e0d19e3f3073574f973c648bed';ss=cad.shapes(a.family_step);rear=ss[5];raw=cad.bounds(rear);front_z=-6.0137224;cut_z=3.9;delta=12-(raw[1,2]-front_z);assert delta>0
def clip(lo,hi):
 b=BRepPrimAPI_MakeBox(gp_Pnt(-100,-100,lo),200,200,hi-lo).Shape();op=BRepAlgoAPI_Common(rear,b);op.Build();assert op.IsDone();return op.Shape()
bottom=clip(-100,cut_z);top=clip(cut_z,100);assert BRepCheck_Analyzer(bottom).IsValid() and BRepCheck_Analyzer(top).IsValid();caps=[];e=TopExp_Explorer(bottom,TopAbs_FACE)
while e.More():
 f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());b=cad.bounds(f)
 if abs(b[0,2]-cut_z)<1e-6 and abs(b[1,2]-cut_z)<1e-6:
  surf=BRepAdaptor_Surface(f);n=surf.Plane().Axis().Direction()if 'Plane'in str(surf.GetType())else None
  if n and n.Z()*(-1 if f.Orientation()==TopAbs_REVERSED else 1)>.99:caps.append(f)
 e.Next()
assert caps,'No genuine cut cap found';matrix=np.eye(4);matrix[2,3]=delta;upper=cad.move(top,matrix);bridges=[BRepPrimAPI_MakePrism(f,gp_Vec(0,0,delta)).Shape()for f in caps];fixed=bottom
for p in bridges+[upper]:
 op=BRepAlgoAPI_Fuse(fixed,p);op.Build();assert op.IsDone();fixed=op.Shape()
assert BRepCheck_Analyzer(fixed).IsValid();fixedlo=cad.bounds(fixed);assert abs(fixedlo[1,2]-front_z-12)<1e-5
lower_original=clip(-100,3.8);lower_after=BRepAlgoAPI_Common(fixed,BRepPrimAPI_MakeBox(gp_Pnt(-100,-100,-100),200,200,103.8).Shape());lower_after.Build();assert lower_after.IsDone();va=cad.volume(lower_original);vb=cad.volume(lower_after.Shape());vc=cad.common(lower_original,lower_after.Shape());assert max(abs(va-vb),abs(va-vc))<1e-5
out=a.cache_dir/'amoled-plus-rear-qualified.npz';np.savez_compressed(out,rear=cad.array(fixed,True));BRepTools.Write_s(fixed,str(a.cache_dir/'amoled-plus-rear-qualified.brep'));faces={};cyl=[]
for index in[0,3,5]:
 e=TopExp_Explorer(ss[index],TopAbs_FACE);j=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());surf=BRepAdaptor_Surface(f)
  if index in[0,3] and j in({3}if index==0 else{7,15}):faces[f'{index}-{j}']=cad.array(f,True)
  if index==5 and 'Cylinder'in str(surf.GetType()):
   c=surf.Cylinder();p=c.Location();d=c.Axis().Direction();cyl.append({'face':j,'radiusMm':c.Radius(),'axisPointRawMm':[p.X(),p.Y(),p.Z()],'axisNormalRaw':[d.X(),d.Y(),d.Z()],'boundsRawMm':cad.bounds(f).tolist()})
  e.Next();j+=1
np.savez_compressed(a.cache_dir/'amoled-plus-display-source-faces.npz',**faces)
record={'sourceFamilyStepSha256':sha(a.family_step),'sourceId':'amoled-191-family-shell-reference','qualificationSourceId':'amoled-plus-description-2','notExactPlusManufacturerCAD':True,'sourceRearBoundsRawMm':raw.tolist(),'derivedRearBoundsRawMm':fixedlo.tolist(),'sourceOverallDepthMm':float(raw[1,2]-front_z),'targetPhotoDimensionMm':12,'estimatedRearExtensionMm':float(delta),'splitRawZMm':cut_z,'nativeInterfaceMaximumRawZMm':3.8,'actualPlusNativeComponentMaximumRawZMm':3.499999947845936,'derivation':'Split genuine source rear solid at Z3.9 above every source front-case/PCB interface; keep lower solid unchanged, translate upper cap rigidly by delta and bridge the actual section with a prism. No whole-product scaling. OEM rear molding/thickness not supplied, so this is a qualified reconstruction.','cutSectionFaces':len(caps),'unchangedInterfaceBelow3_8':{'sourceVolumeMm3':va,'derivedVolumeMm3':vb,'commonMm3':vc},'validBRep':True,'derivedCacheSha256':sha(out),'rearCylinders':cyl};(a.evidence_root/'rear-height-qualification.json').write_text(json.dumps(record,indent=2)+'\n');print('PASS rear',delta,'bridgecaps',len(caps),'lower interface volume',va,vb,vc,flush=True)
