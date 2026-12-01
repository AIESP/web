#!/usr/bin/env python3
"""Fresh source-pixel negative reconstructions and actual mesh UV/world landmark check.

No historical model/render hash or previous acceptance is reused. The former
blank crop and wrong Rxpi orientation are reconstructed from fresh source bytes.
"""
import argparse,json,hashlib,cv2,numpy as np
from pathlib import Path
from PIL import Image,ImageDraw
cv2.setNumThreads(1)
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();a.output.mkdir(parents=True,exist_ok=True);sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();root=Path(__file__).resolve().parents[1];base=root/'web/platform/assets/m5stack-module-gnss-m135';scene=json.loads((a.scenes/'m5stack-module-gnss-m135.json').read_text());assert scene['modelSha256']==sha(base/'model.json');meta=json.loads((base/'model.json').read_text());sources={s['id']:s for s in meta['provenance']['sources']};plan=json.loads((base/'model-plan.json').read_text());reg=meta['photoCalibration']['sourceRegistration']
image=cv2.imread(str(base/'photo-4.webp'));assert sha(base/'photo-4.webp')==sources['photo-4']['sha256'];good=next(t for t in plan['textureSources']if t['file']=='gnss-side-paper.webp')['quad'];bad=[[265,250],[572,250],[572,296],[265,296]];crops=[]
for label,quad in [('reconstructed-wrong-blank-background',bad),('current-source-paper',good)]:
 H=cv2.getPerspectiveTransform(np.float32(quad),np.float32([[0,0],[699,0],[699,119],[0,119]]));im=cv2.warpPerspective(image,H,(700,120));ratio=float(np.mean(im.max(2)<100));file=a.output/(label+'.png');cv2.imwrite(str(file),im);crops.append(dict(label=label,quadPx=quad,sha256=sha(file),darkInkFraction=ratio))
assert crops[0]['darkInkFraction']<.005 and crops[1]['darkInkFraction']>.05,'Wrong/current source patch no longer distinguishes blank background from real text'
# Actual exported Three PlaneGeometry UVs, local vertex positions and worldmatrix.
p=next(p for p in scene['variants']['original']if p['name']=='neo-source-face');geometry=next(g for g in scene['geometry']if g['id']==p['id']);uv=np.array(geometry['uv']).reshape(-1,2);v=np.array(geometry['vertices']).reshape(-1,3);local=np.linalg.lstsq(np.c_[uv,np.ones(len(uv))],v,rcond=None)[0];current=np.array(p['matrixWorld']).reshape(4,4).T;wrong=current.copy();wrong[:3,:3]=np.diag([1.,-1.,-1.]);tex=next(t for t in plan['textureSources']if t['file']=='neo-source-face.webp');H=cv2.getPerspectiveTransform(np.float32(tex['quad']),np.float32([[0,1],[1,1],[1,0],[0,0]]));back=np.array(reg['back']['sourceToImagePlaneMm']);rows=[]
for name,pixel in [('redacted-trace-region-reference',[394,556]),('u-blox-word',[472,618])]:
 tx=cv2.perspectiveTransform(np.float32([[pixel]]),H)[0,0];xy=cv2.perspectiveTransform(np.float32([[pixel]]),back)[0,0];expected=np.array([-xy[0],xy[1]]);q=np.r_[np.r_[tx,1]@local,1];world=(current@q)[:3];neg=(wrong@q)[:3];error=float(np.linalg.norm(world[:2]-expected));wrongerror=float(np.linalg.norm(neg[:2]-expected));assert error<1.2 and wrongerror>5,(name,error,wrongerror);rows.append(dict(name=name,sourcePixel=pixel,sourcePlaneWorldXyMm=expected.tolist(),actualCurrentWorldMm=world.tolist(),currentErrorMm=error,reconstructedWrongRxPiWorldMm=neg.tolist(),wrongErrorMm=wrongerror,negativeRejected=True))
columns=[]
for side,chosen,rejected in [('front',19.05,20.9),('back',19.5,21.6)]:
 q=reg[side]['contactObservation'];res=q['projectedCenterXmm']-chosen;badres=q['projectedCenterXmm']-rejected;assert abs(res)<.8 and abs(badres)>.8;columns.append(dict(side=side,sampleCount=q['sampleCount'],ownSourceCenterMm=q['projectedCenterXmm'],chosenModelCenterMm=chosen,residualMm=res,rejectedGenericCenterMm=rejected,rejectedResidualMm=badres,toleranceMm=.8))
report=dict(schemaVersion='1',id=scene['id'],modelSha256=scene['modelSha256'],geometrySha256=meta['artifacts'][meta['binary']],method=__doc__,sourceBindings=[dict(sourceId=n,file=meta['photoCalibration'].get('publicImageDerivations',{}).get(n,{}).get('file',sources[n]['archiveName']),originalSourceSha256=sources[n]['sha256'])for n in['photo-4','photo-7','photo-8']],sourcePaperCrops=crops,neoOrientationLandmarks=rows,mbusColumns=columns,limitation='New independent source-plane/display regression. Formertrace-region landmark is a geometry locator only, its payload pixels are publicly opaque. Not exact originalcamera or physicalXYZ, hiddenpackage fit, electrical routing, GPU/browser or RF acceptance. Lost old CPU bytes/hashes remain unavailable; historical numerical context is not a current artifact.')
(a.output/'photo-frame-check.json').write_text(json.dumps(report,indent=2)+'\n');print('Fresh blankcrop/Rxpi/generic MBus pose negatives rejected; current source frame passed')
