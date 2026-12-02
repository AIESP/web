#!/usr/bin/env python3
"""Inspect exact original T-Display STEP including orphan shells/empty topology.
All native entities are retained in the audit; optional header selection follows
independent SKU photographs rather than being silently removed from source.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepCheck import BRepCheck_Analyzer
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();digest=hashlib.sha256(a.step.read_bytes()).hexdigest();assert digest=='b9bd7ee06d32b3eeb841754cf1a1af987f69bad53bff365851a17e6381242264'
def mod(name,p):
 spec=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
cad=mod('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));style=mod('style',Path(__file__).with_name('lilygo-native-step-styles.py'));parts=cad.shapes(a.step);styles=style.read_step_styles(a.step);assert len(parts)==len(styles)==725;buffers={};records=[]
for i,(s,row)in enumerate(zip(parts,styles)):
 v=cad.array(s).reshape(-1,6);buffers[str(i)]=v;t=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(t[:,1,:3]-t[:,0,:3],t[:,2,:3]-t[:,0,:3]),axis=1)/2;valid=(area>1e-12)&(np.linalg.norm(t[:,0,3:],axis=1)>.5);record={'sourceComponent':i,'sourceName':row['sourceName'],'topology':row['stepTopology'],'nativeBrepValid':BRepCheck_Analyzer(s).IsValid(),'generatedTriangles':len(t),'effectiveTriangles':int(valid.sum()),'omittedExportDegenerateCount':int((~valid).sum()),'omittedDoubleAreaMm2':float(area[~valid].sum()*2),'boundsRawMm':cad.bounds(s).tolist()if len(v)else None,'emptyNoTessellatableTriangles':not len(v),'optionalPopulatedHeaderCandidate':20<=i<=403};assert np.isfinite(v).all();records.append(record)
 if i%100==0:print('native',i,flush=True)
a.cache_dir.mkdir(parents=True,exist_ok=True);a.evidence_root.mkdir(parents=True,exist_ok=True);p=a.cache_dir/'ttgo-display-native.npz';np.savez_compressed(p,**buffers);(a.evidence_root/'native-styles.json').write_text(json.dumps(styles,indent=2)+'\n');(a.evidence_root/'native-export-audit.json').write_text(json.dumps({'sourceSha256':digest,'sourceEntities':725,'generatedTriangles':sum(x['generatedTriangles']for x in records),'effectiveTriangles':sum(x['effectiveTriangles']for x in records),'emptySourceTopology':[x['sourceComponent']for x in records if x['emptyNoTessellatableTriangles']],'sourceToCanonical':'Unchanged shared rigid transform from original model:matrixRows [[0,1,0,-25.7425],[1,0,0,12.566],[0,0,-1,-.9875],[0,0,0,1]], no scale. Must independently crosscheck photo/geometry before adoption.','cacheSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'cacheFilename':p.name,'parts':records},indent=2)+'\n');print('EXTRACTED725source entities incl empty/orphan shells, cache hash pinned; no model generated')
