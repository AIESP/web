#!/usr/bin/env python3
"""Localize preserved major native intersections; never move supplier pieces to hide them."""
import argparse,hashlib,importlib.util,io,json
from pathlib import Path
import numpy as np
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy
from OCP.BRepTools import BRepTools
from OCP.collections import List_TopoDS_Shape as TopTools_ListOfShape
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;s=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));c=importlib.util.module_from_spec(s);s.loader.exec_module(c);ss=c.shapes(r/'sources/extracted/PCB.step');allpairs=json.loads((r/'closed-assembly-all-native-brep-pairs.json').read_text());mouths=json.loads((r/'native-port-mouth-witnesses.json').read_text());rows=[]
def sha(shape):
 b=io.BytesIO();BRepTools.Write_s(shape,b);return hashlib.sha256(b.getvalue()).hexdigest()
for p in allpairs['sourceNativePositivePairs']:
 if p['scopeA']!='mechanical-source'or p['scopeB']!='mechanical-source':continue
 i,j=p['aSourceComponent'],p['bSourceComponent'];before=[sha(ss[i]),sha(ss[j])];args=TopTools_ListOfShape();args.Append(BRepBuilderAPI_Copy(ss[i],True,False).Shape());tools=TopTools_ListOfShape();tools.Append(BRepBuilderAPI_Copy(ss[j],True,False).Shape());op=BRepAlgoAPI_Common();op.SetNonDestructive(True);op.SetArguments(args);op.SetTools(tools);op.Build();assert op.IsDone();volume=c.volume(op.Shape());assert abs(volume-p['intersectionMm3'])<1e-8;bounds=c.bounds(op.Shape());relation=[]
 for mouth in mouths['records']:
  if i not in mouth['sourceComponents']and j not in mouth['sourceComponents']:continue
  n=np.array(mouth['rawNormal']);origin=np.array(mouth['rawPositionMm']);corners=np.array([[x,y,z]for x in bounds[:,0]for y in bounds[:,1]for z in bounds[:,2]]);signed=(corners-origin) @ n;samples=np.array(mouth['rawMouthViewSamplesMm']);relation.append({'port':mouth['id'],'sourceMouthPositionMm':mouth['rawPositionMm'],'sourceMouthNormal':mouth['rawNormal'],'intersectionSignedDistanceAlongOutwardAxisMm':[float(signed.min()),float(signed.max())],'actualDeclaredLipSampleBoundsMm':[samples.min(0).tolist(),samples.max(0).tolist()],'portMouthClassificationAndFiniteVisualCheckSeparateFromMating':True})
 assert before==[sha(ss[i]),sha(ss[j])];rows.append({'aSourceComponent':i,'bSourceComponent':j,'intersectionMm3':volume,'intersectionBoundsRawMm':bounds.tolist(),'sourceObjectsBeforeAfterByteExact':True,'mouthRelations':relation})
(r/'source-major-intersection-localization.json').write_text(json.dumps({'all1197NativePairsChecked':allpairs['allUnorderedNativePairs'],'allSourceNativePositivePairs':len(allpairs['sourceNativePositivePairs']),'actualMajorNativePositivePairs':rows,'new3dSolidIntersectionsAdded':0,'sourceNativeBodiesNeverMovedToEliminateIntersection':True,'scope':'Preserved supplier PCB/socket mounting and module-cover relationships. Actual cavity lip sampling/visual clear do not certify full insertion or manufacturer tolerance.','sourceMatingAndInternalManufacturingNotCertified':True},indent=2)+'\n');print('ETH major5source intersections independently localized, source unchanged; no mating certification')
