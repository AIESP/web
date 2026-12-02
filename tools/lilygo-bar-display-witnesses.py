#!/usr/bin/env python3
"""Independent witness locations derived from stored rounded glass triangles."""
import argparse,gzip,hashlib,json
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon
from shapely.ops import unary_union
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;p=r/'payload/web/platform/assets/lilygo-t-display-bar';m=json.loads((p/'model.json').read_text());v=np.frombuffer(gzip.decompress((p/m['binary']).read_bytes()),dtype='<f4').reshape(-1,6);glass=next(q for q in m['parts']if q['name']=='display-estimated-glass');x=v[glass['byteOffset']//24:glass['byteOffset']//24+glass['vertexCount']].reshape(-1,3,6);top=x[np.all(abs(x[:,:,2]-glass['boundsMm'][1][2])<1e-5,axis=1)&(x[:,:,5].mean(1)>.99)];outline=unary_union([Polygon(t[:,:2])for t in top]);assert outline.geom_type=='Polygon' and outline.is_valid;contour=outline.buffer(-.03).exterior;edge=[list(contour.interpolate((i+.5)/128,normalized=True).coords[0])for i in range(128)];mounts=json.loads((r/'supports-reconstruction.json').read_text());bearings=[]
for q in mounts['fourObservedMounts']:
 x,y=q['canonicalCentreMm'];radius=(q['nativeDrillRadiusMm']+.03+q['postOuterRadiusEstimateMm'])/2;bearings.append({'mount':q['mount'],'xyMm':[x+radius,y],'sourcePcbFrontZMm':0.,'sourcePcbBackZMm':q['nativePcbBackHeadContactZMm'],'postBracketContactZMm':q['postTopBracketUndersideZMm'],'bracketModuleContactZMm':q['estimatedModuleBackContactZMm'],'bracket':'observed-support-bracket-'+('left'if q['mount'].endswith('left')else'right')})
record={'modelSha256':hashlib.sha256((p/'model.json').read_bytes()).hexdigest(),'geometrySha256':m['artifacts'][m['binary']],'coverRoundedContourFromActualStoredTriangles':list(outline.exterior.coords),'opaqueEdge128':edge,'glassSubstrateContactXYMm':[[-9,0],[9,5]],'nativeSupportBearingWitnesses':bearings,'edgeInsetMm':.03,'notRectangularBoundingBoxCornerAssumption':True,'sourceThicknessAndAaRemainEstimates':True};(r/'display-surface-witnesses.json').write_text(json.dumps(record,indent=2)+'\n');print('WITNESSES stored roundedglass contour128, layer2 + nativefourmount supportstack')
