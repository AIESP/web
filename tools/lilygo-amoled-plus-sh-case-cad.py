#!/usr/bin/env python3
"""Repair borrowed-family SH outlet windows using actual Plus mouth dimensions.
Never move the native SH, screen, or board. Estimated .1mm window clearance.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.gp import gp_Pnt
ap=argparse.ArgumentParser();ap.add_argument('--family-step',type=Path,required=True);ap.add_argument('--base-evidence-root',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(a.family_step)=='cfcff21dcfac16a98d6d72b3b9837bf0a44432e0d19e3f3073574f973c648bed';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);old=json.loads((a.base_evidence_root/'qualified-family-cad-checks.json').read_text());shape=cad.shapes(a.family_step)[0]
def cutbox(s,b):
 b=np.array(b);tool=BRepPrimAPI_MakeBox(gp_Pnt(*b[0].tolist()),*(b[1]-b[0]).tolist()).Shape();op=BRepAlgoAPI_Cut(s,tool);op.Build();assert op.IsDone();out=op.Shape();assert BRepCheck_Analyzer(out).IsValid();return out,tool
for row in old['localReliefs']:
 if row['familyPart']==0:shape,_=cutbox(shape,row['toolBoundsRawMm'])
before=shape;beforevol=cad.volume(before);records=[]
# Actual selected native face35 outer profiles; .1mm is explicit photo-based
# assembly clearance, not a factory tolerance or a plug-envelope certificate.
for id,x0,x1,y in [('i2c-sh4',1.4226188659667969,7.522618770599365,-1.085869207549537),('uart-sh4',18.52261734008789,24.622617721557617,-1.185867681670537)]:
 b=[[x0-.1,-10,.05011856183409691-.1],[x1+.1,y+.05,3.150118589401245+.1]];start=cad.volume(shape);shape,tool=cutbox(shape,b);records.append({'id':id,'nativeComponent':292 if id.startswith('i2c') else 293,'sourceFrontFace':35,'windowToolRawMm':b,'clearanceEstimateMm':.1,'estimatedClearanceUncertaintyMm':.1,'removedVolumeMm3':start-cad.volume(shape),'newCaseIntersectionWithOutletToolMm3':cad.common(shape,tool)})
volume=cad.volume(shape);intersection=cad.common(before,shape);assert abs(intersection-volume)<1e-6;assert beforevol>volume;out=a.cache_dir/'amoled-plus-sh-case-repaired.npz';data=cad.array(shape,True);t=data.reshape(-1,3,6);area=np.linalg.norm(np.cross(t[:,1,:3]-t[:,0,:3],t[:,2,:3]-t[:,0,:3]),axis=1);valid=(area>2e-12)&(np.linalg.norm(t[:,0,3:],axis=1)>.5);assert area[~valid].sum()<1e-8;np.savez_compressed(out,frontcase=t[valid].reshape(-1,6));(r/'sh-case-window-repair.json').write_text(json.dumps({'sourceFamilyStepSha256':sha(a.family_step),'baselineModelSha256':'4243b2679312e6d4f6ed44a02c80158d6e74aa5436c6411c0bfdc79eafce0a73','beforeCaseVolumeMm3':beforevol,'afterCaseVolumeMm3':volume,'removedVolumeMm3':beforevol-volume,'strictSubsetOfPreviousQualifiedFrontcase':True,'baselineNativeReliefsReconstructedFrom':'immutable19 qualified-family-cad-checks.json','nativeAnchorNormalAndBoardUnchanged':True,'sourceBasis':'Exact-SKU rear/oblique manufacturer images show two edge sockets. Independent source-normal aperture grid found old borrowed case blocks lower1/9 opening rows; extend true native mouth envelope through external case wall. Window dimensions/clearance estimates, not certified plug insertion.','windows':records,'liveAndGlassPlanesOutsideRepairRawZ':[-5.0000024,-4.1237224],'derivedCacheFilename':out.name,'derivedCacheSha256':sha(out),'omittedZeroAreaExportTriangles':int((~valid).sum()),'omittedDoubleAreaMm2':float(area[~valid].sum()),'allNativeSourceGeometryUnchanged':True,'freshCadTriangleByteIdentityNotClaimed':True},indent=2)+'\n');print('PASS2actual SH local outlet windows; strict subset, removed',beforevol-volume,'mm3')
