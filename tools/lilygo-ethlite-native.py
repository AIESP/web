#!/usr/bin/env python3
"""Export every exact-S3 native source entity without scale or geometry edits."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepCheck import BRepCheck_Analyzer
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;a.cache_dir.mkdir(parents=True,exist_ok=True);p=r/'sources/extracted/PCB.step';assert hashlib.sha256(p.read_bytes()).hexdigest()=='2a6a3bd0e957530e06d41b9e635c215f14b0d49c250b6938e12878d109913189'
def load(name,file):
 s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file));m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
cad=load('cad','lilygo-amoled-lite-native.py');styles=load('styles','lilygo-native-step-styles.py').read_step_styles(p);ss=cad.shapes(p);assert len(ss)==len(styles)==1218;cache={};rows=[]
for i,s in enumerate(ss):
 v=cad.array(s);tri=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1);valid=(area>2e-12)&(np.linalg.norm(tri[:,0,3:],axis=1)>.5);assert np.isfinite(v).all();assert area[~valid].sum()<1e-7;cache[str(i)]=v;rows.append({'sourceComponent':i,'nativeBrepValid':BRepCheck_Analyzer(s).IsValid(),'nativeBoundsMm':cad.bounds(s).tolist()if len(v)else None,'nativeVolumeMm3':cad.volume(s),'generatedTriangles':len(tri),'effectiveTriangles':int(valid.sum()),'omittedOnlyDegenerateTriangles':int((~valid).sum()),'omittedDoubleAreaMm2':float(area[~valid].sum())})
 if i%100==0:print('ETH native',i,'of',len(ss),flush=True)
path=a.cache_dir/'ethlite-native.npz';np.savez_compressed(path,**cache);(r/'native-step-styles.json').write_text(json.dumps(styles,indent=2)+'\n');(r/'native-source-export.json').write_text(json.dumps({'sourceFile':'extracted/PCB.step','sourceSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'sourceRevision':'060292e3afad51e8707c60f9f6c932696990568a','sourceEntities':len(ss),'cacheFile':path.name,'cacheSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'allNativePositionsNormalsUnscaled':True,'effectiveTriangles':sum(q['effectiveTriangles']for q in rows),'parts':rows,'sourceNativeNotManufacturingCertification':True},indent=2)+'\n');print('ETH exactS3 native exported1218',sum(q['effectiveTriangles']for q in rows),'triangles',flush=True)
