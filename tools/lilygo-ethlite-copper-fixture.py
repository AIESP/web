#!/usr/bin/env python3
"""Generate this SKU's independent 42pad GPU observation coordinates from source profiles."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;p=r/'source-pad-profiles.json';g=r/'source-photo-registration.json';pads=json.loads(p.read_text());T=np.array(json.loads(g.read_text())['nativeToAssemblyMatrixRows']);rows=[]
for row in pads['rows']:
 pp=[]
 for q in row['pads']:
  poly=Polygon(q['outerRawMm']).difference(Polygon(q['drillRawMm']));point=poly.representative_point();pp.append({'centre':(np.array(q['centreRawMm'])+T[:2,3]).tolist(),'metal':[point.x+T[0,3],point.y+T[1,3]]})
 rows.append({'id':row['id'],'pads':pp})
m=json.loads((r/'draft-payload/web/platform/assets/lilygo-t-eth-lite/model.json').read_text());report={'rows':rows,'planes':{'front':pads['frontNativeSurfaceZMm'],'back':pads['backNativeSurfaceZMm']},'source':'Actual sourceDXF profiles/nativeplanes and exactS3 fourmount frame. No unrelated Plus/Bar ROI coordinates.','sourceProfileSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'sourceRegistrationSha256':hashlib.sha256(g.read_bytes()).hexdigest(),'expectedGeometrySha256':m['artifacts'][m['binary']]};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print('ETH independentfixture42pad positions generated from fixed sameSKU sourceprofiles')
