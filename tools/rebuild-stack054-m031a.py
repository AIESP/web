#!/usr/bin/env python3
"""Own-source COMX LTE exterior/card/antenna; no modem/host/radio execution."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,Polygon,LineString,box as rectangle
from shapely.ops import unary_union
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-comx-lte-m031-a'
spec=importlib.util.spec_from_file_location('frozen_k012_generic_helpers',R/'tools/rebuild-stack051-k012c.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base);common=base.common
assert common.digest(R/'tools/rebuild-stack051-k012c.py')=='cc33fb422e76ecfe7ba307126acfb3fee8a067d7cd88f9fcd42be545d0df1403'
Builder=base.PoEBuilder;box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest;UV=[1/60,0,.5,0,1/60,.5]
def rounded(w,h,r):return rectangle(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def tube_x(r,h,x,y,z):return cyl(r,h).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def tube_y(r,h,x,y,z):return cyl(r,h).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(out):
 a=Builder(R,ID,out);P=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]]);H={};registrations=[]
 definitions=[(0,[[218,249],[583,249],[585,615],[219,615]],[[-22,22],[22,22],[22,-22],[-22,-22]],'own-front-rectified.webp'),(1,[[193,237],[575,237],[575,618],[195,618]],[[22,22],[-22,22],[-22,-22],[22,-22]],'own-carrier-back-rectified.webp'),(2,[[206,246],[591,244],[594,630],[209,631]],[[22,22],[-22,22],[-22,-22],[22,-22]],'own-modem-outer-rectified.webp')]
 for n,px,mm,file in definitions:H[n]=cv2.getPerspectiveTransform(np.float32(px),np.float32(mm))
 def point(n,x,y):return cv2.perspectiveTransform(np.float32([[[x,y]]]),H[n])[0,0].tolist()
 green_px=[[415,334],[784,334],[784,855],[449,855]];green_mm=[point(0,*p)for p in[[285,264],[517,264],[519,600],[308,600]]];H[5]=cv2.getPerspectiveTransform(np.float32(green_px),np.float32(green_mm));definitions.append((5,green_px,green_mm,'own-green-card-rectified.webp'))
 for n,px,mm,file in definitions:
  im=np.array(Image.open(a.photo_path(n)).convert('RGBA'));texture=cv2.warpPerspective(im,P@H[n],(1200,1200));Image.fromarray(texture).save(a.out/file,lossless=True);rec=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarksPx=px,landmarkMm=mm,matrixSourceToMm=H[n].tolist(),matrixMmToPixels=P.tolist(),method='Independent own44mm hole registration per mainface; green-card9+4 geometricpad-pattern correspondence only, not electricalpinmap or physicalmate.',uncertaintyMm=1.5);a.textures.append(rec);registrations.append(rec)
 raw=np.array(Image.open(a.photo_path(1)).convert('RGB'));cyan=(raw[:,:,0]<90)&(raw[:,:,1]>80)&(raw[:,:,2]>110)&(raw[:,:,2]>raw[:,:,1]*1.1);contours,_=cv2.findContours(cyan.astype('uint8'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);annotation=[]
 for c in contours:
  if cv2.contourArea(c)<1:continue
  q=cv2.perspectiveTransform(c.astype('float32'),H[1]).reshape(-1,2);poly=Polygon(q).buffer(0)
  if not poly.is_empty:annotation.append(poly.buffer(.12))
 annotation=unary_union(annotation)
 def surface(name,file,region,z,refs,back=False,role='source-visible-board-face',clip=None):
  if clip is not None:region=region.difference(clip)
  region=region.buffer(-.0002) # Conservativephoto-onlygap, avoids touchingcomponent-cutout holes; carrier is unchanged.
  regions=[region]if region.geom_type=='Polygon'else list(region.geoms)
  keys=[]
  for i,p in enumerate(regions):
   if p.area<=.03:continue
   key=name if len(regions)==1 else name+'-'+str(i);a.surface(key,file,p,[0,0,z],UV,refs,back=back,role=role);keys.append(key)
  return keys
 upper_x=[17.80,20.34];upper_y=.25;rear_x=[18.50,21.04];rear_y=-.1
 top_pixels=[(x,264)for x in[285,306,328,349,391,412,475,496,517]];bottom_pixels=[(x,600)for x in[308,329,498,519]];top_contacts=[point(0,*p)for p in top_pixels];bottom_contacts=[point(0,*p)for p in bottom_pixels];custom=top_contacts+bottom_contacts
 green_corners=[point(5,*p)for p in[[392,315],[805,315],[805,883],[392,883]]];green=Polygon(green_corners)
 write(a.out/'source-registration.json',dict(transforms=registrations,upperSourceCount=30,upperBarePostsNoBlackLongInsulator=True,upperRowsXmm=upper_x,upperRowCenterYmm=upper_y,upperHeightEstimateMm=6.0,rearRowsXmm=rear_x,rearRowCenterYmm=rear_y,poseAndDepthUncertaintyMm=1.5,customGeometricContactXYmm=custom,customObservedCounts=[9,4],customPhysicalPinRoles='UNKNOWN',greenOutlineMm=green_corners,antennaEnvelopeEstimateMm=dict(paddleLength=90.0,paddleWidth=12.0,thickness=5.5,neckLength=20.1),antennaEstimateUncertainty='Approx±20%, source attachedphotos, not measuredmanufacturerantennaCAD',sourceCaseMm=[54,54,13.2],sourceSMAExtensionMm=9,identityPanelSourcePixelsAllZero=True,blueAnnotationPixelCount=int(cyan.sum()),physicalMating=False))
 refs=['docs','dimensions','photo-0','photo-6'];corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-18.2,18.2]for y in[-22,22]]
 frame=box(54,54,13.2,z=-6.6,r=5).cut(box(50.2,50.2,14,z=-7,r=3.2))
 for x,y in corners:frame=frame.union(cyl(3.0,13.2,z=-6.6,x=x,y=y))
 for x,y in heads:frame=frame.union(cyl(1.7,13.2,z=-6.6,x=x,y=y))
 for x,y in corners:frame=frame.cut(cyl(1.55,15,z=-7.5,x=x,y=y))
 for x,y in heads:frame=frame.cut(cyl(.65,15,z=-7.5,x=x,y=y))
 frame=frame.cut(tube_y(2.7,5,-3,-29,4.15)).cut(tube_x(3.0,5,-29,-14,-.8)).cut(tube_y(3.15,5,5,24,-2.4))
 for x in[4.0,5.5,7.0]:frame=frame.cut(box(.6,5,3.2,z=1.5,x=x,y=-26,r=.24))
 a.add('comx-open-frame',frame,'shell','#232722',refs,notes='Own case13.2, trueaudioUcut/3ventslits/DC/SMAopenings; hiddenboss support estimates, no completefactoryCAD.');frame_ids=['comx-open-frame']
 # Actual case name patch from antenna alternate photograph, pose remainsestimated.
 file=a.photo(4,'own-case-com-lte-label.webp',quad=[403,650,404,690,488,647,485,613],pixels=(750,255));name='case-own-com-lte-label';a.label(name,file,[30,10.2],[27.012,5,-.65],[0,math.pi/2,math.pi/2],['photo-4'],notes='Own source casepaper crop only; pixelregion/pose checked with currentCPU, not substituteprintedfont.');frame_ids.append(name)
 pcb=rounded(50.1,50.1,3.1)
 for x,y in corners:pcb=pcb.difference(Point(x,y).buffer(1.60,resolution=24))
 for x,y in heads:pcb=pcb.difference(Point(x,y).buffer(.72,resolution=20))
 a.pcb('pcb-main',pcb,1.2,[0,0,6.0],'#29312a',refs,[10,2.5],[-8,8]);front=pcb.buffer(-.06)
 for i,(x,y)in enumerate(heads):
  front=front.difference(Point(x,y).buffer(1.7,resolution=24));key='main-silver-head-'+str(i);a.add(key,cyl(1.5,1.1,z=6.6,x=x,y=y),'fastener','#bfc3b8',['photo-0','photo-6']);frame_ids.append(key);frame_ids+=surface(key+'-source-face','own-front-rectified.webp',Point(x,y).buffer(1.3,resolution=24),7.71,['photo-0'],role='fastener')
 for row,x in enumerate(upper_x):
  for i in range(15):
   y=upper_y+17.78-i*2.54;front=front.difference(rectangle(x-.68,y-.68,x+.68,y+.68));pin=box(.58,.58,6,z=6.6,x=x,y=y).union(box(1.04,1.04,.16,z=6.6,x=x,y=y,r=.18));a.add(f'upper-bare-post-{row}-{i}',pin,'contact','#c2c6b9',['photo-0','photo-6'],notes='Thirty own visiblebare silverposts with solderfeet; no inheritedM139blackinsulator.6mm height sourceestimated±1.5, no localpin1/hostmate certified.')
 for i,(x,y)in enumerate(custom):
  front=front.difference(rectangle(x-.65,y-.65,x+.65,y+.65));a.add('custom-front-solder-cap-'+str(i),box(.96,.96,.13,z=6.6,x=x,y=y,r=.15),'contact','#c4c8b8',['photo-0','photo-5'],notes='Observed13low source soldercaps, not a second genericMBus or miniPCIe.')
 surface('main-own-white-front','own-front-rectified.webp',front,6.61,['photo-0','dimensions'])
 socket=box(5.35,38.6,8.5,z=-3.1,x=sum(rear_x)/2,y=rear_y,r=.22)
 for x in rear_x:
  for i in range(15):socket=socket.cut(box(1.04,1.04,7.95,z=-3.11,x=x,y=rear_y+17.78-i*2.54,r=.07))
 a.add('rear-thirty-socket',socket,'connector','#1c251e',['photo-1','photo-2','dimensions'],notes='Own two15rows visiblewells, source back separately registered; estimatedheight/hiddencontact, no physicalmate.')
 component_ids=[];green_ids=['pcb-modem'];package_ids=[];antenna_ids=[]
 def add_component(name,shape,color,refs=['photo-1'],group=component_ids,**extra):a.add(name,shape,'component',color,refs,**extra);group.append(name)
 # DC5521 sourceinput, circularmouth and distinct centercontact.
 dc=box(10.0,11.0,10.0,z=-4.6,x=-22,y=-14,r=.32).cut(tube_x(2.75,7.3,-27.05,-14,-.8));add_component('dc5521-housing',dc,'#202820',['photo-1','photo-6','docs']);a.add('dc5521-visible-center-contact',tube_x(.98,3.8,-24.3,-14,-.8),'contact','#bcc3ae',['photo-6','docs']);component_ids.append('dc5521-visible-center-contact')
 # Audio source3.5mm mouth; hiddenTRS/TRRS/switchcontact mapping is unknown.
 audio=box(6.0,10.0,4.0,z=1.4,x=-3,y=-20.8,r=.2).cut(tube_y(1.75,7.0,-3,-25.85,4.15));add_component('headphone-dark-back-housing',audio,'#19231b',['photo-1','photo-6','schematic']);rim=tube_y(2.7,1.2,-3,-27,4.15).cut(tube_y(1.75,1.4,-3,-27.1,4.15));add_component('headphone-visible-mouth-rim',rim,'#272f26',['photo-6','dimensions']);
 # Sourcecase SMAhardware only, no RP/gender/contact/threadcertification.
 shaft=tube_y(3.10,9,5,27,-2.4).cut(tube_y(1.7,9.2,5,26.9,-2.4));a.add('sma-visible-outer-shaft',shaft,'connector','#ba9b45',['photo-6','dimensions'],notes='SMAstated, own9mm extension. Rings are sourceappearance, no approvedthread/RPvariant/mating.');
 for i in range(8):a.add('sma-appearance-ridge-'+str(i),tube_y(3.24,.22,5,30+i*.72,-2.4).cut(tube_y(1.7,.42,5,29.9+i*.72,-2.4)),'connector','#c7ae60',['photo-6'],notes='Eight source-visibleapproxring envelopes, not helicalmanufacturing threadCAD.')
 nut=cq.Workplane('XZ').center(5,-2.4).polygon(6,8.1).extrude(2.2).translate((0,29.3,0));a.add('sma-visible-mount-nut',nut,'connector','#bea150',['photo-6','dimensions'])
 dielectric=tube_y(1.68,.45,5,35.5,-2.4).cut(tube_y(.42,.65,5,35.4,-2.4));a.add('sma-visible-mouth-insert',dielectric,'connector','#b8bca7',['photo-6'],notes='Visiblemouth envelope only; actualcentercontactform/RPvariant unknown, no RFroute.')
 # Included antenna has independent appearancegroup, estimatedsize not body54nominal.
 coupler=tube_y(4.2,6,5,36,-2.4).cut(tube_y(3.3,4,5,35.9,-2.4));add_component('included-antenna-visible-coupler',coupler,'#20271f',['photo-3','photo-4'],antenna_ids)
 add_component('included-antenna-visible-hinge',tube_x(3.8,9,.5,42,-2.4),'#1b231d',['photo-3','photo-4'],antenna_ids)
 paddle=cq.Workplane('XZ').moveTo(-3.25,21.5).lineTo(3.25,21.5).lineTo(6,31.5).lineTo(6,105.5).threePointArc((0,111.5),(-6,105.5)).lineTo(-6,31.5).close().extrude(5.5).translate((5,44.75,0));paddle=paddle.union(box(6.5,5.5,20.1,z=1.4,x=5,y=42,r=1.5));add_component('included-antenna-bounded-paddle',paddle,'#1c251f',['photo-3','photo-4'],antenna_ids,notes='Own includedblackantenna wide90x12x5.5mm with20.1mmneck, overallsourceestimated±20%; no hiddenradiator, gain/bandresponse or articulatedhinge simulation.')
 # Carrier source-visible larger components with finite imagefaces, not fullPCB layout.
 exclusions=[rectangle(16.0,-20.5,23.0,20.5),rectangle(-25,-20,-16,-8),rectangle(-6.5,-25,1,-14)]
 packages=[('carrier-inductor',-9.8,.0,5.2,5.2,3.4),('carrier-power-diode-a',-6.0,-6.5,5.5,2.8,1.7),('carrier-power-diode-b',-6.0,-10.1,5.5,2.8,1.7),('carrier-buck-visible-body',-13.8,-4.3,3.8,3.4,1.2)]
 for name,x,y,w,h,height in packages:
  add_component(name,box(w,h,height,z=5.4-height,x=x,y=y,r=.16),'#343c2e');exclusions.append(rectangle(x-w/2-.15,y-h/2-.15,x+w/2+.15,y+h/2+.15));component_ids+=surface(name+'-source-face','own-carrier-back-rectified.webp',rectangle(x-w/2+.08,y-h/2+.08,x+w/2-.08,y+h/2-.08),5.39-height,['photo-1'],True,'component',annotation)
 add_component('carrier-bulk-capacitor',cyl(3.55,4.8,z=.6,x=-19.0,y=-7.5),'#a5ad9c');exclusions.append(Point(-19,-7.5).buffer(3.75,resolution=24));component_ids+=surface('carrier-bulk-capacitor-source-face','own-carrier-back-rectified.webp',Point(-19,-7.5).buffer(3.35,resolution=24),.59,['photo-1'],True,'component',annotation)
 add_component('carrier-electret-microphone',cyl(2.65,2.6,z=2.8,x=7.0,y=-22.1),'#929d8c');exclusions.append(Point(7,-22.1).buffer(2.85,resolution=24));component_ids+=surface('carrier-electret-microphone-source-face','own-carrier-back-rectified.webp',Point(7,-22.1).buffer(2.48,resolution=24),2.79,['photo-1'],True,'component',annotation)
 for bank,(cx,cy)in enumerate([(7.9,-3.5),(1.1,9.5)]):
  body='carrier-six-dip-'+str(bank);add_component(body,box(5.6,9.0,3.0,z=2.4,x=cx,y=cy,r=.12),'#242c22',['photo-1','schematic']);exclusions.append(rectangle(cx-3.8,cy-4.7,cx+3.8,cy+4.7));face=rectangle(cx-2.7,cy-4.4,cx+2.7,cy+4.4)
  for i in range(6):
   y=cy+(2.5-i)*1.27;key=f'carrier-dip-{bank}-slider-{i}';add_component(key,box(1.1,.55,.35,z=2.05,x=cx+.4,y=y),'#c1a44b',['photo-1'],notes='Six source positions perbank, fixedvisualpose, no GPIO/audio/ENswitchbehavior.');face=face.difference(rectangle(cx-.3,y-.4,cx+1.1,y+.4))
   for sign in[-1,1]:key=f'carrier-dip-{bank}-lead-{sign}-{i}';a.add(key,box(.9,.4,.18,z=5.20,x=cx+sign*3.1,y=y),'contact','#b3b596',['photo-1']);component_ids.append(key)
  component_ids+=surface(body+'-source-face','own-carrier-back-rectified.webp',face,2.39,['photo-1'],True,'component',annotation)
 add_component('carrier-dc-selector-body',box(3.5,7.0,3.1,z=2.3,x=-12.5,y=-14.2,r=.16),'#8b8062',['photo-1','schematic']);exclusions.append(rectangle(-14.4,-17.9,-10.6,-10.5));add_component('carrier-dc-selector-visible-slider',box(1.2,2.1,.55,z=1.75,x=-12.5,y=-14.3,r=.12),'#292c24',['photo-1'],notes='SourceS1 visualonly; voltage-selection/contact state not implemented.')
 # Actual13 customcontact groups: no miniPCIe52 or universalpin1 inference.
 grouped=[top_contacts[:4],top_contacts[4:6],top_contacts[6:],bottom_contacts[:2],bottom_contacts[2:]]
 for index,group in enumerate(grouped):
  xs=[p[0]for p in group];ys=[p[1]for p in group];cx=sum(xs)/len(xs);cy=sum(ys)/len(ys);width=max(xs)-min(xs)+2.2;housing=box(width,2.7,5.0,z=.4,x=cx,y=cy,r=.15)
  for x,y in group:housing=housing.cut(box(.98,.98,4.4,z=.39,x=x,y=y,r=.05))
  a.add('custom-carrier-socket-'+str(index),housing,'connector','#1a231c',['photo-1','schematic'],notes='Observedcustomgroup count and darkwells; 5mmheight/hiddencontacts estimate, no certified mating.');exclusions.append(rectangle(cx-width/2-.15,cy-1.5,cx+width/2+.15,cy+1.5))
 back=pcb.buffer(-.06)
 for region in exclusions+[rectangle(-13.3,6.6,-2.7,9.4)]:back=back.difference(region)
 surface('main-own-carrier-back','own-carrier-back-rectified.webp',back,5.39,['photo-1','dimensions'],True,clip=annotation)
 # Own greenbreakout plate.119LCC/LGApackage is separate from its13custom interface.
 for x,y in custom:green=green.difference(Point(x,y).buffer(.36,resolution=20))
 a.pcb('pcb-modem',green,.8,[0,0,-1.2],'#2c7655',['photo-2','photo-5'],[10,2.5],[0,1]);
 for i,(x,y)in enumerate(custom):
  key='modem-visible-short-tail-'+str(i);a.add(key,box(.46,.46,1.7,z=-.8,x=x,y=y),'contact','#b8c4ad',['photo-5'],notes='Sourcevisible13short endpoints, hiddeninterconnect not reconstructed; no sourcepinrole/matingapproval.');green_ids.append(key)
 # No pixels from redacted fullmetal/padpanel enter physicalpackage texture.
 package=box(30,30,2.9,z=-4.5,x=.1,y=.0,r=.35);add_component('sim7600gh-package-envelope',package,'#acb3a5',['photo-2','modem-datasheet'],package_ids,notes='VendorG-H30x30x2.9/119LCC+LGA envelope; identitypanel absent, unprintedmetal approximate. No hidden119padmap/baseband/firmware.');
 privacy=Polygon([point(2,*p)for p in[[252,292],[544,292],[544,586],[252,586]]]);surface_names=surface('modem-own-outer-green-context','own-modem-outer-rectified.webp',green.buffer(-.06).difference(privacy),-1.61,['photo-2'],True);green_ids+=surface_names
 # VisibleSIMholder geometry is source-six-contact, no subscriber card or ID.
 holder_center=point(5,495,535);hx,hy=holder_center;holder=box(13.8,12.2,1.35,z=-.8,x=hx,y=hy,r=.3)
 for x in[hx-3.1,hx+5.0]:
  for y in[hy-3,hy,hy+3]:holder=holder.cut(box(1.25,1.25,.55,z=.15,x=x,y=y,r=.12))
 add_component('modem-sim-holder-black-carrier',holder,'#26352b',['photo-5'],green_ids)
 metal_region=rectangle(hx-4.2,hy-5.5,hx+4.2,hy+5.5);hole_centers=[(hx-3.1,hy+y)for y in[-3.0,0,3.0]]
 for x,y in hole_centers:metal_region=metal_region.difference(Point(x,y).buffer(.72,resolution=24))
 central=rectangle(hx-1.3,hy-3.2,hx+1.3,hy+3.2).buffer(.9,resolution=24);metal_region=metal_region.difference(central).difference(rectangle(hx+2.6,hy-3.6,hx+3.0,hy+3.6).buffer(.2,resolution=16));metal=cq.Workplane('XY').polyline(list(metal_region.exterior.coords)[:-1]).close()
 for ring in metal_region.interiors:metal=metal.polyline(list(ring.coords)[:-1]).close()
 add_component('modem-sim-visible-metal-plate',metal.extrude(.18).translate((0,0,.55)),'#a0aca0',['photo-5'],green_ids);green_ids+=surface('modem-sim-own-plate-face','own-green-card-rectified.webp',metal_region.buffer(-.025),.74,['photo-5'],role='component')
 for side,x in enumerate([hx-3.1,hx+5.0]):
  for i,y in enumerate([hy-3,hy,hy+3]):key=f'modem-sim-visible-gold-contact-{side}-{i}';a.add(key,box(1.0,1.0,.30,z=.20,x=x,y=y,r=.12),'contact','#b5ac65',['photo-5'],notes='Six visiblegoldleaves only; pin1/C1-C8 map, insertforce and cardbehavior unknown.');green_ids.append(key)
 green_front=green.buffer(-.06).difference(rectangle(hx-7.15,hy-6.35,hx+7.15,hy+6.35))
 green_packages=[('green-qfn-envelope',468,402,58,65,1.0),('green-regulator-envelope',574,773,80,46,1.7),('green-inductor-envelope',659,745,68,68,2.2)]
 for name,px,py,pw,ph,height in green_packages:
  x,y=point(5,px,py);p0=point(5,px-pw/2,py-ph/2);p1=point(5,px+pw/2,py+ph/2);w=abs(p1[0]-p0[0]);h=abs(p1[1]-p0[1]);add_component(name,box(w,h,height,z=-.8,x=x,y=y,r=.12),'#455344',['photo-5'],green_ids);green_front=green_front.difference(rectangle(x-w/2-.15,y-h/2-.15,x+w/2+.15,y+h/2+.15));green_ids+=surface(name+'-source-face','own-green-card-rectified.webp',rectangle(x-w/2+.07,y-h/2+.07,x+w/2-.07,y+h/2-.07),-.79+height,['photo-5'],role='component')
 for i,px in enumerate([533,565,597,629,661,693]):
  x,y=point(5,px,650);add_component('green-capacitor-envelope-'+str(i),box(1.9,3.5,1.25,z=-.8,x=x,y=y,r=.15),'#7d8977',['photo-5'],green_ids);green_front=green_front.difference(rectangle(x-1.1,y-1.9,x+1.1,y+1.9))
 green_ids+=surface('modem-own-green-inner-face','own-green-card-rectified.webp',green_front,-.79,['photo-5'])
 # Only actualvisible RFlead segment; its hiddencontinuity/MAIN-GNSSassignment unknown.
 wire_px=[[213,640],[250,626],[293,613],[340,603],[386,595],[433,589],[480,589],[510,596]];xy=[point(2,*p)for p in wire_px];points=[]
 for x,y in xy:points.append([x,y,-5.0])
 vertices=[];faces=[]
 for i,p in enumerate(points):
  t=np.array(points[min(i+1,len(points)-1)])-np.array(points[max(i-1,0)]);t/=np.linalg.norm(t);u=np.cross(t,[0,0,1]);u/=np.linalg.norm(u);v=np.cross(t,u)
  for j in range(12):vertices.append(np.array(p)+.40*(math.cos(j*math.pi/6)*u+math.sin(j*math.pi/6)*v))
 for i in range(len(points)-1):
  for j in range(12):k=i*12+j;l=i*12+(j+1)%12;faces.extend([[k,l,l+12],[k,l+12,k+12]])
 vertices.extend([points[0],points[-1]]);start=len(vertices)-2;end=start+1
 for j in range(12):faces.extend([[start,(j+1)%12,j],[end,(len(points)-1)*12+j,(len(points)-1)*12+(j+1)%12]])
 wire=trimesh.Trimesh(vertices,faces,process=True);wire.fix_normals();a.add('modem-visible-rf-short-lead',wire,'wire','#17201a',['photo-2'],notes='ActualvisiblelowerRFlead segment only. Hiddenroute, wholelength/endpointMAIN-GNSS/contact continuity unknown.');green_ids.append('modem-visible-rf-short-lead');x,y=xy[-1];add_component('modem-visible-mini-rf-plug-envelope',box(3.2,2.5,.85,z=-5.1,x=x,y=y,r=.25),'#b9c0b4',['photo-2'],green_ids,notes='VisibleminiRFplug envelope, no uFLvendor/RP/contactCAD certified.')
 groups=[dict(id='case-inspection',parts=frame_ids,offsetMm=[40,0,-22],sourceIds=refs,notes='Case/heads/paper move rigidly, inspection displacement not certified disassembly.'),dict(id='carrier-components-inspection',parts=component_ids,offsetMm=[0,0,-24],sourceIds=['photo-1'],notes='Visiblecomponentenvelopes only, switches/railrouting not implemented.'),dict(id='modem-board-inspection',parts=green_ids,offsetMm=[-40,0,-18],sourceIds=['photo-2','photo-5'],notes='Custombreakout/SIMholder/RFvisiblelead inspectionpose, hiddeninterconnect/leadflex unknown.'),dict(id='modem-package-inspection',parts=package_ids,offsetMm=[0,0,-36],sourceIds=['photo-2','modem-datasheet'],notes='Packagedmodem envelope displaced to exposeUNKNOWN carrier, not a rework/mating instruction or internalbaseband model.'),dict(id='antenna-inspection',parts=antenna_ids,offsetMm=[0,-30,20],sourceIds=['photo-3','photo-4'],notes='Includedantenna appearance only, no screw/hinge articulation orRFsignalroute.')]
 a.finish([54.012,72.8,118.1],[('front',0),('carrier-reference-annotated',1),('installed-modem-redacted',2),('included-antenna',3),('body-oblique-safe',6)],groups=groups,extra=dict(manufacturerModuleDimensions=dict(width=54,height=54,depth=13.2,unit='mm',scope='case',sourceId='dimensions'),connectorAnchors=[dict(id='upper-mbus',type='MBUS-30P',centerMm=[sum(upper_x)/2,upper_y,12.6],allowConnections=False,pinOrderStatus='Ownbare30count, localpin1/hostmatrix/matingunknown',sourceIds=['photo-0','photo-6']),dict(id='rear-mbus',type='MBUS-30P',centerMm=[sum(rear_x)/2,rear_y,-3.1],allowConnections=False,pinOrderStatus='Own30wells, hiddencontact/face mirror unknown',sourceIds=['photo-1']),dict(id='dc-input',type='DC5521',centerMm=[-27,-14,-.8],normal=[-1,0,0],allowConnections=False,pinOrderStatus='Source5–12Vcenterpositive; actual3Dcontact/fit unknown',sourceIds=['docs','photo-6']),dict(id='headphone',type='3.5MM-AUDIO',centerMm=[-3,-27,4.15],normal=[0,-1,0],allowConnections=False,pinOrderStatus='Headset/mic stated, sourceJ3logical5pins include switches; CTIA/TRRSand3Dmap unknown',sourceIds=['docs','schematic']),dict(id='sma-rf',type='SMA',centerMm=[5,36,-2.4],normal=[0,1,0],allowConnections=False,pinOrderStatus='SMAstated, physicalgender/RPvariant/centrecontact/thread/RFrouteunknown',sourceIds=['docs','photo-6','dimensions']),dict(id='custom-modem-13',type='COMX-CUSTOM-13P',allowConnections=False,pinOrderStatus='Source9+4positions andlogical2+2+3+2+4 only, no miniPCIe or localpinroles',sourceIds=['photo-0','photo-5','schematic'])]))
 path=a.out/'model.json';m=json.loads(path.read_text());m['dimensions'].update(scope='assembled-with-included-antenna',sourceId='photo-3',notes='CompletevisualAABB estimate, not manufacturer54x54x13.2 case dimensions. Source antenna±20%, paperstandoff.012mm.');m['provenance']['reproducer']=dict(file='tools/rebuild-stack054-m031a.py',sha256=sha(__file__),helperFile='tools/rebuild-stack051-k012c.py',helperSha256=sha(R/'tools/rebuild-stack051-k012c.py'),upstreamHelperFile='tools/resume-k116-common-v1.py',upstreamHelperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,hiddenPCB='UNKNOWN envelopes, no fullcarrier/daughter/119padlayout',physicalMating=False,guestExecution=False);m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='M031-A completecarrier+customSIM7600G-Hbreakout',packageQuantity=1,modeledQuantity=1,scope='Visibleenvelopes only, hiddeninterconnect/RF/PCBunknown'),dict(item='SMAantenna',packageQuantity=1,modeledQuantity=1,scope='Bounded exterior, size/hinge/thread/contact/radiator unknown')],ordinaryMechanicalResourceExcluded='hexwrench',unmodeledFunctionalDetails=['HiddenwholeRFlead path andinterconnect','119pinLCC/LGAhiddenpattern andbaseband','SIM insertion/contactmapping','Switch/voice/network/power/current/thermal behavior'],noBehaviorImplemented=True);m['presentation']['focusTargets']=[dict(id='unknown',label='主PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='modem-unknown',label='Modem子板UNKNOWN · 展开翻转',partId='pcb-modem-unknown-back')];write(path,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(path);v['sourceBoundedOnly']=True;write(a.out/'verification.json',v);return dict(modelSha256=sha(path),parts=len(m['parts']),derived=len(m['derivedParts']))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output)))
