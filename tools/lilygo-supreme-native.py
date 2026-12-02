#!/usr/bin/env python3
"""Inventory/export manufacturer Supreme bracket with its original mm coordinates."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepCheck import BRepCheck_Analyzer
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;a.cache_dir.mkdir(parents=True,exist_ok=True);spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);member=next(q for q in json.loads((r/'source-archive-members.json').read_text())if q['container']=='T-Beam-Supreme-Bracket.zip');path=r/'sources'/member['file'];assert hashlib.sha256(path.read_bytes()).hexdigest()==member['sha256'];shapes=cad.shapes(path);records=[];cache={}
for i,s in enumerate(shapes):
 v=cad.array(s);cache[str(i)]=v;faces=[];e=TopExp_Explorer(s,TopAbs_FACE);j=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());surface=BRepAdaptor_Surface(f);q={'index':j,'type':str(surface.GetType()),'boundsMm':cad.bounds(f).tolist()};sign=-1 if f.Orientation()==TopAbs_REVERSED else 1
  if'Plane'in q['type']:
   p=surface.Plane().Location();n=surface.Plane().Axis().Direction();q.update(pointMm=[p.X(),p.Y(),p.Z()],normal=[sign*n.X(),sign*n.Y(),sign*n.Z()])
  if'Cylinder'in q['type']:
   c=surface.Cylinder();p=c.Location();n=c.Axis().Direction();q.update(radiusMm=c.Radius(),axisPointMm=[p.X(),p.Y(),p.Z()],axisDirection=[n.X(),n.Y(),n.Z()])
  faces.append(q);j+=1;e.Next()
 records.append({'sourceEntity':i,'boundsMm':cad.bounds(s).tolist(),'volumeMm3':cad.volume(s),'nativeBrepValid':BRepCheck_Analyzer(s).IsValid(),'triangles':len(v)//3,'faces':faces})
cachepath=a.cache_dir/'supreme-bracket-native.npz';np.savez_compressed(cachepath,**cache);record={'sourceMember':member,'nativeEntityCount':len(records),'parts':records,'cacheFile':cachepath.name,'cacheSha256':hashlib.sha256(cachepath.read_bytes()).hexdigest(),'allOriginalNativePositionsAndNormalsUnchanged':True,'sourceUnit':'mm','photographedAssemblyRegistrationPending':True};(r/'native-bracket-inventory.json').write_text(json.dumps(record,indent=2)+'\n');print('Supreme native bracket',[(q['sourceEntity'],q['boundsMm'],q['triangles'])for q in records],flush=True)
