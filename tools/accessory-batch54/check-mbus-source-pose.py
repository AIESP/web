#!/usr/bin/env python3
"""Compare original source-plane columns to complete actual Three mesh bounds.

Projected visual registration and estimated seating continuity only; no physical
pin1, manufacturer component certification, camera calibration or stackfit.
"""
import argparse,hashlib,json
from pathlib import Path
import numpy as np

ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('--scenes',type=Path,required=True)
ap.add_argument('--measurements',type=Path,required=True)
ap.add_argument('--output',type=Path,required=True)
a=ap.parse_args();source=json.loads(a.measurements.read_text());results=[]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for id in dict.fromkeys(r['id']for r in source['results']):
    data=json.loads((a.scenes/(id+'.json')).read_text());path=Path(data['sourceModelFile'])
    assert sha(path)==data['modelSha256'],'Stale actual mesh export'
    geometries={g['id']:g for g in data['geometry']};parts={p['name']:p for p in data['variants']['original']}
    def bounds(name):
        p=parts[name];g=geometries[p['id']];v=np.array(g['vertices']).reshape(-1,3);m=np.array(p['matrixWorld']).reshape(4,4).T
        world=(m @ np.c_[v,np.ones(len(v))].T).T[:,:3]
        return np.array([world.min(0),world.max(0)])
    checks=[]
    for side,prefix in [('front','mbus-pin-'),('back','mbus-socket-contact-')]:
        references=[r for r in source['results']if r['id']==id and r['side']==side]
        names=[n for n in parts if n.startswith(prefix)]
        if not references:
            assert not names,'No unobserved lower socket should be instantiated';continue
        reference=references[0];assert len(names)==30
        assert sha(path.parent/reference['sourceFile'])==reference['sourceSha256']
        x=sorted(float(bounds(n).mean(0)[0])for n in names);columns=[x[:15],x[15:]]
        differences=[float(np.mean(c))-r['projectedXMeanMm']for c,r in zip(columns,reference['columns'])]
        tolerance=.8 if side=='front'else .2
        checks.append(dict(feature=reference['feature'],method='Originalpixel source centers independent of actual mesh coordinates; all30 actual contacts counted from complete unhidden original Object3D export.',sourceId=reference['sourceId'],sourceSha256=reference['sourceSha256'],sourceSamples=reference['sampleCount'],actualContacts=30,actualColumnXMeanMm=[float(np.mean(c))for c in columns],sourceProjectedColumnXMeanMm=[c['projectedXMeanMm']for c in reference['columns']],residualsMm=differences,projectionFitToleranceMm=tolerance,status='passed'if max(abs(d)for d in differences)<=tolerance else'review-required',limitation='Tolerance is registration to a selected sourceplane, not physical XYZ/stackfit accuracy. Lowerface depth differs from fourhole plane.'))
    if 'mbus-bottom-socket'in parts:
        body=bounds('mbus-bottom-socket');pcb=bounds('pcb-main');contacts=[bounds(n)for n in parts if n.startswith('mbus-socket-contact-')]
        bodyGap=float(pcb[0,2]-body[1,2]);contactGap=max(abs(float(pcb[0,2]-b[1,2]))for b in contacts)
        good=body[0,2]>=0 and abs(bodyGap)<.0001 and contactGap<.0001
        checks.append(dict(feature='estimated-lower-seating-with-own-PCB',bodyBoundsMm=body.tolist(),pcbUndersideZmm=float(pcb[0,2]),bodyGapMm=bodyGap,maxContactToPcbGapMm=contactGap,status='passed'if good else'review-required',limitation='Explicit bounded display-height estimate, no manufacturer socketPN or hiddencontact/stackfit certification.'))
    results.append(dict(id=id,modelSha256=data['modelSha256'],checks=checks))
report=dict(schemaVersion='1',method=__doc__,sourceMeasurementSha256=sha(a.measurements),results=results)
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n')
for r in results:print(r['id'],[(c['feature'],c['status'])for c in r['checks']])
assert all(c['status']=='passed'for r in results for c in r['checks']),'Ownsource projected pose/seating rejected; retain this negative'
