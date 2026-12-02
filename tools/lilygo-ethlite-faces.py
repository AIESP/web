#!/usr/bin/env python3
"""Probe actual native faces for independent drill, lip and component identity checks."""
import argparse,importlib.util,json
from pathlib import Path
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;s=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));c=importlib.util.module_from_spec(s);s.loader.exec_module(c);ss=c.shapes(r/'sources/extracted/PCB.step');records=[]
for i in[0,22,23,310,312,393,514,515,532,571,585,667,1200,1201,1202,1203]:
 e=TopExp_Explorer(ss[i],TopAbs_FACE);j=0;faces=[]
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());surface=BRepAdaptor_Surface(f);props=GProp_GProps();(getattr(BRepGProp,'SurfaceProperties_s',None)or BRepGProp.SurfaceProperties)(f,props);p=props.CentreOfMass();q={'face':j,'type':str(surface.GetType()),'boundsMm':c.bounds(f).tolist(),'areaMm2':props.Mass(),'surfaceCentroidMm':[p.X(),p.Y(),p.Z()]};sign=-1 if f.Orientation()==TopAbs_REVERSED else 1
  if'Plane'in q['type']:
   p=surface.Plane().Location();n=surface.Plane().Axis().Direction();q.update(pointMm=[p.X(),p.Y(),p.Z()],normal=[sign*n.X(),sign*n.Y(),sign*n.Z()])
  if'Cylinder'in q['type']:
   cy=surface.Cylinder();p=cy.Location();n=cy.Axis().Direction();q.update(radiusMm=cy.Radius(),axisPointMm=[p.X(),p.Y(),p.Z()],axisDirection=[n.X(),n.Y(),n.Z()])
  faces.append(q);j+=1;e.Next()
 records.append({'sourceComponent':i,'faces':faces});print('ETH native faces',i,len(faces),flush=True)
(r/'source-selected-faces.json').write_text(json.dumps(records,indent=2)+'\n')
