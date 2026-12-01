#!/usr/bin/env python3
"""Extract native connector faces and actual DWG pad profiles, without guessing nets."""
import argparse,hashlib,importlib.util,json,math
from pathlib import Path
import numpy as np,ezdxf
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
ap=argparse.ArgumentParser();ap.add_argument('--native-dir',type=Path,required=True);ap.add_argument('--dxf',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;r.mkdir(parents=True,exist_ok=True);spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);assert hashlib.sha256((a.native_dir/'PCB_3D.step').read_bytes()).hexdigest()=='856662804a9a6dcd3829429e7a74b08fc848f2832a14fd5afe6b951e872c5274';parts=cad.shapes(a.native_dir/'PCB_3D.step');rows=[]
for i in[2,74,57,128,1218]:
 e=TopExp_Explorer(parts[i],TopAbs_FACE);j=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());s=BRepAdaptor_Surface(f);prop=GProp_GProps();BRepGProp.SurfaceProperties_s(f,prop);row={'sourceComponent':i,'face':j,'type':str(s.GetType()),'boundsMm':cad.bounds(f).tolist(),'areaMm2':prop.Mass()}
  if 'Plane'in row['type']:
   n=s.Plane().Axis().Direction();p=s.Plane().Location();d=-1 if f.Orientation()==TopAbs_REVERSED else 1;row.update(planePointMm=[p.X(),p.Y(),p.Z()],normal=[n.X()*d,n.Y()*d,n.Z()*d])
  if 'Cylinder'in row['type']:
   c=s.Cylinder();p=c.Location();n=c.Axis().Direction();row.update(axisPointMm=[p.X(),p.Y(),p.Z()],axisNormal=[n.X(),n.Y(),n.Z()],radiusMm=c.Radius())
  rows.append(row);j+=1;e.Next()
selected={(2,35),(74,35),(1218,75),(57,4),(57,9),(128,35)};samples=[]
for index,faceid in sorted(selected):
 e=TopExp_Explorer(parts[index],TopAbs_FACE);j=0
 while e.More():
  if j==faceid:
   f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());mesh=cad.array(f);assert len(mesh);centroids=mesh.reshape(-1,3,6)[:,:,:3].mean(1);normal=next(x['normal']for x in rows if x['sourceComponent']==index and x['face']==faceid);samples.append({'sourceComponent':index,'face':faceid,'normalRaw':normal,'triangleCentroidRawMm':centroids.tolist()});break
  e.Next();j+=1
(r/'source-mouth-samples.json').write_text(json.dumps(samples,indent=2)+'\n')
(r/'native-connector-faces.json').write_text(json.dumps(rows,indent=2)+'\n');drawing=ezdxf.readfile(a.dxf);assert drawing.units==4;model=drawing.modelspace();profiles=[]
for name in['HDR1X12_77','HDR1X12_78']:
 e=next(x for x in model.query('INSERT')if x.dxf.name==name);pads=[h for h in e.virtual_entities()if h.dxftype()=='HATCH'and h.dxf.layer=='MultiLayer'];assert len(pads)==12
 for h in pads:
  assert len(h.paths)==1;edges=h.paths[0].edges
  if len(edges)==1 and type(edges[0]).__name__=='ArcEdge':
   edge=edges[0];cx,cy=edge.center;radius=edge.radius;points=[[cx+radius*math.cos(t),cy+radius*math.sin(t)]for t in np.linspace(0,2*math.pi,97)[:-1]];shape='circle'
  else:
   assert len(edges)==4 and all(type(x).__name__=='LineEdge'for x in edges);points=[list(x.start)for x in edges];cx,cy=np.mean(points,axis=0);radius=None;shape='square-pad1'
  profiles.append({'block':name,'shape':shape,'sourceCenterMm':[float(cx),float(cy)],'sourceOuterRadiusMm':radius,'sourceOutlineMm':points,'sourceLayer':'MultiLayer','drillRadiusMm':.45,'sourceId':'amoled-lite-board-dwg'})
profiles.sort(key=lambda p:(p['sourceCenterMm'][0],p['sourceCenterMm'][1]));(r/'dwg-pad-profiles.json').write_text(json.dumps({'units':'mm','libredwgInputDxfSha256':hashlib.sha256(a.dxf.read_bytes()).hexdigest(),'pads':profiles,'electricalPinOrderCertified':False,'copperThicknessKnown':False,'sourceVersion':'Silkscreen V1.0; exact stock photograph/native revision association still qualified'},indent=2)+'\n');print('Extracted 5 source connector solids faces and24 source DWG pad footprints; no net order guessed')
