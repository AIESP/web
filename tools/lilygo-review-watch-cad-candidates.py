#!/usr/bin/env python3
"""Reproduce the independently examined K254 candidate face coordinates (not adopted)."""
import sys,json,hashlib,argparse,numpy as np
from pathlib import Path
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);args=ap.parse_args();r=args.evidence_root;p=r/'sources/t-watch-s3-BackCover.stp';reader=STEPControl_Reader();reader.ReadFile(str(p));reader.TransferRoots();exp=TopExp_Explorer(reader.OneShape(),TopAbs_FACE);rows=[];tx=np.array([[0,0,-1,0],[-1,0,0,0],[0,1,0,-6.5],[0,0,0,1.]])
while exp.More():
 f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(exp.Current());s=BRepAdaptor_Surface(f);b=Bnd_Box();BRepBndLib.Add_s(f,b);lo,hi=b.CornerMin(),b.CornerMax();a=np.array([[x,y,z,1]for x in[lo.X(),hi.X()]for y in[lo.Y(),hi.Y()]for z in[lo.Z(),hi.Z()]]) @ tx.T;row={'face':len(rows),'type':str(s.GetType()),'boundsMm':np.round([a[:,:3].min(0),a[:,:3].max(0)],6).tolist()}
 if 'Plane'in row['type']:
  d=s.Plane().Axis().Direction();row['normal']=np.round(tx[:3,:3] @ [d.X(),d.Y(),d.Z()],8).tolist()
 if 'Cylinder'in row['type']:
  c=s.Cylinder();loc=c.Location();d=c.Axis().Direction();row.update(radiusMm=c.Radius(),axisPointMm=(tx @ [loc.X(),loc.Y(),loc.Z(),1])[:3].tolist(),axisDirection=(tx[:3,:3] @ [d.X(),d.Y(),d.Z()]).tolist())
 rows.append(row);exp.Next()
(r/'source-faces-k254.json').write_text(json.dumps({'sourceFile':p.name,'sourceFileSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'sourceMatrix':tx.tolist(),'adopted':False,'notes':'Candidate source review only; no S3 revision/complete exterior match established, no native geometry transplanted.','faces':rows},indent=2)+'\n')
print('Recorded',len(rows),'candidate source faces; candidate not adopted.')
