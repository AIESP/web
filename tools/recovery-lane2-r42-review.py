#!/usr/bin/env python3
"""Reproduce source measurements after explicit fresh visual-review acknowledgement.

Manual observations were recorded against the new official gallery/drawings on
2026-11-27. A changed source size/detector result blocks rather than adjusts data.
This is source review only; no model/Three/CPU/1:1 acceptance is emitted here.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import cv2,numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];PACKET=ROOT/'docs/platform/research/accessory-recovery-lane2-r42'
s=importlib.util.spec_from_file_location('measure',Path(__file__).with_name('recovery-lane2-r42-measure.py'));measure=importlib.util.module_from_spec(s);s.loader.exec_module(measure)
TEXT={
 'M127':'主体有限预览，随附两支功能热电偶探头未建模。双路K型热电偶采集模块，MAX31855与STM32F030方案，用继电器交替采样；可配置I2C地址，9–24V直流输入。没有传感、隔离或电源模拟。',
 'M148':'EU868 LoRaWAN模块，RAK3172-8-SM-I及STM32WLE5，UART AT通信。天线采用独立未插合查看布局。公开派生照片仅遮样例唯一标识，品牌、认证和白纸边界保留。板级内部及插合未知，没有无线模拟。',
 'A014-C-V13':'仅适配Core2系列的M5GO Bottom2 v1.3底座，BMI270、PDM麦克风、十颗SK6812和500mAh电池。原位电池、六外盲孔及四中央盲孔依据本版本资料；隐藏深度为有界估计，没有充电、传感或灯光行为。',
 'M036':'BLDC驱动模块，STM32F405与DRV8301方案，12–24V输入。保留2P/3P 3.96mm及5P 2.54mm三个随附功能插头的未插合查看布局。5A为厂商峰值口径，没有电机、编码器、USB或电源行为。',
 'M031-B':'主体有限预览，随附功能天线及隐藏同轴路线未建模。COM.X NB-IoT模块采用SIM7020G，UART 115200，5–12V直流输入。主板白色印字面以自身照片校正，子板为有界UNKNOWN近似；没有无线、电源或GPIO路由模拟。'}
PHOTOS={'M127':list(range(9)),'M148':[7,8,10,11,12,13],'A014-C-V13':[1,3,4,5,6,7,8,9],'M036':list(range(7)),'M031-B':[1,4]}
def photo(folder,n):return next(f for f in folder.glob('photo-'+str(n)+'.*')if f.suffix!='.json')
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--private',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--ack-visual-review',action='store_true');a=p.parse_args();assert a.ack_visual_review,'Actually inspect new photos/drawings first'
 specs=json.load(open(PACKET/'parameters.json'));blue=json.load(open(PACKET/'historical-hole-blueprint.json'));cad=json.load(open(a.private/'cad/tree.receipt.json'));tree=json.load(open(a.private/'cad/tree.json'));assert tree['truncated']is False;rows={}
 for r in specs['products']:
  sku=r['sku'];private=a.private/sku;article=json.load(open(private/'article.json'));assert 'SKU:'+sku in article['text'];holes=[];m={};overrides={}
  for k in {'M127':['M127'],'M148':['M148'],'M036':['M036-row6','M036-row5']}.get(sku,[]):
   d=measure.detect_photo_holes(photo(private,blue[k]['photo']),blue[k]);holes+=d['holes'];m.setdefault('photoHoleMeasurements',[]).append(d)
  if sku!='M031-B':m['independentDrawingProjection']=measure.pdf_projection(private/'dimensions-pdf.pdf',sku)
  else:
   heads=[[1305,1014],[2433,603],[3089,1789],[1905,2255]];H=cv2.getPerspectiveTransform(np.float32(heads),np.float32([[-18,22],[18,22],[18,-22],[-18,-22]]));T=np.array([[18,0,460],[0,-18,460],[0,0,1]],float);im=cv2.imread(str(photo(private,4)));assert im.shape[:2]==(4444,4444);warp=cv2.warpPerspective(im,T@H,(920,920));gray=cv2.cvtColor(warp,cv2.COLOR_BGR2GRAY);_,_,stats,centers=cv2.connectedComponentsWithStats(np.uint8(gray<75)*255)
   for stat,(x,y)in zip(stats[1:],centers[1:]):
    px,py,w,h,area=stat;wx=(x-460)/18;wy=(460-y)/18
    if 400<area<1500 and 20<w<45 and 20<h<45 and ((-15<wx<-11 and -16<wy<-11)or(-5<wx<-1 and(-15<wy<-12 or -24<wy<-20))):
     q=np.linalg.inv(T@H)@np.array([x,y,1]);holes.append(dict(sourcePixel=(q[:2]/q[2]).tolist(),centerMm=[wx,wy],radiusMm=.8 if wx<-10 else .9))
   assert len(holes)==4,holes;overrides=dict(printReferenceHeads=heads,printMaskRects=[[17.4,-20,24.8,20],[-16,18,-6,21],[7,18,15,21],[-3,18,2,21],[-21,-18,-14,-7],[-13,-23,-8,-19],[10,-23,16,-19]],photos=dict(front=4,back=1,oblique=1))
   m['headCalibration']=dict(sourceId='photo-4',sourceSha256=hashlib.sha256(photo(private,4).read_bytes()).hexdigest(),sourceHeadPixels=heads,worldHeadCentersMm=[[-18,22],[18,22],[18,-22],[-18,-22]],method='New manual headcentres in1600px sourcepreview, mapped to4444px original;36x44mm pitch from targetPDF.',uncertainty='Head selection±6sourcepx; camera/lens/noncoplanarity unknown, not1:1.',sourcePixelToWorldHomography=H.tolist())
   m['photoHoleMeasurements']=[dict(method='Fresh connectedcomponents in18px/mm homography, explicit4 roundholeROIs; not text/solderpads.',threshold='gray<75',areaRange=[400,1500],widthHeightRange=[20,45],holes=holes)]
  m['holes']=holes;retain=['dimensions','dimensions-pdf','schematic','schematic-1','schematic-pdf']
  if sku=='M127':retain+=['protocol-pdf','mcu-datasheet']
  if sku=='M031-B':retain+=['linked-pdf-0']
  rows[sku]=dict(exactSkuConfirmed=True,galleryIndicesInspected=True,cadSearchCompleted=True,freshMeasurementsCompleted=True,title=article['title'],publicProductText=TEXT[sku],publicTables=[q for q in article['tables']if q['heading']=='Specifications'],photoSizesPx={f'photo-{n}':list(Image.open(photo(private,n)).size)for n in PHOTOS[sku]},retainPhotoIds=[f'photo-{n}'for n in PHOTOS[sku]],retainSourceIds=retain,recipeOverrides=overrides,measurements=m,cadSearchEvidence=dict(originalAcquisition=cad,completeTree=True,truncated=False,fixedCommit='18de3bb3087ea617c38642ba3eedd10dc9f17cbf',exactSkuMatches=[x['path']for x in tree['tree']if sku.lower()in x['path'].lower()],relatedRejected='OtherSKU U133 UnitKmeter/U181 UnitBLDC/U184 LoRaWAN are not targetModule CAD. No target Structure or embeddedKiCad match in frozen complete tree; no exactCAD obtained. Not proof CAD never exists elsewhere.'),freshVisualReviewNotes=['ExactSKU gallery, Includes, open mouth and own2D drawing manually inspected. Source review not calibrated photo/model acceptance.','Drawings may omit maleheaders or show boardlayout different from actual photo; no nonuniform scaling.','M148 only selectedphotos7/8/10/11/12/13 retained;8 redacted. M031-B hero0 with samplemodule identifiers not public-retained; daughtercarrier remains UNKNOWN.','ActualThree/CPU/schema/everyoutput verification pending separately.'])
  print(sku,len(holes),'new sourceholes')
 a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
