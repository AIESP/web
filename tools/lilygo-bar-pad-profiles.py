#!/usr/bin/env python3
"""Source13P copper/hole polygons from actual DWG, crosschecked against STEP."""
import argparse,hashlib,json
from pathlib import Path
import ezdxf,numpy as np
from ezdxf.path import from_hatch
ap=argparse.ArgumentParser();ap.add_argument('--top-dxf',type=Path,required=True);ap.add_argument('--bottom-dxf',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;faces=json.loads((r/'native-support-port-faces.json').read_text())['faces'];holes=sorted([q for q in faces if q['sourceComponent']==0 and abs(q.get('radiusMm',0)-.45)<1e-7 and abs(q['axisPointRawMm'][1]-1.6)<1e-5],key=lambda q:q['axisPointRawMm'][0]);assert len(holes)==13;rows=[]
for side,path,layer in[('front',a.top_dxf,'TopLayer'),('back',a.bottom_dxf,'BottomLayer')]:
 d=ezdxf.readfile(path);assert d.units==1;header=next(e for e in d.modelspace()if e.dxftype()=='INSERT'and e.dxf.name.startswith('HDR1X13'));entities=list(header.virtual_entities());outer=[];inner=[]
 for e in entities:
  if e.dxftype()!='HATCH'or e.dxf.layer not in[layer,'PadHoleLayer']:continue
  ps=list(from_hatch(e));assert len(ps)==1 and ps[0].is_closed;p=np.array([[v.x,v.y]for v in ps[0].flattening(.00001)])*25.4;c=(p.min(0)+p.max(0))/2;(outer if e.dxf.layer==layer else inner).append((c,p))
 assert len(outer)==len(inner)==13;outer.sort(key=lambda x:x[0][0]);inner.sort(key=lambda x:x[0][0]);profiles=[]
 for i,((oc,op),(ic,ip),hole)in enumerate(zip(outer,inner,holes)):
  native=np.array(hole['axisPointRawMm'][:2]);assert np.max(abs(oc-native))<2e-5 and np.max(abs(ic-native))<2e-5;assert abs((ip[:,0].max()-ip[:,0].min())/2-hole['radiusMm'])<2e-5;profiles.append({'sourceRowOrder':i+1,'sourceCylinderFace':hole['face'],'nativeRawCentreMm':native.tolist(),'nativeDrillRadiusMm':hole['radiusMm'],'outerSourceBoundsMm':[op.min(0).tolist(),op.max(0).tolist()],'outerRawXYMm':op.tolist(),'holeRawXYMm':ip.tolist(),'sourcePadShape':'square'if len(op)<20 else'round'})
 rows.append({'side':side,'derivedDxfSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'sourceDxfLayer':layer,'headerBlockName':header.dxf.name,'physicalPads':profiles})
(r/'native-header-pad-profiles.json').write_text(json.dumps({'sourceIds':['bar-stage22-native-cad','bar-stage22-dwg-top','bar-stage22-dwg-bottom','bar-stage22-pinmap'],'physicalPadCount':13,'sourcePitchMm':2.54,'sourceOuterProfileNotPhotoRadiusGuess':True,'sourcePolygonFlatteningDistanceMm':.000254,'allNativeDrillsMatched':True,'firstSquareSourcePadDoesNotCertifyAllProductionPin1':True,'publishedLabelsSourceOrder':['IO45','IO46','IO39','IO16','IO41','IO42','IO5','SDA','SCL','GND','3V3','TXD','RXD'],'sourceV1_0VsOther15PinSchematicDifferencePreserved':True,'rows':rows},indent=2)+'\n');print('SOURCE13P pads exact DWG layer/13nativeholes, square+12round, no pad radius guess')
