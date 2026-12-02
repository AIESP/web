#!/usr/bin/env python3
"""Independent all-mechanical-pair analytic audit against actual Plus source.
Electronics source-internal solder/package overlaps are not manufacturing claims.
"""
import argparse,hashlib,importlib.util,itertools,json
from pathlib import Path
import numpy as np
from OCP.BRep import BRep_Builder
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common,BRepAlgoAPI_Cut
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon,BRepBuilderAPI_MakeFace
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism,BRepPrimAPI_MakeBox
from OCP.BRepTools import BRepTools
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.TopoDS import TopoDS_Shape,TopoDS_Compound
from OCP.gp import gp_Pnt,gp_Vec,gp_Dir,gp_Pln
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def module(path):
 s=importlib.util.spec_from_file_location('cad',path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def compound(shapes):
 c=TopoDS_Compound();b=BRep_Builder();b.MakeCompound(c)
 for x in shapes:b.Add(c,x)
 return c
def wire(coords,z,ccw=True):
 p=np.asarray(coords);area=np.sum(p[:-1,0]*p[1:,1]-p[1:,0]*p[:-1,1]);p=p if(area>0)==ccw else p[::-1];b=BRepBuilderAPI_MakePolygon()
 for x,y in p[:-1]:b.Add(gp_Pnt(float(x),float(y),z))
 b.Close();return b.Wire()
def extrusion(spec):
 z=spec['rawZMm'];out=[]
 for p in spec['polygons']:
  f=BRepBuilderAPI_MakeFace(gp_Pln(gp_Pnt(0,0,z),gp_Dir(0,0,1)),wire(p['outer'],z),True)
  for h in p['holes']:f.Add(wire(h,z,False))
  assert f.IsDone();out.append(BRepPrimAPI_MakePrism(f.Face(),gp_Vec(0,0,spec['depthMm'])).Shape())
 return compound(out)
ap=argparse.ArgumentParser();ap.add_argument('--native-step',type=Path,required=True);ap.add_argument('--family-step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;cad=module(Path(__file__).with_name('lilygo-amoled-lite-native.py'));assert sha(a.native_step)=='422d076a67d6e15defbad188ef8ca20e167cf3b2b78c476c847f3265a85b4fdc';assert sha(a.family_step)=='cfcff21dcfac16a98d6d72b3b9837bf0a44432e0d19e3f3073574f973c648bed';native=cad.shapes(a.native_step);family=cad.shapes(a.family_step);repair=json.loads((r/'qualified-family-cad-checks.json').read_text());fixed={i:family[i]for i in[0,1,2,3]};z=repair['reference3RearTrim']['maximumRawZMm'];op=BRepAlgoAPI_Common(fixed[3],BRepPrimAPI_MakeBox(gp_Pnt(-100,-100,-100),200,200,100+z).Shape());op.Build();assert op.IsDone();fixed[3]=op.Shape()
for change in repair['localReliefs']:
 i=change['familyPart'];lo,hi=np.array(change['toolBoundsRawMm']);op=BRepAlgoAPI_Cut(fixed[i],BRepPrimAPI_MakeBox(gp_Pnt(*lo.tolist()),*(hi-lo).tolist()).Shape());op.Build();assert op.IsDone();fixed[i]=op.Shape()
cover=json.loads((r/'display-cover-profiles.json').read_text());lo,hi=cover['estimatedPocketRawZRangeMm'];tool=extrusion({'polygons':[{'outer':cover['estimatedPocketOutlineRawMm'],'holes':[]}],'rawZMm':lo,'depthMm':hi-lo});op=BRepAlgoAPI_Cut(fixed[3],tool);op.Build();assert op.IsDone();fixed[3]=op.Shape();rear=TopoDS_Shape();BRepTools.Read_s(rear,str(a.cache_dir/'amoled-plus-rear-qualified.brep'),BRep_Builder());assert not rear.IsNull();fixed[5]=rear
targets={name:fixed[i]for i,name in[(0,'case-front-qualified'),(1,'reset-key-qualified'),(2,'boot-key-qualified'),(3,'display-module-qualified'),(5,'case-rear-qualified')]};specs=json.loads((r/'reconstruction-geometry-specs.json').read_text());tube_specs={}
for name,spec in specs.items():
 if spec['kind']=='bounded-tube':tube_specs[name]=spec;continue
 targets[name]=extrusion(spec)
assert all(BRepCheck_Analyzer(s).IsValid()for s in targets.values());bounds={n:cad.bounds(s)for n,s in targets.items()};pairchecks=[];nativechecks=[]
for (n,one),(m,two)in itertools.combinations(targets.items(),2):
 b,c=bounds[n],bounds[m];row={'parts':[n,m],'broadphaseOverlap':bool(min(np.minimum(b[1],c[1])-np.maximum(b[0],c[0]))>1e-7)}
 if row['broadphaseOverlap']:row['intersectionMm3']=cad.common(one,two)
 pairchecks.append(row)
print('mechanical pairs done',len(pairchecks),flush=True)
nb={i:cad.bounds(s)for i,s in enumerate(native)if not 26<=i<=42}
for name,shape in targets.items():
 b=bounds[name]
 for i,c in nb.items():
  if min(np.minimum(b[1],c[1])-np.maximum(b[0],c[0]))<=1e-7:continue
  nativechecks.append({'target':name,'nativeComponent':i,'intersectionMm3':cad.common(shape,native[i])})
 print('native checked',name,flush=True)
tubechecks=[]
for name,spec in tube_specs.items():
 wirebuilder=BRepBuilderAPI_MakePolygon();p=np.array(spec['centerlineRawMm']);rad=spec['radiusMm']
 for point in p:wirebuilder.Add(gp_Pnt(*point.tolist()))
 path=wirebuilder.Wire();tb=np.array([p.min(0)-rad,p.max(0)+rad]);objects=list(targets.items())+[(f'native-{i}',native[i])for i in nb];objbounds={**bounds,**{f'native-{i}':b for i,b in nb.items()}}
 for target,shape in objects:
  b=objbounds[target]
  if min(np.minimum(tb[1],b[1])-np.maximum(tb[0],b[0]))<=1e-7:continue
  dist=BRepExtrema_DistShapeShape(path,shape);dist.Perform();assert dist.IsDone();tubechecks.append({'tube':name,'target':target,'minimumCenterlineDistanceMm':dist.Value(),'radiusMm':rad,'conservativeClearanceMm':dist.Value()-rad})
 print('tube conservative clearance done',len(tubechecks),flush=True)
support=[]
for name in['case-front-qualified','case-rear-qualified','display-module-qualified']:
 d=BRepExtrema_DistShapeShape(native[0],targets[name]);d.Perform();p=d.PointOnShape1(1);q=d.PointOnShape2(1);support.append({'nativePCB':0,'target':name,'minimumDistanceMm':d.Value(),'nearestPCBPointRawMm':[p.X(),p.Y(),p.Z()],'nearestCarrierPointRawMm':[q.X(),q.Y(),q.Z()],'note':'Nearest surface alone is not proof of complete fastening or bearing-area sufficiency.'})
positive=[x for x in pairchecks+nativechecks if x.get('intersectionMm3',0)>1e-5];unclear=[x for x in tubechecks if x['conservativeClearanceMm']<-1e-6];model=r/'payload/web/platform/assets/lilygo-t-display-s3-amoled-plus/model.json';j=json.loads(model.read_text());out={'modelSha256':sha(model),'geometrySha256':sha(model.parent/j['binary']),'sourcePCBUnmodified':True,'sourceNativeFileSha256':sha(a.native_step),'sourceFamilyFileSha256':sha(a.family_step),'actualNativeBoardComponents':464,'nativeSourceOptionalCardExcluded':list(range(26,43)),'mechanicalTargetCount':len(targets),'allMechanicalPairs':pairchecks,'nativeVsMechanicalCandidatePairs':nativechecks,'boundedCoaxVsAllCandidateParts':tubechecks,'nativePCBNearestSourceCarrierSurfaces':support,'positiveVolumePairs':positive,'coaxNotProvenClear':unclear,'sourceElectronicInternalOverlapsNotCertified':True,'nativePCBExportSeamsNotRepairedToFakeSolidity':True,'notFactoryMechanicalCertification':True};(r/'analytic-mechanical-checks.json').write_text(json.dumps(out,indent=2)+'\n');print('RESULT',len(pairchecks),'mechanical pairs',len(nativechecks),'native candidate pairs',len(positive),'positive',len(unclear),'coax unresolved',flush=True)
