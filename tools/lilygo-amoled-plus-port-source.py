#!/usr/bin/env python3
"""Inspect actual Plus port CAD faces and DXF footprints without invented pin1."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np,ezdxf
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
ap=argparse.ArgumentParser();ap.add_argument('--native-step',type=Path,required=True);ap.add_argument('--dxf',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;r.mkdir(parents=True,exist_ok=True);assert hashlib.sha256(a.native_step.read_bytes()).hexdigest()=='422d076a67d6e15defbad188ef8ca20e167cf3b2b78c476c847f3265a85b4fdc';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);parts=cad.shapes(a.native_step);rows=[]
for i in[0,1,24,25,292,293,296,330,331,446]:
 e=TopExp_Explorer(parts[i],TopAbs_FACE);j=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());s=BRepAdaptor_Surface(f);prop=GProp_GProps();BRepGProp.SurfaceProperties_s(f,prop);row={'sourceComponent':i,'face':j,'type':str(s.GetType()),'boundsRawMm':cad.bounds(f).tolist(),'areaMm2':prop.Mass()}
  if 'Plane'in row['type']:
   n=s.Plane().Axis().Direction();p=s.Plane().Location();sign=-1 if f.Orientation()==TopAbs_REVERSED else 1;row.update(planePointRawMm=[p.X(),p.Y(),p.Z()],normalRaw=[sign*n.X(),sign*n.Y(),sign*n.Z()])
  if 'Cylinder'in row['type']:
   c=s.Cylinder();p=c.Location();n=c.Axis().Direction();row.update(axisPointRawMm=[p.X(),p.Y(),p.Z()],axisNormalRaw=[n.X(),n.Y(),n.Z()],radiusMm=c.Radius())
  rows.append(row);j+=1;e.Next()
(r/'native-port-faces.json').write_text(json.dumps(rows,indent=2)+'\n');hits=[{'sourceHolderPart':i,'referenceCardBodyPart':42,'intersectionMm3':cad.common(parts[i],parts[42])}for i in[24,25]];(r/'native-reference-card-fit.json').write_text(json.dumps({'sourceId':'amoled-plus-native-cad','physicalStockCardInsertionUnknown':True,'referenceCardOnlyNotElectricalMatingCertification':True,'cardRawBoundsMm':cad.bounds(parts[42]).tolist(),'nativeCardBodyVsHolder':hits,'photoRoofInspectionSlots':6,'sourceRoofSlotsRequireIndependentFaceReview':True},indent=2)+'\n');doc=ezdxf.readfile(a.dxf);assert doc.units==4;blocks=[]
for x in doc.modelspace().query('INSERT'):
 name=x.dxf.name
 if any(k in name.upper()for k in['HDR','FPC','JST','TYPE','USB','SD','IPEX','CONN']):
  virtual=list(x.virtual_entities());blocks.append({'name':name,'insertMm':list(x.dxf.insert),'rotationDeg':x.dxf.rotation,'entityTypes':{t:sum(e.dxftype()==t for e in virtual)for t in sorted({e.dxftype()for e in virtual})},'layers':sorted({e.dxf.layer for e in virtual})})
(r/'dxf-interface-footprints.json').write_text(json.dumps({'sourceId':'amoled-plus-dxf','dxfSha256':hashlib.sha256(a.dxf.read_bytes()).hexdigest(),'units':'mm','candidateBlocks':blocks,'pin1AndNetOrderNotYetCertified':True},indent=2)+'\n');print('SOURCE',len(rows),'native faces',len(blocks),'DXF blocks, card fit',hits,flush=True)
