#!/usr/bin/env python3
"""Bind complete actual M149 scene to its two actual viewerfocus cameras."""
import argparse,copy,hashlib,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--scene',required=True,type=pathlib.Path);p.add_argument('--qa',required=True,type=pathlib.Path);a=p.parse_args();ID='m5stack-module-lora1262-m149';path=a.scene/(ID+'.json');data=json.loads(path.read_text());qa=json.loads(a.qa.read_text());assert data['modelSha256']==qa['modelSha256'];original=data['variants']['original'];data['viewerFocusCameras']={};bindings=[]
for target in['unknown-main','unknown-stamp']:
 record=next(r for r in qa['wholeSceneFocus']if r['target']==target and r['progress']==1);assert record['firstMarkerHits']==21 and len(record['meshWorldMatrices'])==len(original);variant=copy.deepcopy(original)
 for part,matrix in zip(variant,record['meshWorldMatrices']):assert part['id']==matrix['id'];part['matrixWorld']=matrix['matrixWorld']
 data['variants']['viewer-focus-'+target]=variant;data['viewerFocusCameras'][target]=record['camera'];bindings.append(dict(target=target,actualProgress=1,meshCount=len(variant),onlyChanges='ActualwholeviewermatrixWorld transforms; all geometry/material/UV/visibility retainedliteral'))
data['viewerFocusProvenance']=dict(actualQaSha256=hashlib.sha256(a.qa.read_bytes()).hexdigest(),sameModelSha256=data['modelSha256'],bindings=bindings);path.write_text(json.dumps(data,separators=(',',':')));print(json.dumps(dict(modelSha256=data['modelSha256'],focusVariants=2,completeMeshes=len(original))))
