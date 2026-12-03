#!/usr/bin/env python3
import argparse,gzip,hashlib,importlib.util,json,tempfile
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED,TopAbs_WIRE,TopAbs_EDGE
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface,BRepAdaptor_Curve
from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Circle
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--builder',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();sp=importlib.util.spec_from_file_location('builder',a.builder);builder=importlib.util.module_from_spec(sp);sp.loader.exec_module(builder);results=[]
for id,expected,indices in [('waveshare-esp32-s3-lcd-2-8c','611169389721dd9307f8a09a97776b3d42ba50b082bf7123e1d00dd2f8831c50',[43,44,288,298,319,320,341,484,485,486,487,488,489,490,491,499,500]),('waveshare-esp32-s3-touch-lcd-2-8c','3d88c5bfc6dfc80ff1b8a4cd53739ee39eaa9a9e5d86f7f358422042997e0438',[42,43,287,297,318,319,340,483,484,485,486,487,488,490,491,496,497])]:
 root=a.source_root/id;mb=(root/'model.json').read_bytes();assert hashlib.sha256(mb).hexdigest()==expected;m=json.loads(mb);raw=gzip.decompress((root/'source.stp.gz').read_bytes());cadsha=hashlib.sha256(raw).hexdigest();source=next(s for s in m['provenance']['sources']if s['id']=='official-cad');assert cadsha==source['sha256'];M=np.array(m['sourceTransform']['matrixRows']);R=M[:3,:3];assert np.allclose(R.T @ R,np.eye(3))and np.isclose(np.linalg.det(R),1);parts=[]
 with tempfile.TemporaryDirectory(prefix='waveshare-28c-native-cad-')as td:
  step=Path(td)/'source.step';step.write_bytes(raw);shapes=builder.topology(step)
  for index in indices:
   shape=shapes[index];bbox=builder.bounds(shape);corners=np.array([[x,y,z]for x in bbox[:,0]for y in bbox[:,1]for z in bbox[:,2]]);world=corners @ R.T+M[:3,3];explorer=TopExp_Explorer(shape,TopAbs_FACE);i=0;faces=[]
   while explorer.More():
    face=TopoDS.Face_s(explorer.Current());surface=BRepAdaptor_Surface(face)
    if surface.GetType()==GeomAbs_Plane:
     plane=surface.Plane();axis=plane.Axis().Direction();normal=R @ (np.array([axis.X(),axis.Y(),axis.Z()])*(-1 if face.Orientation()==TopAbs_REVERSED else 1));p=R @ np.array([plane.Location().X(),plane.Location().Y(),plane.Location().Z()])+M[:3,3];prop=GProp_GProps();BRepGProp.SurfaceProperties_s(face,prop);nwire=0;ws=TopExp_Explorer(face,TopAbs_WIRE)
     while ws.More():nwire+=1;ws.Next()
     circle=[];es=TopExp_Explorer(face,TopAbs_EDGE)
     while es.More():
      edge=TopoDS.Edge_s(es.Current());curve=BRepAdaptor_Curve(edge)
      if curve.GetType()==GeomAbs_Circle:
       c=curve.Circle();loc=c.Location();circle.append({'radiusMm':c.Radius(),'centerWorldMm':(R @ np.array([loc.X(),loc.Y(),loc.Z()])+M[:3,3]).tolist()})
      es.Next()
     cm=prop.CentreOfMass();faces.append({'centroidWorldMm':(R @ np.array([cm.X(),cm.Y(),cm.Z()])+M[:3,3]).tolist(),'face':i,'normalWorld':normal.tolist(),'pointWorldMm':p.tolist(),'supportMm':float(normal @ p),'areaMm2':prop.Mass(),'wireCount':nwire,'circles':circle})
    i+=1;explorer.Next()
   part=next((p for p in m['parts']if p.get('sourceComponent')==index or index in p.get('sourceComponents',[])),None);parts.append({'sourceComponent':index,'renderParentPart':part['name']if part else None,'sourceName':part.get('sourceName')if part else None,'sourceCadBoundsMm':bbox.tolist(),'transformedConservativeBoundsMm':[world.min(0).tolist(),world.max(0).tolist()],'renderBoundsMm':part.get('boundsMm')if part else None,'faces':faces})
 result={'id':id,'modelBeforeSha256':expected,'cadRawSha256':cadsha,'cadSourceRecord':source,'nativeTopologyCount':len(shapes),'properSourceTransform':M.tolist(),'screenBefore':m['presentation']['screen'],'parts':parts,'scope':'Native source topology/planar faces only; not production photo pose, pin order, physical mouth selection, visibility or fullSKU acceptance.'};results.append(result);print(id,'topologies',len(shapes),'candidateParts',len(parts),flush=True)
a.output.write_text(json.dumps({'models':results},ensure_ascii=False,indent=2)+'\n')
