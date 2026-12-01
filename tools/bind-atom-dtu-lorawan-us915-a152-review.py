#!/usr/bin/env python3
"""Bind proven actual public focus matrices to complete exported geometry."""
import argparse,json,copy,pathlib
p=argparse.ArgumentParser();p.add_argument('--scene',type=pathlib.Path,required=True);p.add_argument('--proof',type=pathlib.Path,required=True);a=p.parse_args();s=json.loads(a.scene.read_text());proof=json.loads(a.proof.read_text());assert s['id']==proof['id']=='m5stack-atom-dtu-lorawan-a152-us915';assert s['modelSha256']==proof['modelSha256'];focus=proof['wholeSceneFocus'];records=copy.deepcopy(s['variants']['original']);assert len(records)==len(s['geometry'])==len(focus['meshWorldMatrices'])
for g,r,m in zip(s['geometry'],records,focus['meshWorldMatrices']):
 assert g['id']==r['id']==m['id'] and g['name']==r['name']==m['name'];r['matrixWorld']=m['matrixWorld'];r['visible']=m['visible']
s['variants']['viewer-focus']=records;s['viewerFocusCamera']=focus['camera'];s['viewerFocusProvenance']='Literal complete actual mesh matrices and actual public frameAssembly/createModelFocus camera, orbitYpi/3+inspection1. No hidden/replacement meshes.';a.scene.write_text(json.dumps(s,separators=(',',':'))+'\n')
