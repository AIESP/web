#!/usr/bin/env python3
"""Original source planes/cylinders and bounded28pair audit; never mutate nativeBRep."""
import argparse,hashlib,importlib.util,io,itertools,json
from pathlib import Path
import numpy as np
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepTools import BRepTools
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.collections import List_TopoDS_Shape
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);ss=cad.shapes(r/'sources/T-Deck-PCB-3D.stp');assert len(ss)==8
def digest(s):
 b=io.BytesIO();BRepTools.Write_s(s,b);return hashlib.sha256(b.getvalue()).hexdigest()
before=[digest(s)for s in ss];faces=[];T=np.array([-137.324,-116.30755,-.5])
for i,s in enumerate(ss):
 e=TopExp_Explorer(s,TopAbs_FACE);j=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());su=BRepAdaptor_Surface(f);record={'body':i,'face':j,'surfaceType':str(su.GetType()),'boundsAssemblyMm':(cad.bounds(f)+T).tolist()};sign=-1 if f.Orientation()==TopAbs_REVERSED else 1
  if'Plane'in record['surfaceType']:
   p=su.Plane().Location();n=su.Plane().Axis().Direction();record.update(pointAssemblyMm=(np.array([p.X(),p.Y(),p.Z()])+T).tolist(),normal=[sign*n.X(),sign*n.Y(),sign*n.Z()])
  if'Cylinder'in record['surfaceType']:
   c=su.Cylinder();p=c.Location();n=c.Axis().Direction();record.update(radiusMm=c.Radius(),axisPointAssemblyMm=(np.array([p.X(),p.Y(),p.Z()])+T).tolist(),axisDirection=[n.X(),n.Y(),n.Z()])
  faces.append(record);j+=1;e.Next()
pairs=[]
for(i,a),(j,b)in itertools.combinations(enumerate(ss),2):
 overlap=np.minimum(cad.bounds(a)[1],cad.bounds(b)[1])-np.maximum(cad.bounds(a)[0],cad.bounds(b)[0]);q={'a':i,'b':j}
 if np.any(overlap<=1e-7):q.update(aabbSeparatedOrTouching=True,commonVolumeMm3=0)
 else:
  aa=List_TopoDS_Shape();bb=List_TopoDS_Shape();aa.Append(BRepBuilderAPI_Copy(a,True,False).Shape());bb.Append(BRepBuilderAPI_Copy(b,True,False).Shape());op=BRepAlgoAPI_Common();op.SetNonDestructive(True);op.SetArguments(aa);op.SetTools(bb);op.Build();assert op.IsDone();q.update(commonVolumeMm3=cad.volume(op.Shape()),sourceNativeOverlapNotIntroducedByLane=True)
 pairs.append(q)
after=[digest(s)for s in ss];assert before==after;(r/'original-native-faces.json').write_text(json.dumps(faces,indent=2)+'\n');out={'originalBrepSha256Before':before,'originalBrepSha256After':after,'originalSourceBodiesUnchanged':True,'all28Pairs':pairs,'positiveSourcePairs':[q for q in pairs if q['commonVolumeMm3']>1e-6],'scope':'Original manufacturermechanicalenvelopeonly. Sourceoverlaps and closedemptyportenvelopes not certifiedasactualphysicalBOM; classify and repair realvisiblegeometry without editing originalsource.'};(r/'original-native-pair-checks.json').write_text(json.dumps(out,indent=2)+'\n');print('Deck originalfaces',len(faces),'pairs28/sourcepositives',len(out['positiveSourcePairs']),'all originalBRep hashesunchanged')
