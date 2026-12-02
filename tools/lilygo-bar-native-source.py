#!/usr/bin/env python3
"""Audit fixed current manufacturer Bar native CAD, preserving every topology."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepCheck import BRepCheck_Analyzer
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='cb949ae0e6f94110d19e0ee639a9be9fa79263ba3db514c61191678d02861ad2';a.cache_dir.mkdir(parents=True,exist_ok=True)
def load(name,file):
 spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
cad=load('cad','lilygo-amoled-lite-native.py');style=load('styles','lilygo-native-step-styles.py');parts=cad.shapes(a.step);styles=style.read_step_styles(a.step);assert len(parts)==len(styles);(a.evidence_root/'native-styles.json').write_text(json.dumps(styles,indent=2)+'\n');print('PARTS',len(parts),flush=True);buffers={};rows=[]
for i,(shape,sty)in enumerate(zip(parts,styles)):
 data=cad.array(shape);tri=data.reshape(-1,3,6);area=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1);valid=(area>2e-12)&(np.linalg.norm(tri[:,0,3:],axis=1)>.5);assert np.isfinite(data).all();buffers[str(i)]=data;rows.append({'sourceComponent':i,'sourceName':sty['sourceName'],'topology':sty['stepTopology'],'nativeBrepValid':BRepCheck_Analyzer(shape).IsValid(),'generatedTriangles':len(tri),'effectiveTriangles':int(valid.sum()),'omittedExportDegenerateCount':int((~valid).sum()),'omittedDoubleAreaMm2':float(area[~valid].sum()),'boundsRawMm':cad.bounds(shape).tolist()if len(data)else None,'emptyNoTessellatableTriangles':not len(data)})
 if i%100==0:print('EXTRACT',i,flush=True)
cache=a.cache_dir/'bar-native.npz';np.savez_compressed(cache,**buffers);record={'sourceStepSha256':hashlib.sha256(a.step.read_bytes()).hexdigest(),'sourceRevision':'Xinyuan-LilyGO/T-Display-Bar@ea3b8e354f8185fb2c41ffc1b4ea99849e773204','sourceDeclaredVersion':'V1.0','generatedTriangles':sum(x['generatedTriangles']for x in rows),'effectiveTriangles':sum(x['effectiveTriangles']for x in rows),'cacheFilename':cache.name,'cacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest(),'allSolidsShellsFacesIncluded':True,'unscaledSourceFrameMm':True,'nativeBrepNotManufacturingCertification':True,'parts':rows};(a.evidence_root/'native-export-audit.json').write_text(json.dumps(record,indent=2)+'\n');print('DONE',len(rows),'parts',record['effectiveTriangles'],'effective triangles',flush=True)
