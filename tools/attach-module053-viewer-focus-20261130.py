#!/usr/bin/env python3
"""Attach literalactualpublicviewer whole-scene camera/matrices toactualexport."""
from pathlib import Path
import argparse,json,hashlib
p=argparse.ArgumentParser();p.add_argument('--scene',type=Path,required=True);p.add_argument('--actual-three',type=Path,required=True);a=p.parse_args();s=json.loads(a.scene.read_text());q=json.loads(a.actual_three.read_text());assert s['modelSha256']==q['modelSha256'];f=q['wholeSceneViewerFocus'][-1];assert f['progress']==1 and f['firstMarkerHits']==f['samples']==21;rows=f['meshWorldMatrices'];base=s['variants']['original'];assert len(rows)==len(base)==len(s['geometry']);focus=[]
for old,actual in zip(base,rows):
 assert old['id']==actual['id'];assert old['name']==actual['name']or(actual['name']==''and old['name'].startswith('pcb-'));assert old['visible']==actual['visible'];assert len(actual['matrixWorld'])==16;focus.append(dict(old,matrixWorld=actual['matrixWorld']))
s['variants']['viewer-focus']=focus;s['viewerFocusCamera']=f['camera'];s['viewerFocusProvenance']=dict(method='LiteralcurrentactualThree complete meshworldmatrices/publicviewer camera; progress1/orbitYpi/UNKNOWN. No meshhidden/replaced/removed; IDs/order/materials/geometry unchanged. Exporterparentname forunnamedPCBbody preserved.',actualThreeSha256=hashlib.sha256(a.actual_three.read_bytes()).hexdigest(),meshCount=len(rows),markerHits=21);a.scene.write_text(json.dumps(s,separators=(',',':')));print(json.dumps(dict(id=s['id'],modelSha256=s['modelSha256'],literalViewerMeshes=len(rows))))
