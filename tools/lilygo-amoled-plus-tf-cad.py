#!/usr/bin/env python3
"""Local exact-SKU photo roof-slot repair; do not alter spring/card mismatch.
Retains actual native holder geometry and identifies existing contact faces.
"""
import argparse,hashlib,importlib.util,json,math
from pathlib import Path
import numpy as np
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut,BRepAlgoAPI_Common
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon,BRepBuilderAPI_MakeFace
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism,BRepPrimAPI_MakeBox
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
from OCP.IntCurvesFace import IntCurvesFace_ShapeIntersector
from OCP.gp import gp_Pnt,gp_Vec,gp_Lin,gp_Dir
ap=argparse.ArgumentParser();ap.add_argument('--native-step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;assert hashlib.sha256(a.native_step.read_bytes()).hexdigest()=='422d076a67d6e15defbad188ef8ca20e167cf3b2b78c476c847f3265a85b4fdc';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);parts=cad.shapes(a.native_step);slots=json.loads((r/'tf-photo-inspection-slots.json').read_text());shell=parts[25];sourcevol=cad.volume(shell);tools=[]
for slot in slots['actualPhotoSlots']:
 cx,cy,_=slot['estimatedSlotCenterRawMm'];width=slot['estimatedWidthMm'];length=slot['estimatedLengthMm'];rad=width/2;dy=(length-width)/2;points=[]
 for angle0,yy in[(0,cy+dy),(math.pi,cy-dy)]:
  for t in np.linspace(angle0,angle0+math.pi,33):points.append([cx+rad*math.cos(t),yy+rad*math.sin(t)])
 wire=BRepBuilderAPI_MakePolygon()
 for x,y in points:wire.Add(gp_Pnt(float(x),float(y),2.5))
 wire.Close();tool=BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(wire.Wire()).Face(),gp_Vec(0,0,.4)).Shape();op=BRepAlgoAPI_Cut(shell,tool);op.Build();assert op.IsDone();shell=op.Shape();assert BRepCheck_Analyzer(shell).IsValid();tools.append(tool)
assert abs(cad.common(parts[25],shell)-cad.volume(shell))<1e-6;contacts=[];cad.array(parts[24]);e=TopExp_Explorer(parts[24],TopAbs_FACE);faces=[];arrays=[]
while e.More():
 f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());faces.append(f);arrays.append(cad.array(f));e.Next()
allfaces=np.concatenate(arrays);native=np.load(a.cache_dir/'amoled-plus-native.npz')['24'];assert np.array_equal(allfaces,native),'Native face export sequence changed; do not silently regroup different geometry';inter=IntCurvesFace_ShapeIntersector();inter.Load(parts[24],1e-7)
for slot in slots['actualPhotoSlots']:
 x,y,_=slot['estimatedSlotCenterRawMm'];inter.Perform(gp_Lin(gp_Pnt(x,y,4),gp_Dir(0,0,-1)),0,10);assert inter.NbPnt()>0;at=min(range(1,inter.NbPnt()+1),key=lambda i:inter.WParameter(i));face=inter.Face(at);fid=next(i for i,f in enumerate(faces)if f.IsSame(face));point=inter.Pnt(at);contacts.append({'slotSourcePhotoCenterPx':slot['centerImagePx'],'nativeVisibleFloorFace':fid,'pointRawMm':[point.X(),point.Y(),point.Z()],'basis':'First actual native holder floor surface below measured photo slot; contact/material identity not certified'})
cache=a.cache_dir/'amoled-plus-tf-roof-derived.npz';np.savez_compressed(cache,shell=cad.array(shell,True),**{'visible-floor-face-'+str(i):arrays[i]for i in sorted({x['nativeVisibleFloorFace']for x in contacts})});record={'sourceNativeStepSha256':hashlib.sha256(a.native_step.read_bytes()).hexdigest(),'sourceComponentChanged':25,'sourceBody24GeometryUnchanged':True,'repair':'Six .6×1.3mm capsule roof inspection slots at exact-SKU photo locations, only metal25 cut Z2.5..2.9; tolerances remain estimates, mouth rim unchanged.','sourceMetalVolumeMm3':sourcevol,'derivedMetalVolumeMm3':cad.volume(shell),'removedMetalVolumeMm3':sourcevol-cad.volume(shell),'derivedSubsetOfSourceVolumeVerified':True,'validDerivedBRep':True,'nativeVisibleFloorWitnesses':contacts,'native24PerFaceExportExactlyReassemblesOriginalCache':True,'referenceCardBodyVsHolder24IntersectionMm3':cad.common(parts[24],parts[42]),'referenceCardMismatchNotCutAway':True,'physicalStockCardInsertionUnknown':True,'matingPin1AndInsertionNotCertified':True,'derivedCacheFilename':cache.name,'derivedCacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest()};(r/'tf-roof-cad-repair.json').write_text(json.dumps(record,indent=2)+'\n');print('PASS6roof slots, removed',record['removedMetalVolumeMm3'],'native visible-floor faces',[x['nativeVisibleFloorFace']for x in contacts],'body/card negative retained',record['referenceCardBodyVsHolder24IntersectionMm3'],flush=True)
