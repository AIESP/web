#!/usr/bin/env python3
"""Qualify a family mechanical envelope against all actual Plus PCB solids.
Retain the new board unchanged; derive only hidden family reference clearances.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut,BRepAlgoAPI_Common
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.gp import gp_Pnt,gp_Vec
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon,BRepBuilderAPI_MakeFace
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def mod(path):
 spec=importlib.util.spec_from_file_location('cad',path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
ap=argparse.ArgumentParser();ap.add_argument('--native-step',type=Path,required=True);ap.add_argument('--family-step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;assert sha(a.native_step)=='422d076a67d6e15defbad188ef8ca20e167cf3b2b78c476c847f3265a85b4fdc';assert sha(a.family_step)==json.loads((r/'family-shell-inspection.json').read_text())['stepSha256'];cad=mod(Path(__file__).with_name('lilygo-amoled-lite-native.py'));native=cad.shapes(a.native_step);family=cad.shapes(a.family_step);assert len(native)==481 and len(family)==6;exclude=set(range(26,43));nb=[cad.bounds(p)for p in native];targets={i:family[i]for i in[0,1,2,3]};clip_z=nb[0][0,2]-.1;box=BRepPrimAPI_MakeBox(gp_Pnt(-100,-100,-100),200,200,100+clip_z).Shape();clipped=BRepAlgoAPI_Common(targets[3],box);clipped.Build();assert clipped.IsDone();targets[3]=clipped.Shape();changes=[];initial=[]
for index,target in targets.items():
 bounds=cad.bounds(target)
 for i,shape in enumerate(native):
  if i in exclude:continue
  if min(np.minimum(bounds[1],nb[i][1])-np.maximum(bounds[0],nb[i][0]))<=1e-7:continue
  volume=cad.common(target,shape)
  if volume<=1e-6:continue
  initial.append({'familyPart':index,'plusPart':i,'intersectionMm3':volume});lo=nb[i][0]-.05;ext=nb[i][1]-nb[i][0]+.1;tool=BRepPrimAPI_MakeBox(gp_Pnt(*lo.tolist()),*ext.tolist()).Shape();cut=BRepAlgoAPI_Cut(target,tool);cut.Build();assert cut.IsDone();target=cut.Shape();assert BRepCheck_Analyzer(target).IsValid();changes.append({'familyPart':index,'plusPart':i,'method':'Source native component AABB+.05mm local internal relief; estimated fit clearance','beforeIntersectionMm3':volume,'toolBoundsRawMm':[lo.tolist(),(lo+ext).tolist()],'afterIntersectionMm3':cad.common(target,shape)})
 targets[index]=target;print('qualified',index,'changes',len(changes),flush=True)
cover=json.loads((r/'display-cover-profiles.json').read_text());wire=BRepBuilderAPI_MakePolygon();zlo,zhi=cover['estimatedPocketRawZRangeMm']
for x,y in cover['estimatedPocketOutlineRawMm'][:-1]:wire.Add(gp_Pnt(x,y,zlo))
wire.Close();tool=BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(wire.Wire()).Face(),gp_Vec(0,0,zhi-zlo)).Shape();before=cad.common(targets[3],tool);op=BRepAlgoAPI_Cut(targets[3],tool);op.Build();assert op.IsDone();targets[3]=op.Shape();assert BRepCheck_Analyzer(targets[3]).IsValid();coverrepair={'sourceFamilyModulePocketIntersectionMm3':before,'derivedModulePocketIntersectionMm3':cad.common(targets[3],tool),'basis':'Complete glass seen in same-SKU photo uses actual case-seat aperture inset.04; family LCD floor-only candidate rejected. Internal module receives estimated complete glass/edge-band-envelope+.002 pocket, preserving Plus native PCB.'}
checks=[]
for index,target in targets.items():
 bounds=cad.bounds(target)
 for i,shape in enumerate(native):
  if i in exclude:continue
  if min(np.minimum(bounds[1],nb[i][1])-np.maximum(bounds[0],nb[i][0]))<=1e-7:continue
  checks.append({'familyPart':index,'plusPart':i,'intersectionMm3':cad.common(target,shape)})
positive=[x for x in checks if x['intersectionMm3']>1e-6];assert not positive,positive;a.cache_dir.mkdir(parents=True,exist_ok=True);cache=a.cache_dir/'amoled-plus-qualified-family.npz';arrays={str(i):cad.array(p,True)for i,p in targets.items()};np.savez_compressed(cache,**arrays);record={'sourceNativeStepSha256':sha(a.native_step),'sourceFamilyStepSha256':sha(a.family_step),'sourcePCBComponents':481,'nativeBoardUnchanged':True,'optionalReferenceCardComponents':list(range(26,43)),'referenceCardBasis':'Native source namesMicroSD,15x11x1card body,8contactpads and8logo solids. Kept in original CAD evidence; not treated as a fitted soldered board component. Physical stock card presence unknown; virtual prepared FAT32 unchanged.','reference3RearTrim':{'maximumRawZMm':clip_z,'nativePCBFrontRawZMm':float(nb[0][0,2]),'clearanceMm':.1,'reason':'Family combined front/module/PCB envelope intersects actual new PCB170.215mm3; retain front envelope only, actual Plus board is separate. Thickness/hidden carrier remains reconstruction, not exact installed module certification.'},'source4NotAdopted':'Unclassified family upper part intersects actual Plus SD and passives; do not call it exact Plus shielding CAD. Actual visible metal/FPC assembly must be rebuilt from same-SKU photos with estimates.','initialPositivePairsAfterRearTrim':initial,'localReliefs':changes,'completeGlassPocketRepair':coverrepair,'finalCandidatePairs':checks,'finalPositiveVolumePairs':positive,'derivedCacheFilename':cache.name,'derivedCacheSha256':sha(cache),'frontFamilyEnvelopeNotExactPlusCAD':True,'rearQualificationSeparate':'rear-height-qualification.json'};(r/'qualified-family-cad-checks.json').write_text(json.dumps(record,indent=2)+'\n');print('PASS',len(checks),'candidatepairs, sourcePCB unchanged, optionalcard separate; derived reference not factory-certified')
