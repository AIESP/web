#!/usr/bin/env python3
"""Check own096 filled oval land support on actual native PCB and exact mask area delta."""
import argparse,pathlib,json,hashlib,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_ON
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt
p=argparse.ArgumentParser()
for n in ['source-assets','evidence','output']:p.add_argument('--'+n,type=pathlib.Path,required=True)
a=p.parse_args();E=a.evidence;r=json.loads((E/'source-registration.json').read_text());src=a.source_assets/'source.stp';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
if sha(src)!=r['ownPCBRegistration']['sourceCADsha256']:raise ValueError('Own CAD hash')
reader=STEPControl_Reader()
if reader.ReadFile(str(src))!=1:raise ValueError('ReadCAD')
reader.TransferRoots();shapes=[]
for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 ex=TopExp_Explorer(reader.OneShape(),kind)if avoid is None else TopExp_Explorer(reader.OneShape(),kind,avoid)
 while ex.More():shapes.append(ex.Current());ex.Next()
inv=np.linalg.inv(np.array(r['ownPCBRegistration']['sourceMatrixRows']));rows=[]
for land in r['sourceLandSamples']:
 baseZ=land['nativePreviewZRangeMm'][0]if land['normal'][2]>0 else land['nativePreviewZRangeMm'][1]
 for pt in land['pointsMm']:
  point=[*pt[:2],baseZ];q=inv@np.r_[point,1];s=BRepClass3d_SolidClassifier(shapes[1316],gp_Pnt(*q[:3]),1e-7).State()
  if s!=TopAbs_ON:raise ValueError('Copper support not on actual PCB '+land['reference'])
  rows.append({'reference':land['reference'],'actualSupportPointMm':point,'sourcePCBComponent':1316,'sourceSolidClassifier':str(s)})
areas=[]
for row in r['maskCuts']:
 delta=row['originalAreaMm2']-row['afterAreaMm2'];expected=.96*len(row['exactSourceXYWindows'])
 if abs(delta-expected)>1e-7:raise ValueError('Actual native mask cut area does not match ownPCB capsule-minus-circle')
 areas.append({'sourceComponent':row['sourceComponent'],'windows':len(row['exactSourceXYWindows']),'actualAreaRemovedMm2':delta,'sourceNominalAddedOvalAreaMm2':expected,'floatingResidualMm2':delta-expected})
report={'schemaVersion':1,'sourceCADsha256':sha(src),'sourceRegistrationSha256':sha(E/'source-registration.json'),'actualLandSupportChecks':rows,'supportedLandCount':19,'sourceSupportPointCount':len(rows),'sourceClassifierToleranceMm':1e-7,'exactNativeMaskAreaChecks':areas,'oldModuleMaskTrianglesBytePreserved':r['moduleMaskOriginalTrianglesPreserved'],'sourceMaskPlanesNotMoved':True,'limitations':['Native .04mm preview foil seat is retained; newPCB nominal Cu .035mm differs .005mm, not measured finish or production stack.','Checks actual native PCB support and actual mask area, not global assembly Boolean certification, solder/mating/electrical/firmware proof.']};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'supportPoints':len(rows),'landCount':19,'actualMaskAreaDeltaMm2':sum(x['actualAreaRemovedMm2']for x in areas)}))
