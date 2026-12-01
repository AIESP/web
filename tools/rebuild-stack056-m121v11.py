#!/usr/bin/env python3
"""Exact M121-V11 source bounded module and detached included function resources."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as rectangle
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-4relay-v11-m121'
spec=importlib.util.spec_from_file_location('frozen_k012_generic_helpers',R/'tools/rebuild-stack051-k012c.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base);common=base.common;assert common.digest(R/'tools/rebuild-stack051-k012c.py')=='cc33fb422e76ecfe7ba307126acfb3fee8a067d7cd88f9fcd42be545d0df1403';Builder=base.PoEBuilder;box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest;UV=[1/60,0,.5,0,1/60,.5]
def rounded(w,h,r):return rectangle(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def tube_x(r,h,x,y,z):return cyl(r,h).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def build(out):
 a=Builder(R,ID,out);H={};regs=[];P=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]])
 for n,px,mm,file in[(0,[[181,185],[613,183],[618,615],[185,616]],[[-22,22],[22,22],[22,-22],[-22,-22]],'own-front-rectified.webp'),(1,[[194,190],[605,188],[611,605],[196,607]],[[22,22],[-22,22],[-22,-22],[22,-22]],'own-back-rectified.webp')]:
  H[n]=cv2.getPerspectiveTransform(np.float32(px),np.float32(mm));im=np.array(Image.open(a.photo_path(n)).convert('RGBA'));im=cv2.warpPerspective(im,P@H[n],(1200,1200));Image.fromarray(im).save(a.out/file,lossless=True);rec=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarksPx=px,landmarkMm=mm,matrixSourceToMm=H[n].tolist(),matrixMmToPixels=P.tolist(),method='Own independentlyregistered44mmhole normalfront/back; no certifiedlayout/contactmap.',uncertaintyMm=1.5);regs.append(rec);a.textures.append(rec)
 def point(n,x,y):return cv2.perspectiveTransform(np.float32([[[x,y]]]),H[n])[0,0].tolist()
 def surface(name,file,region,z,refs,back=False,role='source-visible-board-face'):
  region=region.buffer(-.0002);pieces=[region]if region.geom_type=='Polygon'else list(region.geoms);ids=[]
  for i,p in enumerate(pieces):
   if p.area<=.03:continue
   key=name if len(pieces)==1 else name+'-'+str(i);a.surface(key,file,p,[0,0,z],UV,refs,back=back,role=role);ids.append(key)
  return ids
 refs=['docs','dimensions','photo-0','photo-1'];corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-18,18]for y in[-22,22]];ux=[17.9,20.44];rx=[18.7,21.24];cy=0
 frame=box(54,54,13.2,z=-6.6,r=5).cut(box(50.2,50.2,14,z=-7,r=3.2))
 for x,y in corners:frame=frame.union(cyl(3.0,13.2,z=-6.6,x=x,y=y))
 for x,y in heads:frame=frame.union(cyl(1.9,13.2,z=-6.6,x=x,y=y))
 for x,y in corners:frame=frame.cut(cyl(1.5,15,z=-7.5,x=x,y=y))
 for x,y in heads:frame=frame.cut(cyl(.65,15,z=-7.5,x=x,y=y))
 frame=frame.cut(box(5,37.5,9,z=-3.5,x=-26,y=0,r=.25))
 # Own two endprofiles, theorange seen throughslots is a relaybody, not an inventedFPC.
 frame=frame.cut(box(30,5,10,z=-3.4,x=0,y=26,r=.2))
 for x in[-13,-8.5,-4,0,4,8.5,13]:frame=frame.union(box(1.45,3.8,10,z=-3.4,x=x,y=25.1,r=.12))
 frame=frame.cut(box(7,5,5,z=1.0,x=-10,y=-26,r=.15)).cut(box(10,5,9,z=-2.8,x=0,y=-26,r=.15))
 u=cyl(2.5,5).rotate((0,0,0),(1,0,0),-90).translate((11.2,-29,3.2));frame=frame.cut(u).cut(box(5,5,4,z=3.2,x=11.2,y=-26))
 # Sourcevisibleedgeclipping slots; heights/bosses are photoestimates.
 for y in[-26,26]:
  for x in[-15,-11,-7,-3,1,5,9,13,17]:frame=frame.cut(box(1.5,4,1.15,z=5.5,x=x,y=y))
 a.add('relay-open-frame',frame,'shell','#3d4540',refs,notes='Own54square13.2case withfiveportopening/twoobservedventendprofiles; hiddenbosses/slotdepthestimated, not manufacturingCAD.');frame_ids=['relay-open-frame']
 # Nameface +X independentlyidentified by fifteenpostlongaxis andoppositegreenports.
 file=a.photo(5,'own-case-name-label.webp',quad=[284,390,284,516,635,514,635,387],pixels=(1120,400));key='case-own-name-label';a.label(key,file,[30.6,11.0],[27.012,5.1,-.1],[0,math.pi/2,math.pi/2],['photo-5'],notes='Ownnamepaper crop, +Xheaderlongside opposite-Xgreenports; widthalong+Y, physicalposeestimated±1.5. No generatedtext.');frame_ids.append(key)
 pcb=rounded(50.1,50.1,3.1)
 for x,y in corners:pcb=pcb.difference(Point(x,y).buffer(1.55,resolution=24))
 for x,y in heads:pcb=pcb.difference(Point(x,y).buffer(.72,resolution=20))
 a.pcb('pcb-main',pcb,1.2,[0,0,6.0],'#171f1b',refs,[10,2.5],[1,-5.8]);front=pcb.buffer(-.06)
 for i,(x,y)in enumerate(heads):
  front=front.difference(Point(x,y).buffer(2.0,resolution=24));head=cyl(1.9,1.0,z=6.6,x=x,y=y);head=head.cut(cq.Workplane('XY').center(x,y).polygon(6,1.3).extrude(.7).translate((0,0,7.0)));name='front-silver-head-'+str(i);a.add(name,head,'fastener','#c0c4b8',['photo-0','photo-2','dimensions'],notes='OwnfourvisibleØ4approxheads/hexrecess; h1drawing14.2frombottom, hiddenthreadunknown.');frame_ids.append(name)
  backhead=cyl(1.8,.85,z=-6.6,x=x,y=y).cut(cq.Workplane('XY').center(x,y).polygon(6,1.1).extrude(.6).translate((0,0,-6.7)));name='back-black-head-'+str(i);a.add(name,backhead,'fastener','#242a24',['photo-1'],notes='Ownvisiblefourblackrearheadenvelopes, hiddenshanks/matingunknown.');frame_ids.append(name)
 front=front.difference(rectangle(15.9,-19.6,23.0,19.6));surface('main-own-front','own-front-rectified.webp',front,6.61,['photo-0','dimensions'])
 a.add('upper-thirty-insulator',box(5.25,38.6,2,z=6.6,x=sum(ux)/2,y=cy,r=.18),'connector','#1c241f',['photo-0','photo-2','photo-5'])
 for row,x in enumerate(ux):
  for i in range(15):a.add(f'upper-post-{row}-{i}',box(.58,.58,6.5,z=6.6,x=x,y=17.78-i*2.54).union(box(2.0,1.4,.18,z=6.6,x=x+(-1.0 if row==0 else 1.0),y=17.78-i*2.54,r=.12)),'contact','#bdc4b8',['photo-2','photo-5','dimensions'],notes='Own30posts/SMTfeet, black2mmbar+4.5mmvisiblepost estimate constrainedby19.7whole; no physicalpin1/fit.')
 socket=box(5.4,38.8,8.7,z=-3.3,x=sum(rx)/2,y=cy,r=.2)
 for x in rx:
  for i in range(15):socket=socket.cut(box(1.06,1.06,8.15,z=-3.31,x=x,y=17.78-i*2.54,r=.07))
 a.add('rear-thirty-socket',socket,'connector','#1b251f',['photo-1'],notes='Own15x2realwells, eachface independentlyestimated; hiddencontacts/depthunknown.')
 parts_back=[];ports=[];loose=[];cuts=[rectangle(15.7,-20.0,23.7,20.0)]
 def add(name,shape,color,source=['photo-1'],group=parts_back,**extra):a.add(name,shape,'component',color,source,**extra);group.append(name)
 # Fivegreenactualboardports, no roundDCjack added fromhistoricalwebsite row.
 for j,y in enumerate([14.6,7.3,0,-7.3,-14.6]):
  name='board-terminal-'+str(j);body=box(6.0,7.15,7.8,z=-2.4,x=-24,y=y,r=.12).cut(box(4.8,5.25,5.5,z=-1.2,x=-24.8,y=y,r=.1)).cut(box(4.8,1.3,1.3,z=4.2,x=-24.8,y=y))
  for yy in[y-1.27,y+1.27]:body=body.cut(box(4.8,.8,1.4,z=-2.41,x=-24.8,y=yy,r=.06))
  a.add(name,body,'connector','#51a766',['docs','photo-1','photo-7'],notes='OwnKF2EDGR2.54two-positionkeyedmouth approximation; 2.54sourcefamily, hiddenmateprofile/pin1unknown.');ports.append(name);cuts.append(rectangle(-25.0,y-3.7,-20.8,y+3.7))
  for pin,yy in enumerate([y-1.27,y+1.27]):key=f'board-terminal-{j}-contact-{pin}';a.add(key,tube_x(.38,3.2,-25.5,yy,1.0),'contact','#bdc4aa',['photo-7'],notes='Twovisiblesourceposts, estimateddepth; no acceptedlocalpin1/contact/powerroute.');ports.append(key)
 relay_centers=[]
 for i,py in enumerate([234,345,456,567]):
  x,y=point(1,391,py);relay_centers.append([x,y]);w,h,height=15.6,10.7,11.3;name='relay-orange-body-'+str(i);add(name,box(w,h,height,z=5.4-height,x=x,y=y,r=.22),'#dfad17',['photo-1','photo-3'],notes='OwnfourorangeHK4100Fvisiblebody,15.6x10.7x11.3 estimated±1.5, linkedcomponentPDF doesnotestablishthismodule3Dheight/hiddencontact orACrating.');cuts.append(rectangle(x-w/2-.15,y-h/2-.15,x+w/2+.15,y+h/2+.15));parts_back+=surface(name+'-source-face','own-back-rectified.webp',rectangle(x-w/2+.08,y-h/2+.08,x+w/2-.08,y+h/2-.08),5.39-height,['photo-1'],True,'component')
 # Fiveactual2x2blocks, theprintedLOAD/NOreferencebox is not a sixthsocket.
 jumper_centers=[]
 for i,py in enumerate([333,400,468,536,605]):
  x,y=point(1,506,py);jumper_centers.append([x,y]);body='jumper-insulator-'+str(i);a.add(body,box(5.1,5.1,1.5,z=3.9,x=x,y=y,r=.15),'connector','#1c241e',['photo-1','schematic']);parts_back.append(body);cuts.append(rectangle(x-2.7,y-2.7,x+2.7,y+2.7))
  for r,xx in enumerate([x-1.27,x+1.27]):
   for c,yy in enumerate([y-1.27,y+1.27]):key=f'jumper-{i}-post-{r}-{c}';a.add(key,box(.58,.58,4.2,z=-.3,x=xx,y=yy),'contact','#bec3b5',['photo-1','photo-3'],notes='Fourvisibleposts, estimated2.54spacing; no physicalpin1 or fittedjumpcap/routingstate.');parts_back.append(key)
 # Sourcevisiblecontroller/powerlargerenvelopes only; source12/voltagelabels not an inventedlayout.
 for name,px,py,pw,ph,height in[('mcu-visible-package',516,220,55,70,1.0),('power-visible-package',272,519,36,38,1.0),('buck-visible-package',268,565,31,35,1.0),('inductor-visible-package',293,608,38,38,2.5),('small-inductor-visible-package',296,448,30,31,2.0)]:
  x,y=point(1,px,py);lo=point(1,px-pw/2,py-ph/2);hi=point(1,px+pw/2,py+ph/2);w=abs(lo[0]-hi[0]);h=abs(lo[1]-hi[1]);add(name,box(w,h,height,z=5.4-height,x=x,y=y,r=.15),'#394336');cuts.append(rectangle(x-w/2-.15,y-h/2-.15,x+w/2+.15,y+h/2+.15));parts_back+=surface(name+'-source-face','own-back-rectified.webp',rectangle(x-w/2+.06,y-h/2+.06,x+w/2-.06,y+h/2-.06),5.39-height,['photo-1'],True,'component')
 x,y=point(1,274,406);add('bulk-capacitor',cyl(2.1,6.4,z=-1.0,x=x,y=y),'#a7b2a2');cuts.append(Point(x,y).buffer(2.25,resolution=24));parts_back+=surface('bulk-capacitor-source-face','own-back-rectified.webp',Point(x,y).buffer(1.98,resolution=24),-1.01,['photo-1'],True,'component')
 back=pcb.buffer(-.06)
 for p in cuts:back=back.difference(p)
 surface('main-own-back','own-back-rectified.webp',back,5.39,['photo-1','dimensions'],True)
 # Suppliedfivefunctionalgreenmates remain detached: inspectionlayout, not guessedmating.
 for i,y in enumerate([34,44,54,64,74]):
  name='included-loose-mate-'+str(i)
  # Ownphoto8: broad front body, narrower protruding rear neck, two side ears and topkey.
  # Keep the complete 10.2x7.1x6.5 estimated exterior envelope/inspection pose; internals unknown.
  body=box(6.0,7.1,6.5,z=-3.25,x=-58.1,y=y,r=.18)
  body=body.union(box(4.5,5.25,5.3,z=-2.65,x=-53.1,y=y,r=.12))
  for yy in[y-2.95,y+2.95]:body=body.union(box(1.8,1.1,2.2,z=-1.8,x=-51.8,y=yy,r=.10))
  body=body.union(box(2.8,1.35,.5,z=2.65,x=-53.0,y=y,r=.08))
  # Two finite near-rectangular visible front openings, with retained dividing web/rim.
  # No invented metal/clamp behind the openings and no accepted localpin1/mating.
  for yy in[y-1.27,y+1.27]:body=body.cut(box(3.7,1.95,2.55,z=-1.7,x=-59.4,y=yy,r=.12))
  # Source front lower rim/recess and neck end notch give a stepped outline rather than a box.
  body=body.cut(box(.6,5.2,.6,z=-2.95,x=-61.0,y=y,r=.06))
  body=body.cut(box(.7,.85,1.0,z=1.7,x=-50.9,y=y,r=.05))
  a.add(name,body,'connector','#5dac71',['docs','photo-8'],notes='SuppliedKF2EDGK2.54-2P quantity5; ownphoto8 visible broadbody, narrower rearneck/topkey, outsideears and rectangularopenings reconstructed within estimated10.2x7.1x6.5 envelope±20%. Hiddenclamps/conductors/contactfacefunction/pin1/matingunknown; detachedlayout isnot fittedassembly.');loose.append(name)
 # Tenactualincludedjumpcaps as boundedhollowexteriors; no inventedcontactbridge or routing.
 for i in range(10):
  x=-75 if i<5 else-68;y=39+(i%5)*10;name='included-jumpcap-'+str(i);body=box(5.0,2.5,4.5,z=-2.25,x=x,y=y,r=.12)
  for xx in[x-1.27,x+1.27]:body=body.cut(box(.85,.85,3.8,z=-2.26,x=xx,y=y,r=.08))
  a.add(name,body,'connector','#e8b02b',['docs','photo-8','photo-9'],notes='Suppliedquantity10, sourceyellowoutershapeonly; estimated5x2.5x4.5/pitch2.54 not certifiedcomponentCAD. Hollowinspectionwells, hiddenconductivebridge/clamp/pin1/matingunknown, not installed.');loose.append(name)
 groups=[dict(id='case-inspection',parts=frame_ids,offsetMm=[38,0,-24],sourceIds=refs,notes='Case/paper/visibleheads rigidinspection, not certifieddisassembly.'),dict(id='back-components-inspection',parts=parts_back,offsetMm=[0,0,-30],sourceIds=['photo-1'],notes='Ownvisiblecomponentenvelopes only, underrelayPCBunknown.'),dict(id='board-ports-inspection',parts=ports,offsetMm=[0,0,-18],sourceIds=['photo-1','photo-7'],notes='Sourceportinspection, no matingor netroute.'),dict(id='included-resources-inspection',parts=loose,offsetMm=[0,0,-10],sourceIds=['docs','photo-8'],notes='Fiveincludedmates/tenjumpcaps remainseparatedinspectionlayout, no fittedwire/capstate.')]
 write(a.out/'source-registration.json',dict(transforms=regs,upperRowsXmm=ux,rearRowsXmm=rx,poseDepthUncertaintyMm=1.5,caseMm=[54,54,13.2],moduleWholeMm=[54,54,19.7],relayEstimatedCentersXY=relay_centers,jumperEstimatedCentersXY=jumper_centers,looseResourcesDefaultLayout='Detachedleft-uppertray, greenY34..74/capsY39..79interleaved. No mouthprojectionoverlapwithmainmodule. FullvisualAABBincludesinspectionlayout, not manufacturingassembly.',includedMateCount=5,includedJumpcapCount=10,physicalMating=False))
 a.finish([104.512,107.25,19.7],[('front',0),('back',1),('oblique',2),('ports',7),('included-resources',8)],groups=groups,extra=dict(manufacturerModuleDimensions=dict(width=54,height=54,depth=19.7,unit='mm',sourceId='docs',scope='Moduleonly; inspectiontrayresourceplacementexcluded'),connectorAnchors=[dict(id=name,type=t,allowConnections=False,pinOrderStatus=note,sourceIds=sources)for name,t,note,sources in[('upper-mbus','MBUS-30P','Own30posts, localpin1/mirror/hostfitunknown',['photo-0','photo-2']),('rear-mbus','MBUS-30P','Own30wells, actualcontacts/hostmatrixunverified',['photo-1']),('terminal-bank','5X-KF2EDGR-2.54-2P','VINand4NO/COM logic known; physicalfacepin1/jumperroutingunverified',['docs','photo-7','schematic']),('jumper-bank','5X-HEADER-2X2','Sourcepowernets only, no installedcapstate or acceptedrailbridge',['schematic','photo-1','photo-9']),('swd','SWD-5PAD','FiveISPprintedlogicalpositions, no physicalpin1/firmwareloadermodel',['schematic','photo-0'])]]))
 p=a.out/'model.json';m=json.loads(p.read_text());m['dimensions'].update(scope='module-plus-detached-included-resource-inspection-layout',sourceId='photo-8',notes='FullvisualAABBincludeslefttrayplacements, not manufacturerpack/modulephysicalsize. Sourcebody54x54x13.2/whole19.7 separate.');m['provenance']['reproducer']=dict(file='tools/rebuild-stack056-m121v11.py',sha256=sha(__file__),helperFile='tools/rebuild-stack051-k012c.py',helperSha256=sha(R/'tools/rebuild-stack051-k012c.py'),upstreamHelperFile='tools/resume-k116-common-v1.py',upstreamHelperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,hiddenPCB='UNKNOWN layer/underrelaylayout andhiddencontacts, not fullfactoryPCB',physicalMating=False,guestExecution=False);m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='M121-V11module',packageQuantity=1,modeledQuantity=1,scope='Visibleenvelopes only, hiddenPCB/coil/contactrouteunknown'),dict(item='KF2EDGK2.54-2Ploosemate',packageQuantity=5,modeledQuantity=5,scope='Boundedouter/wireentryonly, hiddenclamps/pin1/matingunknown'),dict(item='yellowjumpercap',packageQuantity=10,modeledQuantity=10,scope='Boundedouter/wells only, hiddenbridge/pitch/depth/matingunknown')],ordinaryPaperReference='Wiringmanualtechnicalsource, not electronicsmodel',unmodeledFunctionalDetails=['HiddenPCB/relaycontacts/coil/terminalclamps/jumpcapconductivebridges','Relay/ADC/I2C/jumper/power/voltage/current/thermal/host/guestbehavior','ExactG030/F030/firmwareversion andinputcapacitorrating'],noBehaviorImplemented=True);m['presentation']['focusTargets']=[dict(id='unknown',label='4Relay PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back')];write(p,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(p);v['sourceBoundedOnly']=True;write(a.out/'verification.json',v);return dict(modelSha256=sha(p),parts=len(m['parts']),derived=len(m['derivedParts']))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use emptyoutput';print(json.dumps(build(args.output)))
