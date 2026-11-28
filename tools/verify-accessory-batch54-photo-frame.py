#!/usr/bin/env python3
"""Context-recovered source-pixel/actual-Three registration, not old asset proof."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('--scenes',type=Path,required=True)
ap.add_argument('--write',type=Path,required=True)
a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
path=a.scenes/'m5stack-base-dmx-m128.json';data=json.loads(path.read_text());mp=Path(data['sourceModelFile']);assert sha(mp)==data['modelSha256'];meta=json.loads(mp.read_text());gs={g['id']:g for g in data['geometry']};parts={p['name']:p for p in data['variants']['original']};results=[]
for row in meta['photoCalibration']['default5pin']['parts']:
    face=parts[row['id']+'-source-face'];matrix=np.array(face['matrixWorld']).reshape(4,4).T
    contacts=[]
    for i,((px,py),(x,z)) in enumerate(zip(row['contactCentersPx'],row['contactCentersLocalMm'])):
        center=np.array([x,z,0,1]);world=(matrix @ center)[:3]
        p=parts[row['id']+'-contact-'+str(i)];g=gs[p['id']];vertices=np.array(g['vertices']).reshape(-1,3);m=np.array(p['matrixWorld']).reshape(4,4).T;v=(m @ np.c_[vertices,np.ones(len(vertices))].T).T[:,:3];actual=(v.min(0)+v.max(0))/2
        transverse_error=float(np.linalg.norm(world[1:]-actual[1:]));assert transverse_error<.00001,(row['id'],i,world,actual)
        spec=next(q for q in meta['derivedParts'] if q['id']==row['id']+'-source-face');uv=np.array(spec['geometry']['uvFromMm']).reshape(2,3) @ np.array([x,z,1]);image_pixel=[uv[0]*800,(1-uv[1])*800];assert np.linalg.norm(np.array(image_pixel)-[px,py])<1e-6
        contacts.append(dict(index=i,sourcePixel=[px,py],sourceLocalMm=[x,z],actualPhotoWorldMm=world.tolist(),actualContactCenterMm=actual.tolist(),transverseErrorMm=transverse_error,reprojectedSourcePixel=image_pixel))
    results.append(dict(id=row['id'],sourceId=row['sourceId'],actualPhotoWorldMatrixRows=matrix.tolist(),contacts=contacts))
a.write.parent.mkdir(parents=True,exist_ok=True);a.write.write_text(json.dumps(dict(schemaVersion='1',id=data['id'],modelSha256=data['modelSha256'],method='Measured source contact pixels and retained per-face UV formula, actual exported Three world matrix, independent transformed contact-mesh bounds. Both female and male five-contact frames. No physical pin1/mating/supplier equivalence acceptance.',rejectedHistoricalProbeConvention='The lost initial female probe used4.8-localX; actual positiveX source matrix maps localX topositiveY. Original contact geometry was retained. This new run does not recreate old negative data.',results=results),indent=2)+'\n');print('Ten source-photo/actual-Three contact frames passed; no physical pin numbering inferred')
