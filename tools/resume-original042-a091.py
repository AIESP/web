#!/usr/bin/env python3
"""Fresh A091 source-bounded preview. No network; no inherited Atom housing.

prepare retains the reviewed exactSKU sources and records all generator hashes.
build requires those source/generator hashes and writes all outputs offline.
Dimensions/profile/hidden depth are separately bounded estimates, not fit CAD.
"""
import argparse,copy,importlib.util,json,math,shutil
from pathlib import Path
import cadquery as cq
import cv2,numpy as np,trimesh
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
ID='m5stack-atomic-poe-base-a091'
PACKET=ROOT/'docs/platform/research/accessory-resume-original042/A091'
spec=importlib.util.spec_from_file_location('lane2common',Path(__file__).with_name('accessory-model-lane2-common.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
box=c.box;cyl=c.cylinder
def prepare():
 out=ROOT/'web/platform/assets'/ID;out.mkdir(parents=True,exist_ok=True)
 manifest=json.load(open(PACKET/'source-manifest.json'));original=manifest['originalHttpAcquisitions'];sources=[];retained=[]
 aliases={'docs-original':'docs','image-6':'schematic','image-7':'dimensions',**{'image-'+str(n):'photo-'+str(n)for n in [0,1,3,4,5]}}
 for source in original:
  if source['id']not in aliases:continue
  s=copy.deepcopy(source);s['originalAcquisitionId']=s['id'];s['id']=aliases[s['id']];sources.append(s)
 sources+=json.load(open(PACKET/'software-links.json'))['links']
 for d in manifest['publicDerivatives']:
  file=d.get('file',d.get('archiveName'));src=PACKET/file;assert c.digest(src)==d['sha256'];shutil.copyfile(src,out/file);retained.append(dict(id=d['id'],file=file,sha256=d['sha256'],originalSourceId=aliases.get(d.get('sourceId',d.get('originalSourceId')))))
 for file in ['source-review.json','source-manifest.json','source-checkpoint.json','software-links.json']:
  shutil.copyfile(PACKET/file,out/file);retained.append(dict(id=file.removesuffix('.json'),file=file,sha256=c.digest(out/file)))
 plan=dict(schemaVersion='1',id=ID,sku='A091',sourceProposal='042',status='fresh-reviewed-source-approximation',sourceTransform=dict(matrixRows=np.eye(4).tolist(),unit='mm',notes='Procedural local coordinates only; no manufacturer mesh transformed.'),nativeComponents=[],retainedSources=retained,sourceDerivatives=manifest['publicDerivatives'],generators=[dict(file='tools/'+p.name,sha256=c.digest(p))for p in [Path(__file__),ROOT/'tools/accessory-model-lane2-common.py']],provenance=dict(sources=sources,manufacturerCadAudit=dict(commit='98f478a296bf1cd28f1adf86e13a711c9ebe02fa',file='docs/platform/research/accessory-resume-original042/shared-cad-audit/fresh-cad-audit.json',sha256=c.digest(PACKET.parent/'shared-cad-audit/fresh-cad-audit.json'),result='No exactA091 path in this freshly fetched complete1002entry official hardwaretree; not global CAD absence.'),license='Manufacturer source photography/documents retain original copyright; no additional image redistribution license verified. Procedural approximation code follows project license, without transferring it to photographs.'),interfaceReview=dict(allowConnections=False,localPin1='unknown',mating='unknown',electrical=dict(protocol='W5500 SPI /10-100Ethernet; IEEE802.3af idlepair PoE',documentedHosts=['Atom-Lite','Atom-Matrix','AtomS3','AtomS3-Lite'],controllerIncluded=False,sourceIds=['docs','schematic','photo-0'])),limitations=['仅外观有限预览，没有客体 Ethernet/PoE/SPI 行为、固件或实机验证。','触点局部 pin1、键槽、插深、插合及隐藏接线未知；禁止显示已连接线缆。','主板为局部 UNKNOWN 载板，真实全轮廓、布局、层叠和隐藏器件未知。','厂家外形标称24×64×17.5mm；壁厚、孔深、RJ45和触点轮廓为本型号照片有界估计，不代表1:1或物理插合。','尺寸图中的已安装ATOM不随底座附送；其USB-C/Grove不是底座接口。'],modelCompleteness=dict(status='partial',fullIncludedProductModeled=False,reason='Own-source bounded exterior and exposed connectors, explicit partialUNKNOWN interior; hidden enclosure/connector/PCB detail not manufacturer CAD.'))
 plan['freshMeasurements']=dict(frontPhoto=dict(file='reference-photo-3.webp',pixels=[800,800],boreCentersPx=[[325,520],[477,520]],boreCentersMm=[[-8,-12],[8,-12]],scaleXPxPerMm=9.5,lowerEndPx=713,scaleYPxPerMm=9.65,toleranceMm=.4),official=dict(overallMm=[24,64,17.5],lowShelfMm=8,mountingBoreDiameterMm=4.85,mountingBoreCenterSpacingMm=16,mountingBoreYFromLowerEndMm=20,cornerRadiusMm=3,sourceIds=['dimensions']),photoEstimates=dict(highFaceYMinMm=-8,frontLabelCrop=[293,134,507,426],frontLabelSizeMm=[22,30],frontLabelCenterMm=[0,12.2,17.5],backLabelCrop=[297,565,501,662],backLabelSizeMm=[21,10],backLabelCenterMm=[0,-21.9,0],contactCentersXMm=[-7.8,7.8],contactPitchMm=2.56,contactDiameterMm=.65,contactTopZMm=10.3,contactToleranceMm=.6,headerInsulatorBlocks=False,unknownCarrierMm=[20,20,1],unknownCarrierCenterMm=[0,-20.5,4.7],hiddenDepthToleranceMm=1.0),hook=dict(sourceId='photo-4',cropPx=[362,224,434,311],darkThreshold=64,approximationEpsilonPx=.45,backPixelToWorld='x=-(pixelX-397)/9.65; y=32-(pixelY-85)/9.85',cutDepthMm=1.7,hiddenDepthUnknown=True),rj45=dict(sourceIds=['photo-1','photo-4','photo-5'],mouthNormal=[0,1,0],mouthYMm=32,widthMm=12,heightMm=10.5,depthMm=9,profileToleranceMm=1.2,keyRecessMm=[4.8,1.5],rearVisibleEnds=8,sideChannels=2,frontVisibleSpringContacts=8,localPin1='unknown'))
 c.write(out/'model-plan.json',plan);print('PREPARED',out)
def add(b,name,g,role='component',color='#333b34',source=None,**kw):return b.add(name,g,role,color,source or['photo-0','photo-3'],'exact-target drawing/photo approximation',**kw)
def sphere(r,origin):return cq.Workplane('XY').sphere(r).translate(origin)
def wire_segment(a,q,r):
 v=np.array(q)-a;length=np.linalg.norm(v);m=trimesh.creation.cylinder(radius=r,height=length,sections=12);m.apply_transform(trimesh.geometry.align_vectors([0,0,1],v/length));m.apply_translation((np.array(a)+q)/2);return m
def hook_cut(source):
 image=np.asarray(Image.open(source).convert('RGB'));crop=image[224:311,362:434];gray=cv2.cvtColor(crop,cv2.COLOR_RGB2GRAY);contours,_=cv2.findContours(np.uint8(gray<64)*255,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);cuts=[];records=[]
 for contour in contours:
  if cv2.contourArea(contour)<15:continue
  poly=cv2.approxPolyDP(contour,.45,True).reshape(-1,2);world=[[-(float(x)+362-397)/9.65,32-(float(y)+224-85)/9.85]for x,y in poly];g=cq.Workplane('XY').polyline(world).close().extrude(1.7).translate((0,0,-.1));cuts.append(g);records.append(dict(pixelContour=poly.tolist(),worldMm=world))
 assert len(cuts)==3,('Own split hook must contain3 source darkregions',len(cuts));return cuts,records
def actual_paper_mask(im,a,d):
 d.rectangle((0,0,im.width,im.height),fill=0);d.rounded_rectangle((2,2,im.width-3,im.height-3),radius=18,fill=255)
def build(output):
 source=ROOT/'web/platform/assets'/ID;plan=json.load(open(source/'model-plan.json'))
 for g in plan['generators']:assert c.digest(ROOT/g['file'])==g['sha256'],g['file']
 b=c.Builder(ROOT,ID,output);f=plan['freshMeasurements'];front=[];back=[];pcb=[];port=[]
 # Own stepped silhouette, with actual open interior. No controller ports.
 lower=box(24,64,6.5,r=3).cut(box(21,61,5.1,1.5,r=2))
 upper=box(24,64,1.5,6.5,r=3).union(box(24,40,9.5,8,12,r=3)).cut(box(20.8,37,9.4,6.4,12,r=2))
 for x in [-8,8]:
  lower=lower.union(cyl(3.55,6.5,0,x,-12)).cut(cyl(2.425,18,-.1,x,-12)).cut(cyl(3.05,1.1,-.1,x,-12))
  upper=upper.cut(cyl(2.425,18,-.1,x,-12)).cut(cyl(3.05,1.1,7.1,x,-12))
 for x in [-5.08,0,5.08]:
  for y in [-7.5,31]:upper=upper.cut(box(2.2,3,3.1,14.5,y,x))
 # The source RJ45 mouth is a real cavity on+Y. Cut BOTH physical shell pieces.
 mouth=box(14.4,11,14,-.1,30.5).union(box(5.2,11,1.5,13.9,30.5))
 lower=lower.cut(mouth);upper=upper.cut(mouth)
 cuts,records=hook_cut(source/'reference-photo-4.webp')
 for g in cuts:lower=lower.cut(g)
 # Two side channels and lower static latch, backed by actual cavities.
 for x in [-11.4,11.4]:lower=lower.cut(box(1.5,6.5,2.7,-.1,20.3,x))
 lower=lower.cut(box(4.5,3.5,2.5,-.1,-31))
 back.append(add(b,'shell-back-floor',lower,'shell','#777b73',['photo-1','photo-4','dimensions'],notes='Source-specific floor/walls. Floor1.5mm/hiddenwalls estimated; split hook traced from actualphoto4 darkvoid contours, not generickeyhole.'))
 # Independent round sourcefeature is only a blind recess, never input.
 upper=upper.cut(cyl(1.15,.95,7.15,0,-20)).cut(cyl(2.05,.45,7.65,0,-12))
 for x,count,first in [(-7.8,4,-20),(7.8,5,-17.44)]:
  for i in range(count):upper=upper.cut(cyl(.44,1.8,6.4,x,first-i*2.56))
 front.append(add(b,'shell-stepped-front',upper,'shell','#7a7d75',['photo-0','photo-3','dimensions'],notes='Own24x64 steppedfront;6visible slots and contactbores. Smallcentral recess identityunknown, nobuttonbinding.'))
 head=cyl(1.55,.48,7.8,0,-12).cut(cq.Workplane('XY').polygon(6,1.9).extrude(.35).translate((0,-12,8)))
 front.append(add(b,'observed-fitted-silver-head',head,'fastener','#b5b9ae',material=dict(metalness=.8,roughness=.28),notes='One observed fittedhead; no guessedthread/hiddenlength.'))
 for x in [-11.4,11.4]:back.append(add(b,'source-static-side-tongue-'+str(x),box(.7,5.8,2.0,.2,20.3,x),'shell','#777b73',['photo-4','photo-5'],notes='Own visiblegray centraltongue inside each sidechannel. Staticboundedprofile, hiddenhinge/flexunknown; noinput.'))
 back.append(add(b,'source-static-bottom-clip',box(2.2,2.4,.8,.15,-30.8),'component','#656b62',['photo-4'],notes='Source lowerstaticclip; pose/profileestimate, noinput.'))
 # Real source paper only; no recoloredplastic/photo background baked in.
 paper=b.photo(3,'front-real-paper.webp',f['photoEstimates']['frontLabelCrop'],mask=actual_paper_mask);front.append(b.label('front-real-paper',paper,[22,30],[0,12.2,17.5],source_ids=['photo-3'],notes='Own exactpaper crop; unchangedRGB +roundedalpha, supported byhighflatface. No GUI/screen.'))
 paper=b.photo(4,'back-real-m5stack-paper.webp',f['photoEstimates']['backLabelCrop'],mask=actual_paper_mask);back.append(b.label('back-real-paper',paper,[21,10],[0,-21.9,0],[0,math.pi,0],['photo-4'],notes='Own existingbackflatface; realM5STACK upright inbackview. No artificiallanding or bodybackground.'))
 # Minimal partial carrier, contactfootprint sourcebounded. Fullboard remainsunknown.
 board=box(20,20,1,4.2,-20.5,r=1)
 for x in [-8,8]:board=board.cut(cyl(3.15,1.3,4.1,x,-12))
 pcb.append(add(b,'pcb-partial-unknown',board,'pcb','#40584a',['docs','photo-3'],notes='Internal partialcarrier20x20x1mm inferred from lowpad volume only; trueoutline/color/layers/layout unknown. Not physicalboardCAD.'))
 for x,count,first in [(-7.8,4,-20),(7.8,5,-17.44)]:
  for i in range(count):
   y=first-i*2.56;post=cyl(.325,5.1,5.2,x,y);pcb.append(add(b,f'exposed-round-post-{x}-{i}',post,'contact','#b6b9ae',material=dict(metalness=.85,roughness=.25),notes='Ownhero independent roundprojectingmetalpost, not genericblackheaderblock. Diameter/tipheight and matingunknown±.6mm.'))
 pcb.append(b.annotation('pcb-unknown-front',[13,2.6],[0,-24.5,5.2]));pcb.append(b.annotation('pcb-unknown-back',[13,2.6],[0,-24.5,4.2],[0,math.pi,0]))
 # Source-specific nonrecolor blackRJ45retainer with eight visible springs/ends.
 ret=box(14.2,9,14,1,27.5).cut(box(12,10,10.5,3.5,28.2)).cut(box(4.8,10,1.5,2,28.2))
 for x in [-5.15,5.15]:ret=ret.cut(box(1.5,6.5,2.2,.9,28.3,x))
 port.append(add(b,'rj45-black-retainer',ret,'connector','#20251f',['photo-1','photo-4','photo-5'],notes='Hollowretainer and two sourcebackchannels; no certifiedmanufacturerconnectorpart/depth/key/pin1.'))
 for i in range(8):
  x=(i-3.5)*1.02;g=wire_segment([x,24.8,13.7],[x,30.8,11.4],.17)
  port.append(add(b,'rj45-mouth-spring-'+str(i),g,'contact','#b8bbae',['photo-5'],material=dict(metalness=.8,roughness=.3),notes='Only ownvisible eightcontactslopes retained; unknownhiddenconnection to separatebackends omitted, no guessedbendroute/signalpositionbinding.'))
  port.append(add(b,'rj45-back-end-'+str(i),box(.42,4.1,.65,.85,27.8,x),'contact','#b8bbae',['photo-4'],material=dict(metalness=.8,roughness=.3)))
 b.checks.append(dict(name='own source hook contour retention',sourceId='photo-4',regionCount=len(records),contours=records,**{'pass':True}))
 groups=[dict(id='front-case-assembly',parts=front,offsetMm=[0,0,18],notes='Frontcase+actualpaper+fittedhead, viewingseparation only.'),dict(id='back-case-assembly',parts=back,offsetMm=[0,0,-12],notes='Backfloor+paper+staticclip, unknownfloor/cavitydepth estimates.'),dict(id='partial-board-contact-assembly',parts=pcb,offsetMm=[0,-7,9],notes='All nine posts remainrigid with estimatedpartialcarrier, no realteardownclaim.'),dict(id='rj45-inspection-assembly',parts=port,offsetMm=[0,8,0],notes='Retainer/springs/ends remainrigid, actualhiddenboardattachmentunknown.')]
 for g in groups:g['sourceIds']=['docs','photo-0']
 return b.finish([24,64,17.5],[('front',3),('back',4),('oblique',0),('port',5)],groups,[],extra=dict(status='visual-only',completeness=plan['modelCompleteness'],sourceProposal='042'))
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['prepare','build']);p.add_argument('--output',type=Path);a=p.parse_args()
 if a.action=='prepare':prepare()
 else:
  assert a.output,'explicit output required';print(build(a.output))
