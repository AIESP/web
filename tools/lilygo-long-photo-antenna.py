#!/usr/bin/env python3
"""Rebuild the actually visible Long metal antenna omitted by all STEP supplies.

Four physical PCB mounts rectify the same-SKU photo. The plate silhouette is
observed; metal thickness/fold height/profile are explicit estimates. No RF
conductors below the photographed plate, dielectric or antenna performance is
invented. The DWG footprint is an independent enclosure check, not a solid.
"""
import argparse,copy,hashlib,importlib.util,io,itertools,json
from pathlib import Path
import numpy as np
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge,BRepBuilderAPI_MakeWire,BRepBuilderAPI_MakeFace,BRepBuilderAPI_Copy
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common,BRepAlgoAPI_Cut
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepTools import BRepTools
from OCP.TopoDS import TopoDS_Compound,TopoDS_Shape
from OCP.BRep import BRep_Builder
from OCP.collections import List_TopoDS_Shape
from OCP.gp import gp_Pnt,gp_Vec
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad)
native=np.array([[-10.86,42.415],[-10.86,-42.415],[10.86,-42.415],[10.86,42.415]]);pixels=np.array([[391.,1352.],[2217.,1355.],[2216.,1829.],[389.,1849.]]);A=[];v=[]
for(x,y),(u,w)in zip(native,pixels):A.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-w*x,-w*y]]);v.extend([u,w])
H=np.append(np.linalg.solve(A,v),1).reshape(3,3);inverse=np.linalg.inv(H)
def map_xy(points,matrix):
 q=np.column_stack([points,np.ones(len(points))]) @ matrix.T;return q[:,:2]/q[:,2:]
outer_px=np.array([[352,1426],[468,1426],[468,1723],[352,1723]],float);slot_px=np.array([[388,1463],[443,1463],[447,1468],[447,1606],[443,1611],[342,1611],[342,1591],[420,1591],[424,1587],[424,1486],[420,1481],[388,1481],[383,1477],[383,1468]],float);outer=map_xy(outer_px,inverse);slot=map_xy(slot_px,inverse);assert np.isfinite(outer).all()and np.isfinite(slot).all()
def prism(points,z,depth):
 points=list(points)
 if not np.allclose(points[0],points[-1]):points.append(points[0])
 w=BRepBuilderAPI_MakeWire()
 for p,q in zip(points,points[1:]):w.Add(BRepBuilderAPI_MakeEdge(gp_Pnt(float(p[0]),float(p[1]),z),gp_Pnt(float(q[0]),float(q[1]),z)).Edge())
 f=BRepBuilderAPI_MakeFace(w.Wire());s=BRepPrimAPI_MakePrism(f.Face(),gp_Vec(0,0,depth)).Shape();assert BRepCheck_Analyzer(s).IsValid();return s
platefront=-5.05;thickness=.12;plateback=platefront+thickness;pcbback=-4.05;blank=prism(outer,platefront,thickness);tool=prism(slot,platefront-.01,thickness+.02);operation=BRepAlgoAPI_Cut(blank,tool);operation.Build();assert operation.IsDone();plate=operation.Shape();assert BRepCheck_Analyzer(plate).IsValid();fold_polys=[]
for i,j in[(0,1),(2,3)]:
 p,q=outer[i],outer[j];delta=q-p;n=np.array([-delta[1],delta[0]])/np.linalg.norm(delta)*.06;fold_polys.append([p+n,q+n,q-n,p-n])
folds=[prism(p,plateback,pcbback-plateback)for p in fold_polys];fold=TopoDS_Compound();builder=BRep_Builder();builder.MakeCompound(fold)
for s in folds:builder.Add(fold,s)
parts={'antenna-photo-observed-metal-front':plate,'antenna-photo-estimated-folded-ends':fold};reg=json.loads((r/'source-registration.json').read_text());T=np.array(reg['fineBoardToBasicAssemblyMatrixRows']);basic=cad.shapes(r/'sources/H685-PCB-3D.stp');full=cad.shapes(r/'sources/T-Display-S3-Long-Shell.stp');targets=[('basic-'+str(i),basic[i])for i in range(1,29)]+[('fine-'+str(i),cad.move(full[i],T))for i in range(35,316)if i not in[267,268]];sourceinputs={}
def brepsha(s):b=io.BytesIO();BRepTools.Write_s(s,b);return hashlib.sha256(b.getvalue()).hexdigest()
def common(x,y):
 args=List_TopoDS_Shape();args.Append(BRepBuilderAPI_Copy(x,True,False).Shape());tools=List_TopoDS_Shape();tools.Append(BRepBuilderAPI_Copy(y,True,False).Shape());op=BRepAlgoAPI_Common();op.SetNonDestructive(True);op.SetArguments(args);op.SetTools(tools);op.Build();assert op.IsDone();return cad.volume(op.Shape())
