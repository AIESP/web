#!/usr/bin/env python3
"""Bind actual complete-scene focus matrices/camera; never filters mesh geometry."""
import argparse,hashlib,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--scene',type=pathlib.Path,required=True);p.add_argument('--actual',type=pathlib.Path,required=True);a=p.parse_args()
s=json.loads(a.scene.read_text());r=json.loads(a.actual.read_text());assert s['modelSha256']==r['modelSha256'] and len(s['geometry'])==106
f=r['wholeSceneUnknownFocus'][0]['states'][-1];assert f['progress']==1 and f['firstMarkerHits']==21 and f['cameraOutsideEveryMeshAABB']
m={x['name']:x['matrixWorld']for x in f['meshWorldMatrices']};assert len(m)==106 and set(m)=={x['name']for x in s['variants']['original']}
s['variants']['viewer-focus']=[dict(x,matrixWorld=m[x['name']])for x in s['variants']['original']];s['viewerFocusCamera']=f['camera'];s['viewerFocusProvenance']={'actualThreeReceipt':'actual-three.json','actualThreeReceiptSha256':hashlib.sha256(a.actual.read_bytes()).hexdigest(),'actualMethod':'Actual frameAssembly camera/whole106geometry retained; all21 UNKNOWN first-marker hits, no hiding/filtered geometry.'}
a.scene.write_text(json.dumps(s,separators=(',',':')))
