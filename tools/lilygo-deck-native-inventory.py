#!/usr/bin/env python3
"""Inventory every original T-Deck STEP body before assigning screen/port identities."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepCheck import BRepCheck_Analyzer
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;a.cache_dir.mkdir(parents=True,exist_ok=True);spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);source=r/'sources/T-Deck-PCB-3D.stp';assert hashlib.sha256(source.read_bytes()).hexdigest()=='61108aa6f0ee1b3eab495d5d61402a87711988e41a69ba79eead6ba494053e2d';ss=cad.shapes(source);records=[];arrays={};T=np.array([-137.324,-116.30755,-.5])
for i,s in enumerate(ss):
 v=cad.array(s);arrays[str(i)]=v;records.append({'sourceBody':i,'rawBoundsMm':cad.bounds(s).tolist(),'assemblyBoundsMm':(cad.bounds(s)+T).tolist(),'volumeMm3':cad.volume(s),'validBrep':BRepCheck_Analyzer(s).IsValid(),'triangles':len(v)//3,'sourceFunctionAndReferencePhotoQualificationPending':True})
cache=a.cache_dir/'original-deck-native.npz';np.savez_compressed(cache,**arrays);out={'sourceId':'source-970ec816affc','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'cacheFile':cache.name,'cacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest(),'sourceToOriginalAssemblyMatrixRows':[[1,0,0,-137.324],[0,1,0,-116.30755],[0,0,1,-.5],[0,0,0,1]],'allNativeBodies':len(records),'parts':records,'actualSourceAssemblyAndPortMouthsNotYetCertified':True};(r/'original-native-inventory.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out,indent=2))
