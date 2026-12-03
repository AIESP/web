#!/usr/bin/env python3
"""Qualify a lower mechanical keymat base, replacing continuoustop with35realcaps."""
import argparse,hashlib,importlib.util,io,json
from pathlib import Path
import numpy as np
from OCP.BRepTools import BRepTools
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.collections import List_TopoDS_Shape
from OCP.gp import gp_Pnt
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);ss=cad.shapes(r/'sources/T-Deck-PCB-3D.stp');s=ss[4]
def digest(s):
 b=io.BytesIO();BRepTools.Write_s(s,b);return hashlib.sha256(b.getvalue()).hexdigest()
before=digest(s);b=cad.bounds(s);aa=List_TopoDS_Shape();bb=List_TopoDS_Shape();aa.Append(BRepBuilderAPI_Copy(s,True,False).Shape());bb.Append(BRepPrimAPI_MakeBox(gp_Pnt(float(b[0,0]-1),float(b[0,1]-1),float(b[0,2]-1)),float(b[1,0]-b[0,0]+2),float(b[1,1]-b[0,1]+2),float(6.35-(b[0,2]-1))).Shape());op=BRepAlgoAPI_Common();op.SetNonDestructive(True);op.SetArguments(aa);op.SetTools(bb);op.Build();assert op.IsDone();base=op.Shape();v=cad.array(base);v[:,:3]+=np.array([-137.324,-116.30755,-.5],dtype='<f4');a.cache_dir.mkdir(parents=True,exist_ok=True);path=a.cache_dir/'original-deck-keymat-derived-base.npz';np.savez_compressed(path,base=v);after=digest(s);assert before==after;out={'sourceId':'source-970ec816affc','sourceBody':4,'sourceBrepSha256Before':before,'sourceBrepSha256After':after,'originalSourceNotMutated':True,'originalContinuousTopPlaneAssemblyMm':6.5,'derivedMechanicalBaseTopAssemblyMm':5.85,'newPhotoCapHeightAllocationMm':.65,'sourceLowerShapePreservedOnlyUpToDeclaredCutPlane':True,'notUnchangedWholeNativeKeyboardClaim':True,'cacheFile':path.name,'cacheSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'triangles':len(v)//3,'assemblyBoundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],'actualHiddenKeyMechanismAndManufacturingThicknessUnknown':True};(r/'source-keymat-derived-base.json').write_text(json.dumps(out,indent=2)+'\n');print('Deck lowerkeymat mechanicalbase',len(v)//3,'triangles, sourceBRepunchanged;35realcapstooccupy5.85..6.5 estimate')
