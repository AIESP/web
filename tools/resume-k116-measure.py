#!/usr/bin/env python3
"""Own K116 visible holes, source44mm calibration and Mbus solder-foot datum.

Raw Hough proposals are explicitly rejected as finalhole truth: they include
raisedheader feet/printedglyphs and miss realdrills. Two largeblackleftfeatures
are raisedheads in ownobliques, not openbores. No previousSKU coordinates used.
"""
import hashlib,json
from pathlib import Path
import cv2,numpy as np
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1];PACKET=ROOT/'docs/platform/research/accessory-resume-original042/K116'
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def main():
 path=PACKET/'reference-photo-5.webp';im=Image.open(path).convert('RGB');image=np.asarray(im);g=cv2.cvtColor(image,cv2.COLOR_RGB2GRAY);assert im.size==(800,800)
 src=np.float32([[205,199],[609,199],[607,603],[203,603]]);world=np.float32([[-22,22],[22,22],[22,-22],[-22,-22]]);h=cv2.getPerspectiveTransform(src,world)
 def point(x,y):q=h @ np.array([x,y,1]);return(q[:2]/q[2]).tolist()
 proposed=cv2.HoughCircles(g,cv2.HOUGH_GRADIENT,1,13,param1=120,param2=14,minRadius=3,maxRadius=11)[0];proposed=[q.tolist()for q in proposed if 235<q[0]<635 and 224<q[1]<582]
 groups=[];seeds=[]
 def add(name,coords,radius):
  groups.append(dict(id=name,expectedCount=len(coords)));seeds.extend([(name,x,y,radius)for x,y in coords])
 add('central-drill-grid',[(289+23.18*i,283.5+23.25*j)for j in range(11)for i in range(10)],.48)
 add('top-bottom-branch-drills',[(x,y)for y,xs in[(245,[352,388,424,460]),(261,[359,382,429,452]),(539,[358,381,428,451]),(555,[351,387,423,460])]for x in xs],.48)
 add('unpopulated-mbus-adjacent-drills',[(x,238+23.25*j)for x in[533,625]for j in range(15)],.46)
 add('left-four-small-drills',[(248,y)for y in[463,491,528,555]],.46)
 add('four-large-edge-clearances',[(347,220),(465,220),(347,580),(465,580)],1.7)
 holes=[];uncertain=[]
 for i,(name,x,y,radius)in enumerate(seeds):
  # Only refine the reviewed sourcecentre within4pixels; do not allow a global
  # detector to turn neighbouringink/raisedSMTfeatures into new holes.
  ix,iy=round(x),round(y);yy,xx=np.mgrid[iy-4:iy+5,ix-4:ix+5];weights=np.maximum(0,90-g[iy-4:iy+5,ix-4:ix+5].astype(float))
  if weights.sum()<=300:
   assert i==100 and name=='central-drill-grid','Unreviewedbright/missingfeature: inspectsource rather than loweringthreshold'
   uncertain.append(dict(id='source-annular-feature-'+str(i),group=name,sourcePixel=[x,y],centerMm=point(x,y),radiusMm=radius,status='opening-unconfirmed',notes='Ownsource5 coremedian127 versus neighbouringdarkbores; realannularmark visible but openvsfilled core unresolved. Preservephotoappearance, no throughcut/PCBvoidclaim. No changedthreshold to force164holes.'));continue
  u=float((xx*weights).sum()/weights.sum());v=float((yy*weights).sum()/weights.sum());assert abs(u-x)<3 and abs(v-y)<3
  holes.append(dict(id='source-drill-'+str(i),group=name,sourcePixel=[u,v],centerMm=point(u,v),radiusMm=radius,radiusBasis='Innerdarkcore photo estimate, not plateddiameter standard/CAD.',radiusUncertaintyMm=.15))
 assert len(holes)==163 and len(uncertain)==1 and sum(q['expectedCount']for q in groups)==164
 feet=dict(sourceId='image-5',leftSmtFootCenterXpx=550.5,rightSmtFootCenterXpx=610.5,pcbPlaneCenterPixelX=580.5,pcbReferenceYpx=400,worldCenterMm=point(580.5,400),estimatedCenterXMm=round(point(580.5,400)[0],2),toleranceMm=.3,method='Own opposite visible PCB-level solderfoot columns, not raisedpin tips; independentlycalibrated by own44mm outerborecenters. 20.9mm universaldefault not used.',contacts=30,rows=2,columns=15,estimatedPitchMm=2.54,pitchUncertaintyMm=.08)
 record=dict(schemaVersion='1',sku='K116',sourceProposal='042',sourceId='image-5',sourceSha256=hashlib.sha256(path.read_bytes()).hexdigest(),calibration=dict(officialDimensionSourceId='image-6',sourceBoresPx=src.tolist(),worldBoresMm=world.tolist(),sourcePixelToWorldHomography=h.tolist(),toleranceMm=.25,method='Ownofficial44x44mm outermounting centers, independentfromraisedinnerfittedheads/header tips.'),sourceAnnularFeatureCount=164,photoSupportedInnerOpenDrillCount=163,openingUnconfirmedFeatures=uncertain,outerOfficialMountingBores=4,groups=groups,holes=holes,raisedBlackFeatures=dict(sourceIds=['image-0','image-4','image-5'],count=2,sourceCentersPx=[[224,304],[224,422]],worldCentersMm=[point(224,304),point(224,422)],classification='Two observedraisedblackfixedheads/retainers, not openbores. Exactfastenertype/hiddenstem/hiddenhole unknown.'),fittedSilverHeads=dict(count=4,sourcePixels=[[241,199],[574,199],[238,603],[570,603]],scope='Observedfittedheads, not outer44mm calibrationpoints. Hiddenlength/threadunknown.'),mbus=feet,rejectedDetector=dict(algorithm='HoughCircles dp1/minDist13/p1120/p214/r3..11 inreviewedROI',candidateCount=len(proposed),candidates=proposed,reason='Mixedtruebores withMbusraisedSMTfeet/printedglyphs and missed some realdrills; not finalcount. No historical166holeclaim inherited.'),limitations=['Holecenters/profile/radii are photo-bounded, not boardCAD or layer/copper/electricalverification.','NativeCAD remains unchanged; derivedcarrierfulloutline/thickness/pose stillUNKNOWN bounded by ownphotos/seats.'])
 write(PACKET/'measurements.json',record);canvas=im.copy();d=ImageDraw.Draw(canvas);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',8)
 for i,q in enumerate(holes):x,y=q['sourcePixel'];d.ellipse((x-5,y-5,x+5,y+5),outline='#e02020',width=1);d.text((x+5,y-6),str(i),font=font,fill='#3030dc')
 for x,y in record['raisedBlackFeatures']['sourceCentersPx']:d.rectangle((x-17,y-17,x+17,y+17),outline='#008000',width=2)
 for x,y in src:d.ellipse((x-10,y-10,x+10,y+10),outline='#04bacc',width=2)
 d.text((16,16),'163 innercuts(red);1 unconfirmedcore notcut;2 raisedheads(green);4outerbores(cyan)',font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',11),fill='black');canvas.save(PACKET/'source-hole-review.png');print('K116163source innercuts+1unconfirmedannulus+4outerbores,2blackraisedfeatures; mbusX',feet['worldCenterMm'][0])
if __name__=='__main__':main()
