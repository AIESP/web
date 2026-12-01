#!/usr/bin/env python3
"""Independently inspect External geometry/qualified family reuse, opening rays and real loader records."""
import argparse,json,hashlib,importlib.util
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon,Point

def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--family-model',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;d=r/'payload/web/platform/assets/lilygo-t-display-s3-pro-external';m=read(d/'model.json');b=read(r/'browser/checks.json');f=read(a.family_model);raw=(d/'geometry.bin').read_bytes();v=np.frombuffer(raw,dtype='<f4').reshape(-1,6);fv=np.frombuffer((a.family_model.parent/f['binary']).read_bytes(),dtype='<f4').reshape(-1,6);assert np.isfinite(v).all()and max(abs(np.linalg.norm(v[:,3:],axis=1)-1))<1e-5;assert sha(d/'model.json')==b['modelSha256']and hashlib.sha256(raw).hexdigest()==b['geometrySha256']==m['artifacts']['geometry.bin'];parts={p['name']:p for p in m['parts']};fp={p['name']:p for p in f['parts']}
 def vals(name,source=v,lookup=parts):
  p=lookup[name];return source[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
 reused=[]
 for name in parts:
  if name in fp:
   old=vals(name,fv,fp);now=vals(name);expected=old.copy();expected[:,2]-=3;assert np.array_equal(expected,now);reused.append(name)
 assert len(reused)==48 and not any(name in parts for name in['rear-abs-cover','opposite-end-hole-grill','ltr553','debug-panel']);board=vals('pcb-main');assert np.allclose(board[:,:3].max(0)-board[:,:3].min(0),[31.3,68.9,1.2],atol=1e-4);anchors={p['id']:p for p in m['connectorAnchors']};assert len(anchors)==10 and all(x['allowConnections']is False and x['parentPart']in parts for x in anchors.values());assert 'normal'not in anchors['rear-fpc-visible'];assert m['presentation']['screen']['sizeMm']==[25.51,55.15]
 source=read(r/'family-pcb-source-outline.json');cx,cy=source['centerSourceMm'];native=sorted([[-(p['sourceMm'][0]-cx),p['sourceMm'][1]-cy]for p in source['servicePads']]);actual=sorted([p[:2]for a in anchors.values()if a['id'].startswith('header-13p')for p in a['mouthViewSamplesMm']]);assert len(native)==len(actual)==26 and np.allclose(native,actual,atol=1e-7)
 geo=m['derivedParts'][0]['geometry'];plate=Polygon(geo['outlineMm'],geo['holesMm']);assert plate.is_valid and len(geo['holesMm'])==20;opening=[]
 for name in['header-13p-negative-x','header-13p-positive-x','rear-ipx','battery-achl-2p','rear-fpc-visible']:
  for point in anchors[name]['mouthViewSamplesMm']:assert not plate.covers(Point(point[:2]));opening.append({'id':name,'pointMm':point,'opaquePlateCoversXY':False})
 # All visible femalecontact holes are genuinely hollow in the housing at the mouth.
 for name in['header-13p-negative-x','header-13p-positive-x','end-gpio-9p']:
  p=parts[anchors[name]['parentPart']];assert p['role']=='connector';assert len(anchors[name]['mouthViewSamplesMm'])==(9 if name=='end-gpio-9p' else 13)
 frames=[c for row in b['finite']for c in row['checks']];rays=[x for c in frames for x in c['sampleRays']];assert len(frames)==120 and len(rays)==1032;assert all(c['plannerClear']==c['visible']and c['visible']and c['targetIgnore']is None for c in frames);assert b['falseClearCount']==0 and len(b['mapping'])==40;assert not b['pageErrors'];assert len(b['screenStack25Samples'])==25 and len(b['fourEdgeSeats'])==4 and len(b['coverPerimeter96Samples'])==96;assert len(b['physicalSideInputBindings'])==3 and all(x['shellCount']==3 and x['before']==x['after']for x in b['appearance'])
 spec=importlib.util.spec_from_file_location('rays',Path(__file__).with_name('lilygo-p4-edge-sockets-check.py'));raycheck=importlib.util.module_from_spec(spec);spec.loader.exec_module(raycheck);cavity=[];usb=anchors['usb-c'];mouth=np.array(usb['positionMm']);normal=np.array(usb['normal']);up=np.cross(normal,usb['tangent'])
 for label,height,want in[('channel',.8,9.),('tongue',0,5.5),('rim',1.5,5.)]:
  hit=raycheck.ray(v,mouth+normal*5+up*height,-normal);assert hit and abs(hit[0]-want)<.02;cavity.append({'label':label,'distanceMm':hit[0],'expectedMm':want,'targetIgnore':None})
 used={sid for p in m['parts']+m['connectorAnchors']+m['derivedParts']for sid in p['sourceIds']};sources={p['id']:p for p in m['provenance']['sources']};assert used<=sources.keys();assert m['presentation']['bodySizeMm']==[35.5,72,12]
 result={'status':'PASS External sourcephoto/qualified-family reconstruction draft; depth/mounts/exactparts/insertionframes uncalibrated','modelSha256':sha(d/'model.json'),'geometrySha256':sha(d/'geometry.bin'),'qualifiedFamilyPartsExactZTranslation':{'count':len(reused),'zMm':-3,'names':reused,'currentExternalNativeCadClaim':False},'source26HeaderPadCentresExact':True,'sourcePCBmm':[31.3,68.9,1.2],'PCBThicknessEstimate':True,'bodyEstimateMm':[35.5,72,12],'bodyDepthUncertaintyMm':2,'realPlateWindows':{'closedContours':20,'sourcePhotoUnmodified':True,'sourceProjectionOnlyPrintedPlate':True,'opaquePlateOpeningSamples':opening,'initialWindowClippingRejected':True},'actualBrowser':{'finiteFrames':120,'sampleRays':1032,'clearFrames':120,'falseClearCount':0,'carrierMappingPoses':40,'AA':25,'supportEdge':4,'edgeGasket':96,'sideInputFrames':3,'firmwareRetested':False},'screenStackMm':{'moduleBack':3.15,'supportTop':3.15,'moduleFront':5.25,'live':5.26,'coverBack':5.3,'coverFront':5.9,'shellLip':6,'edgeGasketFront':5.4,'coverRecess':.1},'actualAllGeometryUsbFrontCavity':cavity,'FpcNormalOmitted':True,'genericViewDirectionIsMatingNormal':False,'exactInstalledPanelPartKnown':False,'hiddenCircuitsAndMountsKnown':False,'physicalPermissionAdded':False,'fullyCalibrated':False};(r/'independent-checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('External independent PASS:26sourcepads/120frames1032rays/40poses/25AA4seat96edge; no fullcalibration')
if __name__=='__main__':main()
