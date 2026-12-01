#!/usr/bin/env python3
"""Attach only actual public focus/camera matrices to unchanged complete loader export."""
import argparse,pathlib,json,hashlib
p=argparse.ArgumentParser();p.add_argument('--scene',type=pathlib.Path,required=True);p.add_argument('--probe',type=pathlib.Path,required=True);a=p.parse_args();path=a.scene/'m5stack-base15-v11-k025-b.json';s=json.loads(path.read_text());r=json.loads(a.probe.read_text());assert s['modelSha256']==r['modelSha256'];byname={x['name']:x for x in r['wholeSceneFocus']['meshWorldMatrices']};assert len(byname)==len(s['geometry']);s['viewerFocusCamera']=r['wholeSceneFocus']['camera'];s['viewerFocusProvenance']=dict(method='Actual public createModelFocus/frameAssembly, complete kit with no hidden meshes.',modelSha256=r['modelSha256'],receiptSha256=hashlib.sha256(a.probe.read_bytes()).hexdigest());rows=[]
for original in s['variants']['original']:
 record=dict(original);record['matrixWorld']=byname[record['name']]['matrixWorld'];record['visible']=byname[record['name']]['visible'];assert record['visible'];rows.append(record)
s['variants']['viewer-focus']=rows;path.write_text(json.dumps(s,separators=(',',':')));print(json.dumps(dict(modelSha256=s['modelSha256'],completeMeshes=len(rows),originalAndExpandedGeometryUnchanged=True)))
