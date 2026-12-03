#!/usr/bin/env python3
"""Export authored originalDeck DXF outlines and six programming-pad profiles."""
import argparse,collections,hashlib,json
from pathlib import Path
import numpy as np,ezdxf
from ezdxf import path as dxfpath
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;p=r/'sources/original-deck-T-Deck.dxf';doc=ezdxf.readfile(p);assert doc.header['$INSUNITS']==4;model=doc.modelspace();outline=[];hatches=[];circles=[]
for i,e in enumerate(model):
 if e.dxftype()=='LWPOLYLINE'and e.dxf.layer=='KeepOutLayer'and not e.closed:
  points=[[q.x,q.y]for q in dxfpath.make_path(e).flattening(.002)];outline.append({'entityIndex':i,'layer':e.dxf.layer,'pointsDxfMm':points,'closed':False})
 if e.dxftype()=='CIRCLE':circles.append({'entityIndex':i,'layer':e.dxf.layer,'centreDxfMm':list(e.dxf.center)[:2],'radiusMm':e.dxf.radius})
 if e.dxftype()=='HATCH'and e.dxf.layer in['ViaHoleLayer','PadHoleLayer']:
  for j,path in enumerate(dxfpath.from_hatch(e)):
   points=np.array([[q.x,q.y]for q in path.flattening(.002)]);centre=(points.min(0)+points.max(0))/2
   if abs(centre[0]+67.5132)<1 and 42<centre[1]<55:hatches.append({'entityIndex':i,'path':j,'layer':e.dxf.layer,'pointsDxfMm':points.tolist(),'bboxCentreDxfMm':centre.tolist(),'sizeXYMm':np.ptp(points,axis=0).tolist()})
out={'sourceId':'deck-stage28-extra-t-deck-dxf','sourceSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'insunits':4,'unit':'mm','entityCounts':dict(collections.Counter(e.dxftype()for e in model)),'layerCounts':dict(collections.Counter(e.dxf.layer for e in model)),'unscaledKeepOutOpenContours':outline,'sourceCircles':circles,'sixPadRegionSourceHatches':hatches,'hatchAndPolylineFlatteningMaxDistanceMm':.002,'layer0LargeCirclesNotAutomaticallyClassifiedAsFabricatedHoles':True,'exactSourceFrameAndVisiblePhotoQualificationRequired':True};(r/'original-dxf-profiles.json').write_text(json.dumps(out,indent=2)+'\n');print('OriginalDeck DXF',len(outline),'KeepOut edges,',len(circles),'circles,',len(hatches),'servicepad sourcehatches; mmexplicit')