for name,s in targets:sourceinputs[name]=brepsha(s)
pairs=[]
for name,s in parts.items():
 b=cad.bounds(s)
 for other,t in targets:
  tb=cad.bounds(t)
  if min(np.minimum(b[1],tb[1])-np.maximum(b[0],tb[0]))>1e-7:pairs.append({'antennaPart':name,'nativePart':other,'intersectionMm3':common(s,t)})
newpairs=[{'a':x,'b':y,'intersectionMm3':common(s,t)}for(x,s),(y,t)in itertools.combinations(parts.items(),2)];records=[]
for name,s in parts.items():
 p=a.cache_dir/(name+'.brep');assert BRepTools.Write_s(s,str(p));records.append({'name':name,'boundsMm':cad.bounds(s).tolist(),'volumeMm3':cad.volume(s),'derivedBrepFilename':p.name,'derivedBrepSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'sourceIds':['long-stage23-pinmap-current','long-stage23-board-dwg','lilygo-t-display-s3-long-official-photo-1'],'color':'#bfc3b3','basis':'Observed sameSKU metal antenna silhouette from the four-mount-rectified rear photo, corroborated by separate oblique product photograph and native registered DWG antenna footprint. Plate/fold thickness and raised height are estimates; no internal feed/dielectric, RF performance, exact manufacturing identity or production revision certified.'})
path=a.cache_dir/'long-photo-antenna.npz';np.savez_compressed(path,**{name:cad.array(s,True)for name,s in parts.items()});ufl_pixel=np.array([[536.,1433.]]);ufl_world=map_xy(ufl_pixel,inverse)[0];ufl_actual=cad.bounds(cad.move(full[258],T)).mean(0)[:2];report={'parts':records,'photoSource':'official-pinmap-current.jpg','photoSha256':hashlib.sha256((r/'sources/official-pinmap-current.jpg').read_bytes()).hexdigest(),'fourNativeMountCentresMm':native.tolist(),'fourManuallyReadPhotoMountCentresPx':pixels.tolist(),'manualPhotoReadUncertaintyPx':4,'nativeToPhotoHomography':H.tolist(),'photoToNativeHomography':inverse.tolist(),'nativeMountReprojectionMaxPx':float(np.max(np.linalg.norm(map_xy(native,H)-pixels,axis=1))),'observedMetalOuterPhotoPx':outer_px.tolist(),'observedOpenBlackSlotPhotoPx':slot_px.tolist(),'observedMetalOuterNativeMm':outer.tolist(),'slotIsOpenGeometryNotBlackSticker':True,'independentDwgFootprintBoundsNativeMm':[[-8.12864122,38.2063216],[6.42555878,44.3023216]],'plateRaisedHeightEstimateMm':1.,'heightUncertaintyMm':.35,'metalThicknessEstimateMm':thickness,'thicknessUncertaintyMm':.05,'silhouettePlaneParallaxAndPhotoProfileUncertaintyMm':.4,'endFoldProfilesEstimateNotExactOemPart':True,'heldOutUflPhotoCentrePx':ufl_pixel.tolist(),'heldOutUflMappedMm':ufl_world.tolist(),'heldOutUflNativeShapeCentreMm':ufl_actual.tolist(),'heldOutUflErrorMm':float(np.linalg.norm(ufl_world-ufl_actual)),'sourceNativeCandidatePairs':pairs,'newPartPairs':newpairs,'positivePairs':[q for q in pairs+newpairs if q['intersectionMm3']>1e-6],'allNativeBrepInputsUnchanged':all(sourceinputs[name]==brepsha(s)for name,s in targets),'cacheFilename':path.name,'cacheSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'claimedAntennaRadioSimulationOrMating':False};(r/'photo-antenna-reconstruction.json').write_text(json.dumps(report,indent=2)+'\n');print('PHOTO ANTENNA',len(records),'parts; profile',cad.bounds(plate)[:,:2].tolist(),'held-out UFL',report['heldOutUflErrorMm'],'mm; native positives',len(report['positivePairs']),'inputsunchanged',report['allNativeBrepInputsUnchanged'],flush=True)
