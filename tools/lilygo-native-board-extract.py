#!/usr/bin/env python3
"""Extract a hash-pinned manufacturer board STEP to inspectable native parts.
Geometry remains in the manufacturer's raw coordinate frame; no fits/scaling.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepCheck import BRepCheck_Analyzer

def module(name,path):
 spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--expected-sha256',required=True);ap.add_argument('--prefix',required=True);ap.add_argument('--cache-dir',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();assert a.prefix.replace('-','').isalnum();digest=hashlib.sha256(a.step.read_bytes()).hexdigest();assert digest==a.expected_sha256;cad=module('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));style=module('style',Path(__file__).with_name('lilygo-native-step-styles.py'));shapes=cad.shapes(a.step);styles=style.read_step_styles(a.step);assert len(shapes)==len(styles)and all(np.allclose(cad.bounds(shape),row['exactBoundsMm'],atol=1e-5)for shape,row in zip(shapes,styles));arrays=[];records=[]
for i,shape in enumerate(shapes):
 v=cad.array(shape);assert len(v)and np.isfinite(v).all();tri=v.reshape(-1,3,6);areas=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1)/2;valid=(areas>1e-12)&(np.linalg.norm(tri[:,0,3:],axis=1)>.5);assert valid.any();arrays.append(v);records.append({'sourceComponent':i,'nativeBrepValid':BRepCheck_Analyzer(shape).IsValid(),'boundsMm':cad.bounds(shape).tolist(),'generatedTriangles':len(tri),'effectiveTriangles':int(valid.sum()),'degenerateTriangles':int((~valid).sum()),'degenerateAreaMm2':float(areas[~valid].sum()),'sourceName':styles[i]['sourceName'],'colorHint':styles[i]['color']})
 if i%100==0:print('tessellated',i,flush=True)
a.cache_dir.mkdir(parents=True,exist_ok=True);a.evidence_root.mkdir(parents=True,exist_ok=True);cache=a.cache_dir/(a.prefix+'-native.npz');np.savez_compressed(cache,**{str(i):v for i,v in enumerate(arrays)});(a.evidence_root/'native-styles.json').write_text(json.dumps(styles,indent=2)+'\n');record={'sourceFile':a.step.name,'sourceSha256':digest,'sourceBytes':a.step.stat().st_size,'sourceComponents':len(shapes),'sourceUnitInterpretation':'mm; must corroborate against SKU DXF/photo dimensions before assembly','tessellation':{'absoluteDeflectionMm':.05,'angleRad':.2,'scale':1},'cacheFilename':cache.name,'cacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest(),'generatedTriangles':sum(r['generatedTriangles']for r in records),'effectiveTriangles':sum(r['effectiveTriangles']for r in records),'degenerateTriangles':sum(r['degenerateTriangles']for r in records),'degenerateAreaMm2':sum(r['degenerateAreaMm2']for r in records),'parts':records};(a.evidence_root/'native-export-audit.json').write_text(json.dumps(record,indent=2)+'\n');print('DONE',len(shapes),'parts',record['generatedTriangles'],'generated',record['effectiveTriangles'],'effective',flush=True)
