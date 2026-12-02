#!/usr/bin/env python3
"""Inventory three exact-SKU native board/shell supplies before any assembly fit."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepCheck import BRepCheck_Analyzer
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def load(name,file):
 spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
cad=load('cad','lilygo-amoled-lite-native.py');style=load('style','lilygo-native-step-styles.py');receipts={q['id']:q for q in json.loads((r/'sources/receipts.json').read_text())};members={q['derivedMember']:q for q in json.loads((r/'source-archive-members.json').read_text())};records=[]
for name,id in[('H685-PCB-3D.stp','long-stage23-board-cad'),('T-Display-S3-Long-Shell.stp','long-stage23-shell-cad'),('master-shell.stp','long-stage23-master-shell-cad')]:
 path=r/'sources'/name;source=members[name]if name in members else receipts[id];assert sha(path)==source['sha256'];shapes=cad.shapes(path);styles=style.read_step_styles(path);assert len(shapes)==len(styles);rows=[]
 for i,(s,q)in enumerate(zip(shapes,styles)):
  b=cad.bounds(s);assert np.allclose(b,q['exactBoundsMm'],atol=1e-5);rows.append({'sourceComponent':i,'sourceName':q['sourceName'],'topology':q['stepTopology'],'colorHint':q['color'],'boundsRawMm':b.tolist(),'nativeBrepValid':BRepCheck_Analyzer(s).IsValid(),'volumeMm3':cad.volume(s)})
 record={'file':name,'sourceId':id,'sha256':sha(path),'bytes':path.stat().st_size,'sourceNativeEntities':len(rows),'allBoundsRawMm':[np.min([q['boundsRawMm'][0]for q in rows],axis=0).tolist(),np.max([q['boundsRawMm'][1]for q in rows],axis=0).tolist()],'invalidSourceEntityIndices':[q['sourceComponent']for q in rows if not q['nativeBrepValid']],'parts':rows,'assemblyLayoutOrVariantNotYetQualified':True,'unitOrFrameNotAltered':True};records.append(record);(r/(name+'-styles.json')).write_text(json.dumps(styles,indent=2)+'\n');(r/'native-source-inventory.json').write_text(json.dumps({'supplies':records,'nativeGeometryUnchanged':True,'photographedVariantAssemblyQualificationPending':True},indent=2)+'\n');print('NATIVE',name,len(rows),'bounds',record['allBoundsRawMm'],'invalid',len(record['invalidSourceEntityIndices']),flush=True)
