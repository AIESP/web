#!/usr/bin/env python3
"""Measure native Long connector faces before selecting any visual anchor."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);rows=[]
for file,indices in[('H685-PCB-3D.stp',[2,3,4,5,9,10,11,12,14,15]),('T-Display-S3-Long-Shell.stp',list(range(36,50))+[258])]:
 p=r/'sources'/file;ss=cad.shapes(p)
 for i in indices:
  e=TopExp_Explorer(ss[i],TopAbs_FACE);j=0
  while e.More():
   f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());s=BRepAdaptor_Surface(f);g=GProp_GProps();BRepGProp.SurfaceProperties_s(f,g);c=g.CentreOfMass();q={'sourceFile':file,'sourceFileSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'sourceComponent':i,'sourceFace':j,'type':str(s.GetType()),'areaMm2':g.Mass(),'surfaceCentreRawMm':[c.X(),c.Y(),c.Z()],'boundsRawMm':cad.bounds(f).tolist()}
   if 'Plane'in q['type']:
    pl=s.Plane();n=pl.Axis().Direction();v=pl.Location();sign=-1 if f.Orientation()==TopAbs_REVERSED else 1;q.update(normalRaw=[sign*n.X(),sign*n.Y(),sign*n.Z()],planePointRawMm=[v.X(),v.Y(),v.Z()])
   if 'Cylinder'in q['type']:
    cy=s.Cylinder();n=cy.Axis().Direction();v=cy.Location();q.update(radiusMm=cy.Radius(),axisRaw=[n.X(),n.Y(),n.Z()],axisPointRawMm=[v.X(),v.Y(),v.Z()])
   rows.append(q);e.Next();j+=1
(r/'native-port-faces.json').write_text(json.dumps({'faces':rows,'scope':'Source face measurements only, no guessed mouth centre or axis, no model geometry edits','fineBoardRegistrationRequired':True},indent=2)+'\n');print('NATIVE port faces',len(rows),'source measurements; anchors not chosen',flush=True)
