#!/usr/bin/env python3
"""Measure exactSKU original M-Bus columns independently of the model geometry.

Own four mountinghole observations generate the frozen planar registration.
Broad visually checked carrier-interior ROIs reject adjacent SMD solderpads.
Rectification is used only to find components; final weighted centroids are
remeasured in unchanged original pixels, then mapped to that source reference
plane. Depth, camera intrinsics and physical mating remain uncalibrated.
"""
from pathlib import Path
import argparse,cv2,numpy as np,json,hashlib
cv2.setNumThreads(1)
ROOT=Path(__file__).resolve().parents[2]
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--repo',type=Path,default=ROOT);ap.add_argument('--output',type=Path,required=True);args=ap.parse_args();root=args.repo.resolve();folder=args.output;folder.mkdir(parents=True,exist_ok=True)
regs=json.loads((root/'tools/accessory-batch54/registrations.json').read_text());cal=[];rows=[]
ids={'M125':'m5stack-module-rca-m125','M013-V11':'m5stack-module-fan-v11-m013','K012-B-V12':'m5stack-module-lan-v12-k012b','M145':'m5stack-module-qrcode-m145','M128':'m5stack-base-dmx-m128'}
for sku,id in ids.items():
    base=root/'web/platform/assets'/id;meta=json.loads((base/'model.json').read_text());sources={s['id']:s for s in meta['provenance']['sources']};reg=regs[sku]
    for side in ['front','back']:
        if side not in reg or(side=='back'and sku not in ['M125','M013-V11','M145']):continue
        q=reg[side];source=sources['photo-'+str(q['photo'])];path=base/source['archiveName'];assert Path(source['archiveName']).name==source['archiveName'];assert hashlib.sha256(path.read_bytes()).hexdigest()==q['sourceSha256']==source['sha256']
        target=np.float32([[0,0],[999,0],[999,999],[0,999]] if side=='front' else [[999,0],[0,0],[0,999],[999,999]])
        H=cv2.getPerspectiveTransform(np.float32(q['quadPx']),target);image=cv2.imread(str(path));assert image is not None
        cv2.imwrite(str(folder/(sku+'-'+side+'-whole.png')),cv2.warpPerspective(image,H,(1000,1000)))
        holes=reg['sourceMeasurement']['mountCentroidsPx'][str(q['photo'])];projected=cv2.perspectiveTransform(np.float32([holes]),H)[0];world=np.c_[projected[:,0]/999*50.8-25.4,25.4-projected[:,1]/999*50.8]
        expected=np.array([[-22,22],[22,22],[22,-22],[-22,-22]] if side=='front' else [[22,22],[-22,22],[-22,-22],[22,-22]])
        error=float(np.max(np.abs(world-expected)));assert error<.001,'Registration must be derived from its own four sourceholes'
        basis='OwnModelSize44mm annotation, frozen originalfourhole centers'
        if sku=='K012-B-V12':basis='44mm nominal framepitch inferred from own54mm publishedenvelope/photo; not an independently annotated44mm LAN mechanicaldrawing. Existing visiblepose uncertainty0.8mm.'
        if sku=='M128':basis='OwnSKU ModelSize44mm primaryframe datum; current5pin source measured independently, no connectorface/DCconfiguration or physicalpin1 copied from3pin drawing.'
        cal.append(dict(sku=sku,id=id,side=side,photo=q['photo'],sourceFile=str(path),sourceUrl=source['url'],sourceSha256=source['sha256'],HsourceToRectified=H.tolist(),originalFourHoleCentroidsPx=holes,holeReprojectionErrorMm=error,referencePitchBasis=basis))
