#!/usr/bin/env python3
"""Replace inferred drive cuts by each SKU's unchanged source-visible metal face.

The image is an appearance record, not a measured recess profile or screw standard.
Original manufacturer geometry, connectors and prior acceptance evidence are retained.
"""
import copy, datetime, hashlib, importlib.util, json, math, pathlib, shutil
import cv2
import numpy as np
from PIL import Image, ImageDraw

R = pathlib.Path(__file__).resolve().parents[1]
IDS = ['m5stack-unit-'+s for s in ['rgb-u003','pir-u004','angle-u005','hub-u006','button-u027']]
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
def put(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n')

def fit_source(image):
    w,h=image.size
    box=[int(w*.43),int(h*.48),int(w*.57),int(h*.65)]
    gray=cv2.cvtColor(np.asarray(image.crop(box).convert('RGB')),cv2.COLOR_RGB2GRAY)
    mask=cv2.morphologyEx(np.uint8(gray<210)*255,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3)))
    contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    hits=[]
    for contour in contours:
        if len(contour)<10: continue
        (x,y),(a,b),angle=cv2.fitEllipse(contour)
        if min(a,b)<20: continue
        ratio=cv2.contourArea(contour)/(math.pi*a*b/4)
        if .95<ratio<1.05 and max(a,b)/min(a,b)<1.05:
            hits.append({'centerPixels':[x+box[0],y+box[1]],'axesPixels':[a,b],'angleDegrees':angle,'contourToEllipseAreaRatio':ratio})
    assert len(hits)==1,hits
    return {'sourcePixels':[w,h],'roiXYXY':box,'thresholdGrayLessThan':210,'morphologyCloseEllipsePixels':[3,3],'fit':hits[0]}

def prepare(id):
    A=R/'web/platform/assets'/id
    D=R/'docs/platform/evidence'/id/'head-visible-face-correction'
    D.mkdir(parents=True,exist_ok=True)
    rp=A/'legacy-a-visual-recipe.json'
    recipe=json.loads(rp.read_bytes())
    assert not any(p['id']=='rear-head-source-visible-face' for p in recipe.get('additionalDerivedParts',[])),'Apply once'
    for src,name in [(A/'model.json','pre-correction-model.json'),(A/'model-plan.json','pre-correction-model-plan.json'),(rp,'pre-correction-recipe.json'),(R/'web/platform/knowledge'/(id+'.json'),'pre-correction-knowledge.json')]:
        assert not (D/name).exists(),name
        shutil.copyfile(src,D/name)
    source=next(s for s in recipe['newSources'] if s['id']=='legacy-a-back-photo')
    imageFile=A/source['archiveName']
    assert sha(imageFile)==source['sha256']
    image=Image.open(imageFile).convert('RGB')
    fit=fit_source(image)
    cap=next(p for p in recipe['additionalDerivedParts'] if p['id']=='rear-head-shallow-detail')
    oldCap=copy.deepcopy(cap)
    assert len(cap['geometry']['holesMm'])==1
    cap['geometry']['holesMm']=[]
    cap['notes']='Retained bounded metal cap and existing head support. Previous inferred cross-shaped cut removed; drive standard and recess depth are unknown. Own unchanged rear photograph records visible appearance on a separate metal face.'
    radius=max(math.hypot(x,y) for x,y in cap['geometry']['outlineMm'])-.04
    cx,cy=fit['fit']['centerPixels']; w,h=fit['sourcePixels']
    innerPixels=min(fit['fit']['axesPixels'])/2-1.5
    pixelsPerMm=innerPixels/radius
    g=cap['geometry']; center=[*g['centerMm']]
    center[2]-=g['depthMm']/2+.01
    face={'id':'rear-head-source-visible-face','kind':'photo-surface','role':'fastener','texture':source['archiveName'],'basis':'image-measurement','sourceIds':['legacy-a-back-photo'],'geometry':{'outlineMm':[[radius*math.cos(i*2*math.pi/48),radius*math.sin(i*2*math.pi/48)]for i in range(48)],'holesMm':[],'centerMm':center,'side':'back','uvFromMm':[-pixelsPerMm/w,0,cx/w,0,pixelsPerMm/h,1-cy/h]},'notes':'Own original image projected only inside the fitted metal head, with 1.5 source-pixel inner margin and 0.04mm cap-rim margin. Back-view X is mirrored and image Y is inverted by UV/flipY. 0.01mm rendering offset from retained cap; no paper, inferred drive geometry, physical fit or lighting calibration claim.'}
    recipe['additionalDerivedParts'].append(face)
    group=next(g for g in recipe['inspectionGroups'] if cap['id'] in g['parts'])
    group['parts'].append(face['id'])
    recipe['builderFile']='rebuild-m5-legacy-visual-review-v6.py'
    recipe['updatedAt']=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    # The current fact must not continue reporting the superseded inferred cut.
    value=recipe['reviewFact']['value']
    value.pop('visibleHeadRefinement',None)
    if isinstance(value.get('visibleHeadAdded'),dict):
        for key in list(value['visibleHeadAdded']):
            if any(word in key.lower() for word in ['cross','angle','arm','width']):value['visibleHeadAdded'].pop(key)
    value['visibleHeadSurfaceCorrection']={'previousDriveCut':'Removed inferred cross cut; no substitute drive standard inferred.','currentAppearance':'Source-visible metal-face photograph from this exact SKU.','driveStandard':None,'recessDepthMm':None,'capGeometryRetainedExceptInferredCut':True,'photoIsPaper':False,'renderingOffsetMm':.01}
    recipe['reviewFact']['method']='Retained own-source acquisition and native geometry, independently enlarged the visible head and fitted its metal boundary. Source image projected on a clipped metal face; physical recess shape/depth and fastener standard remain unknown. Separate actual scene, offline and CPU checks bind the corrected final assets.'
    put(rp,recipe)
    cropRadius=max(fit['fit']['axesPixels'])/2+6
    cropBox=[int(cx-cropRadius),int(cy-cropRadius),int(cx+cropRadius),int(cy+cropRadius)]
    image.crop(cropBox).resize((320,320)).save(D/'own-source-head-detail.png')
    put(D/'source-head-fit.json',{'schemaVersion':'1','id':id,'sourceFile':source['archiveName'],'sourceSha256':sha(imageFile),'sourceAcquisition':source,'fit':fit,'metalInnerMarginPixels':1.5,'mappedRadiusMm':radius,'mappingPixelsPerMm':pixelsPerMm,'displayCropXYXY':cropBox,'displayCropMethod':'Original-pixel rectangular crop enlarged with Pillow default resampling, comparison only; model directly uses unchanged original source file.','previousCap':oldCap,'correctedFace':face,'scope':'Visual correction only; zero new target credit, no new electrical/guest/physical-fit claim.'})
    return id

if __name__=='__main__':
    for id in IDS: print(prepare(id))
