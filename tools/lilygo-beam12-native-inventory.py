#!/usr/bin/env python3
"""Inventory actual V1X STEP without promoting its V1.1 assembly to V1.2."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepCheck import BRepCheck_Analyzer
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;a.cache_dir.mkdir(parents=True,exist_ok=True);spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);path=r/'sources/T-Beam-V1X-PCB.stp';assert hashlib.sha256(path.read_bytes()).hexdigest()=='da18644e4bffa4a80f1c778dbd277fbdbbc553b4435f5d28beb2b5cdd1cbce4a';ss=cad.shapes(path);parts=[];arrays={}
for i,s in enumerate(ss):
 v=cad.array(s);arrays[str(i)]=v;parts.append({'index':i,'boundsRawMm':cad.bounds(s).tolist(),'volumeMm3':cad.volume(s),'isValid':BRepCheck_Analyzer(s).IsValid(),'triangles':len(v)//3,'notYetQualifiedForV12':True})
cache=a.cache_dir/'beam-v1x-native.npz';np.savez_compressed(cache,**arrays);record={'manufacturerStepSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'actualProductName':'T22_GPS_V1-1-PCB','completeSuppliedBodies':len(parts),'cacheFile':cache.name,'cacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest(),'cacheBytes':cache.stat().st_size,'parts':parts,'fullV12AssemblyNotClaimed':True,'originalPartFunctionsAndVisibleV12CorroborationPending':True};(r/'native-v1x-inventory.json').write_text(json.dumps(record,indent=2)+'\n');print(json.dumps(record,indent=2))