for record in cal:
    sku,side=record['sku'],record['side']
    if side=='back' and sku not in ['M125','M013-V11','M145']: continue
    raw=cv2.imread(record['sourceFile']); nativeGray=cv2.cvtColor(raw,cv2.COLOR_BGR2GRAY)
    H=np.array(record['HsourceToRectified']); inverse=np.linalg.inv(H)
    rect=cv2.imread(str(folder/(sku+'-'+side+'-whole.png'))); gray=cv2.cvtColor(rect,cv2.COLOR_BGR2GRAY)
    if side=='front':
        mask=((gray>110)&(np.max(rect,2)-np.min(rect,2)<55)).astype('uint8')
        xmin,xmax,ymin,ymax=840,918,100,890; amin,amax=60,250
    else:
        mask=(gray<10).astype('uint8'); xmin,xmax,ymin,ymax=840,930,120,880; amin,amax=110,1000
    mask[:,:xmin]=0; mask[:,xmax:]=0; mask[:ymin,:]=0; mask[ymax:,:]=0
    count,labels,stats,centroids=cv2.connectedComponentsWithStats(mask); points=[]
    for stat,point in zip(stats,centroids):
        w,h,area=stat[2:]
        shapeOK=(1<w<20 and 1<h<20) if side=='front' else (7<w<45 and 7<h<45)
        if not (amin<=area<=amax and shapeOK): continue
        approximate=cv2.perspectiveTransform(np.float32([[point]]),inverse)[0,0]; cx,cy=approximate
        radius=((6 if raw.shape[1]>1000 else 4) if side=='front' else (9 if raw.shape[1]>1000 else 6))
        xx,yy=np.meshgrid(np.arange(round(cx)-radius,round(cx)+radius+1),np.arange(round(cy)-radius,round(cy)+radius+1))
        g=nativeGray[yy,xx].astype(float); patch=raw[yy,xx]
        weight=(np.where((g>110)&(np.max(patch,2)-np.min(patch,2)<55),g-109,0) if side=='front' else np.maximum(10-g,0))
        assert weight.sum()>0
        pixel=[float((xx*weight).sum()/weight.sum()),float((yy*weight).sum()/weight.sum())]
        rp=cv2.perspectiveTransform(np.float32([[pixel]]),H)[0,0]
        world=[float(rp[0]/999*50.8-25.4),float(25.4-rp[1]/999*50.8)]
        points.append(dict(sourcePixel=pixel,rectifiedPixel=rp.tolist(),imagePlaneMm=world))
    assert len(points)==30 if side=='front' else len(points)>=28,(sku,side,len(points))
    points.sort(key=lambda point:point['imagePlaneMm'][0]); columns=[]
    split=1+int(np.argmax(np.diff([p['imagePlaneMm'][0]for p in points])))
    for column in [points[:split],points[split:]]:
        columns.append(dict(points=column,sourcePixelMean=np.mean([p['sourcePixel']for p in column],axis=0).tolist(),projectedXMeanMm=float(np.mean([p['imagePlaneMm'][0]for p in column])),projectedXMedianMm=float(np.median([p['imagePlaneMm'][0]for p in column])),projectedXRangeMm=[min(p['imagePlaneMm'][0]for p in column),max(p['imagePlaneMm'][0]for p in column)]))
    means=[c['projectedXMeanMm']for c in columns]; middle=sum(means)/2; modelCenter=19.05 if side=='front' else 21.6
    row=dict(sku=sku,side=side,photo=record['photo'],id=record['id'],sourceId='photo-'+str(record['photo']),sourceFile=Path(record['sourceFile']).name,sourceUrl=record['sourceUrl'],sourceSha256=record['sourceSha256'],originalFourHoleCentroidsPx=record['originalFourHoleCentroidsPx'],holeReprojectionErrorMm=record['holeReprojectionErrorMm'],referencePitchBasis=record['referencePitchBasis'],HsourceToRectified=H.tolist(),detectionROIrectifiedPx=[xmin,ymin,xmax,ymax],method='Carrier-interior component masks visually checked; metal or darkwell centers then remeasured with native unwarped pixels and mapped through own4hole homography. Appearance estimates, not mechanicalcenter/camera calibration.',feature='upper-silver-pin-tops' if side=='front' else 'lower-female-darkwell-projected-centroids',sampleCount=len(points),expectedNominalContacts=30,columns=columns,projectedCenterXmm=middle,projectedColumnPitchMm=means[1]-means[0],baselineRejectedOrRetainedCenterXmm=modelCenter,baselineProjectionResidualMm=middle-modelCenter)
    rows.append(row)
    print(sku,side,'nativeMean',[[round(z,3)for z in c['sourcePixelMean']]for c in columns],'X',[round(x,4)for x in means],'center',round(middle,4),'residual',round(middle-modelCenter,4),flush=True)
(folder/'pin-column-measurements.json').write_text(json.dumps(dict(schemaVersion='1',method='Original sourcepixels mapped through own4hole frame; 150upper silvercentroids,29–30usable lowerdarkwell centroids perSKU, lowcontrast omitted rather than invented. Baseline19.05/21.6 compare abc1717 only; no actual geometrycoordinates read. Uncalibrated camera/height/parallax; imageplane estimates, not manufacturerXYZ or physicalpin1/mating.',results=rows),indent=2)+'\n')
