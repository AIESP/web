#!/usr/bin/env python3
"""Independently bound reconstructed female rows against actual native/case CAD."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.gp import gp_Pnt
ap=argparse.ArgumentParser();ap.add_argument('--native-step',type=Path,required=True);ap.add_argument('--family-step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(a.native_step)=='422d076a67d6e15defbad188ef8ca20e167cf3b2b78c476c847f3265a85b4fdc';assert sha(a.family_step)=='cfcff21dcfac16a98d6d72b3b9837bf0a44432e0d19e3f3073574f973c648bed';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);native=cad.shapes(a.native_step);family=cad.shapes(a.family_step);meta=json.loads((r/'female-header-reconstruction.json').read_text());result=[]
for row in meta['rows']:
 b=np.array(row['bodyRawBoundsMm']);b[0,:2]-=1e-5;b[1,:2]+=1e-5;tool=BRepPrimAPI_MakeBox(gp_Pnt(*b[0].tolist()),*(b[1]-b[0]).tolist()).Shape();checked=[]
 for i,s in enumerate(native):
  box=cad.bounds(s)
  if np.any(np.minimum(box[1],b[1])-np.maximum(box[0],b[0])<=1e-7):continue
  v=cad.common(tool,s);checked.append({'nativeComponent':i,'intersectionMm3':v});assert v<1e-6,(row['side'],i,v)
 case=[{'sourceFamilyComponent':i,'intersectionMm3':cad.common(tool,family[i])}for i in[0,5]];assert all(x['intersectionMm3']<1e-6 for x in case);result.append({'side':row['side'],'expandedOuterBoxRawMm':b.tolist(),'sourceNativeCountConsidered':len(native),'candidatePairs':checked,'sourceFamilyCasePairs':case})
(r/'female-header-final-envelope-fit.json').write_text(json.dumps({'sourceNativeStepSha256':sha(a.native_step),'sourceFamilyStepSha256':sha(a.family_step),'profileQuantizationCoveredMm':1e-5,'results':result,'positiveVolumeIntersections':0,'sourceNativeGeometryUnchanged':True,'derivedFamilyQualification':'19frontcase is strict subset of source0;19rear changes onlyrawZ>3.9, above bodytop3.5. 19all mechanical/source proof remains historical, actual20 new-derived pairs checked independently.','unknownSolderTailAndMatingGeometryNotInvented':True},indent=2)+'\n');print('PASS independent expanded envelope x2 ×481 native +2 actual sourcecase;0positive')
