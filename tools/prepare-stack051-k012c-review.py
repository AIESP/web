#!/usr/bin/env python3
"""Bind complete actual scene to the four actual viewer focus transforms."""
import argparse,copy,hashlib,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--scene',type=pathlib.Path,required=True);p.add_argument('--qa',type=pathlib.Path,required=True);a=p.parse_args();ID='m5stack-base-lan-poe-v12-k012-c';path=a.scene/(ID+'.json');data=json.loads(path.read_text());qa=json.loads(a.qa.read_text());assert data['modelSha256']==qa['modelSha256'];assembled=data['variants']['original'];data['viewerFocusCameras']={};bindings=[]
for target in['unknown','can-unknown','rs485-unknown','rs232-unknown']:
 record=next(r for r in qa['wholeSceneFocus']if r['target']==target and r['progress']==1);assert record['firstMarkerHits']==21;assert len(record['meshWorldMatrices'])==len(assembled);variant=copy.deepcopy(assembled)
 for i,(part,matrix)in enumerate(zip(variant,record['meshWorldMatrices'])):
  assert part['id']==matrix['id']==f'mesh-{i}';assert matrix['name']==part['name']or matrix['name']==''and part['name']in['pcb-main','adapter-can-pcb','adapter-rs485-pcb','adapter-rs232-pcb'];assert matrix['visible']==part['visible'];part['matrixWorld']=matrix['matrixWorld']
 data['variants']['viewer-focus-'+target]=variant;data['viewerFocusCameras'][target]=record['camera'];bindings.append(dict(target=target,actualQaProgress=1,meshCount=len(variant),allGeometryMaterialsUVsLiteralUnchanged=True,changedOnly='Actual matrixWorld from actual inspection and worldYpi, no hidden/suppressed geometry.'))
data['viewerFocusProvenance']=dict(actualQaSha256=hashlib.sha256(a.qa.read_bytes()).hexdigest(),sameModelSha256=data['modelSha256'],bindings=bindings);path.write_text(json.dumps(data,separators=(',',':')));print(json.dumps(dict(modelSha256=data['modelSha256'],wholeFocusVariants=len(bindings),meshes=len(assembled))))
