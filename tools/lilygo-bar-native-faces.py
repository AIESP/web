#!/usr/bin/env python3
"""Independent native support, holes and actual connector planes, raw mm."""
import argparse,importlib.util,json,hashlib
from pathlib import Path
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='cb949ae0e6f94110d19e0ee639a9be9fa79263ba3db514c61191678d02861ad2';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);parts=cad.shapes(a.step);rows=[]
for i in [0,1,71,72,75,76,78,92,106,120,121,122,123,124,243,352,1791]:
 e=TopExp_Explorer(parts[i],TopAbs_FACE);j=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());s=BRepAdaptor_Surface(f,True);p=GProp_GProps();BRepGProp.SurfaceProperties_s(f,p);q={'sourceComponent':i,'face':j,'type':str(s.GetType()),'boundsRawMm':cad.bounds(f).tolist(),'areaMm2':abs(p.Mass())};typ=str(s.GetType())
  if 'Plane'in typ:
   pl=s.Plane();n=pl.Axis().Direction();xyz=pl.Location();sign=-1 if f.Orientation()==TopAbs_REVERSED else 1;q.update(normalRaw=[sign*n.X(),sign*n.Y(),sign*n.Z()],planePointRawMm=[xyz.X(),xyz.Y(),xyz.Z()])
  if 'Cylinder'in typ:
   c=s.Cylinder();n=c.Axis().Direction();xyz=c.Location();q.update(radiusMm=c.Radius(),axisRaw=[n.X(),n.Y(),n.Z()],axisPointRawMm=[xyz.X(),xyz.Y(),xyz.Z()])
  rows.append(q);e.Next();j+=1
(a.evidence_root/'native-support-port-faces.json').write_text(json.dumps({'sourceStepSha256':hashlib.sha256(a.step.read_bytes()).hexdigest(),'faces':rows,'lcd702NativeVolumeMm3':cad.volume(parts[702]),'lcd702BoundsRawMm':cad.bounds(parts[702]).tolist(),'sourcePcbInternalIntersectionsMm3':[{'parts':[i,j],'volume':cad.common(parts[i],parts[j])}for i,j in[(0,1),(0,2),(1,2)]],'directionsNotYetAdopted':True},indent=2)+'\n');print('EXPORTED',len(rows),'raw source faces; source housing top not assumed mouth')
