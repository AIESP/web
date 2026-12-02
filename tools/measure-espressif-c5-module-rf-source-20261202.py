#!/usr/bin/env python3
"""Replay exact C5 module RF STEP circle/plane and solid-point checks independently of rendered expectations."""
import argparse,gzip,hashlib,json,math,tempfile
from pathlib import Path
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_FACE,TopAbs_EDGE
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface,BRepAdaptor_Curve
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Circle
from OCP.gp import gp_Pnt

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--step-gzip',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();raw=gzip.decompress(a.step_gzip.read_bytes());digest=hashlib.sha256(raw).hexdigest();assert digest=='6cafcee66fa34acfeb1513db22c68145ca62f7c63f8edb6a18944ceacda7e537'
 with tempfile.TemporaryDirectory(prefix='c5-rf-step-')as tmp:
  p=Path(tmp)/'source.step';p.write_bytes(raw);r=STEPControl_Reader();r.ReadFile(str(p));r.TransferRoots();ex=TopExp_Explorer(r.OneShape(),TopAbs_SOLID);solids=[]
  while ex.More():solids.append(ex.Current());ex.Next()
  assert len(solids)==288;solid=solids[7];faces=TopExp_Explorer(solid,TopAbs_FACE);rows=[];index=0
  while faces.More():
   face=TopoDS.Face_s(faces.Current());surface=BRepAdaptor_Surface(face)
   if surface.GetType()==GeomAbs_Plane:
    plane=surface.Plane();axis=plane.Axis().Direction();loc=plane.Location();circles=[];edges=TopExp_Explorer(face,TopAbs_EDGE)
    while edges.More():
     curve=BRepAdaptor_Curve(TopoDS.Edge_s(edges.Current()))
     if curve.GetType()==GeomAbs_Circle:
      circle=curve.Circle();c=circle.Location();circles.append({'radiusMm':circle.Radius(),'centerMm':[c.X(),c.Y(),c.Z()]})
     edges.Next()
    if circles:rows.append({'faceIndex':index,'faceOrientation':str(face.Orientation()),'planeLocationMm':[loc.X(),loc.Y(),loc.Z()],'planeAxis':[axis.X(),axis.Y(),axis.Z()],'circleEdges':circles})
   index+=1;faces.Next()
  cap=max((c for f in rows for c in f['circleEdges']),key=lambda c:c['centerMm'][2]);cx,cy,q=cap['centerMm'];tests=[]
  def test(radius,angle,dz):
   point=[cx+radius*math.cos(angle),cy+radius*math.sin(angle),q+dz];classifier=BRepClass3d_SolidClassifier(solid,gp_Pnt(*point),1e-6);return{'radiusMm':radius,'angleRadians':angle,'zOffsetFromMouthMm':dz,'pointMm':point,'state':str(classifier.State())}
  for dz in[-.02,-.0001,0,.0001]:tests.append(test(0,0,dz))
  for radius in[.35,.55,.75]:
   for k in range(24):
    for dz in[-.019,0,.1]:tests.append(test(radius,k*math.pi/12,dz))
  assert 'TopAbs_ON'in tests[2]['state']and'TopAbs_IN'in tests[0]['state'];assert all('TopAbs_OUT'in p['state']for p in tests[4:]);proof={'stepOriginalSha256':digest,'stepStoredGzipSha256':hashlib.sha256(a.step_gzip.read_bytes()).hexdigest(),'solidIndex':7,'glbNodeIndex':310,'wholeStepSolidCount':len(solids),'circularPlanarFaces':rows,'intrinsicMouthMm':[cx,cy,q],'pointClassification':tests,'centerDatumOnOpaquePinNotAVisibilitySample':True,'all72AnnularSamplesOutsideSolidAtMouthAnd19umInside':True,'toleranceMm':1e-6,'reader':'OCP7.8.1.1 exact STEP surfaces and BRepClass3d; source plane axis sign is unoriented unless combined with face orientation. Outward +Z confirmed by solid IN below and OUT above pin/lip.'};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(proof,indent=2)+'\n');print(json.dumps({'solid':7,'intrinsicMouthMm':[cx,cy,q],'centerOnPin':True,'annularPointTests':len(tests)-4,'allAnnularOutside':True}))
if __name__=='__main__':main()
