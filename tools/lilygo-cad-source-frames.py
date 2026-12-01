#!/usr/bin/env python3
"""Extract source CAD face bounds/axes independently of delivered triangle buffers."""
import argparse,gzip,hashlib,json
from pathlib import Path
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.IFSelect import IFSelect_RetDone
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_FACE
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--product',required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--scratch',type=Path,required=True);args=ap.parse_args();r=args.source_root/'web/platform/assets'/args.product;m=json.loads((r/'model.json').read_text());src=next(x for x in m['artifacts']if x.endswith(('.stp','.step','.stp.gz','.step.gz')));p=r/src;raw=p.read_bytes();assert hashlib.sha256(raw).hexdigest()==m['artifacts'][src]
 if src.endswith('.gz'):args.scratch.mkdir(parents=True,exist_ok=True);p=args.scratch/(args.product+'.step');p.write_bytes(gzip.decompress(raw))
 reader=STEPControl_Reader();assert reader.ReadFile(str(p))==IFSelect_RetDone;reader.TransferRoots();exp=TopExp_Explorer(reader.OneShape(),TopAbs_SOLID);rows=[];i=0;tx=np.array(m['sourceTransform']['matrixRows'])
 while exp.More():
  faces=TopExp_Explorer(exp.Current(),TopAbs_FACE);j=0
  while faces.More():
   face=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(faces.Current());surface=BRepAdaptor_Surface(face);box=Bnd_Box();BRepBndLib.Add_s(face,box);bounds=np.array([[p.X(),p.Y(),p.Z()]for p in[box.CornerMin(),box.CornerMax()]]);pts=np.array([[x,y,z,1]for x in bounds[:,0]for y in bounds[:,1]for z in bounds[:,2]]) @ tx.T;row={'solid':i,'face':j,'type':str(surface.GetType()),'boundsMm':np.round([pts[:,:3].min(0),pts[:,:3].max(0)],6).tolist()}
   if 'Plane' in row['type']:
    d=surface.Plane().Axis().Direction();point=surface.Plane().Location();row['planePointMm']=np.round((tx @ np.array([point.X(),point.Y(),point.Z(),1]))[:3],8).tolist();row['normal']=np.round(tx[:3,:3] @ np.array([d.X(),d.Y(),d.Z()]),8).tolist()
   if 'Cylinder' in row['type']:
    cyl=surface.Cylinder();p=cyl.Location();d=cyl.Axis().Direction();row.update(radiusMm=cyl.Radius(),axisPointMm=(tx @ np.array([p.X(),p.Y(),p.Z(),1]))[:3].tolist(),axisDirection=np.round(tx[:3,:3] @ np.array([d.X(),d.Y(),d.Z()]),8).tolist())
   rows.append(row);faces.Next();j+=1
  exp.Next();i+=1
 result={'productId':args.product,'sourceFile':src,'sourceFileSha256':hashlib.sha256(raw).hexdigest(),'sourceMatrix':tx.tolist(),'numericToleranceMm':1e-5,'faces':rows};args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(result,indent=2)+'\n');print(args.product,len(rows),'source faces')
if __name__=='__main__':main()
