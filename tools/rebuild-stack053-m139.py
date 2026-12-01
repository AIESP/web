#!/usr/bin/env python3
"""Exact-source M139 visible exterior and removable PINMAP board; no bus guest."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as rectangle,Polygon
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-pwrcan-m139'
spec=importlib.util.spec_from_file_location('frozen_k012_geometry_helpers',R/'tools/rebuild-stack051-k012c.py');frozen=importlib.util.module_from_spec(spec);spec.loader.exec_module(frozen);common=frozen.common
assert common.digest(R/'tools/rebuild-stack051-k012c.py')=='cc33fb422e76ecfe7ba307126acfb3fee8a067d7cd88f9fcd42be545d0df1403'
Builder=frozen.PoEBuilder;box=common.box;cyl=common.cylinder;sha=common.digest;write=common.write
UV=[1/60,0,.5,0,1/60,.5]
def tube_x(r,h,x,y,z):return cyl(r,h).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def tube_y(r,h,x,y,z):return cyl(r,h).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def rounded(w,h,r):return rectangle(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def build(out):
 a=Builder(R,ID,out);P=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]]);registrations=[];H={}
 for n,px,mm,file in[(1,[[208,212],[585,211],[587,589],[213,590]],[[-22,22],[22,22],[22,-22],[-22,-22]],'own-top-rectified.webp'),(3,[[218,216],[575,216],[578,573],[221,573]],[[22,22],[-22,22],[-22,-22],[22,-22]],'own-bare-back-rectified.webp'),(8,[[224,214],[576,214],[577,568],[225,568]],[[22,22],[-22,22],[-22,-22],[22,-22]],'own-routing-face-rectified.webp')]:
  transform=cv2.getPerspectiveTransform(np.float32(px),np.float32(mm));H[n]=transform;im=np.array(Image.open(a.photo_path(n)).convert('RGB'));result=cv2.warpPerspective(im,P@transform,(1200,1200));Image.fromarray(result).save(a.out/file,lossless=True);rec=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarksPx=px,landmarkMm=mm,matrixSourceToMm=transform.tolist(),matrixMmToPixels=P.tolist(),method='Four own44mm mounting-hole centers independently per face; finite source face, not photogrammetry or manufacturingCAD.',uncertaintyMm=1.5);a.textures.append(rec);registrations.append(rec)
 write(a.out/'source-registration.json',dict(transforms=registrations,ownTopRowCount=15,ownTopPostCount=30,upperObservedRowXmm=[17.894413,20.47265],upperAppliedNominalPitchRowsXmm=[17.91,20.45],rearObservedRowXmm=[17.75111,20.462595],rearAppliedNominalPitchRowsXmm=[17.84,20.38],rowCenterYmm=-.4,poseUncertaintyMm=1.5,sourceCaseHeightMm=13.2,sourceWholeHeightMm=19.7,routingHeaderObservedSocketCounts=[6,6],routingHeaderEstimatedPitchMm=2.08,allPhysicalMatingUnverified=True))
 refs=['docs','dimensions','photo-0','photo-1'];corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-18.1,18.1]for y in[-22,22]]
 frame=box(54,54,13.2,z=-9.85,r=5).cut(box(50.2,50.2,14,z=-10.2,r=3.2))
 for x,y in corners:frame=frame.union(cyl(3.0,13.2,z=-9.85,x=x,y=y))
 for x,y in heads:frame=frame.union(cyl(1.7,13.2,z=-9.85,x=x,y=y))
 for x,y in corners:frame=frame.cut(cyl(1.5,15,z=-10.5,x=x,y=y))
 for x,y in heads:frame=frame.cut(cyl(.65,15,z=-10.5,x=x,y=y))
 frame=frame.cut(box(16.8,5,10.6,z=-7.2,x=-7,y=-26,r=.25)).cut(box(9.8,5,11.1,z=-7.9,x=9,y=-26,r=.25))
 for y in[-9,9]:frame=frame.cut(box(5,14.5,5.8,z=-2.65,x=-26,y=y,r=.2))
 a.add('pwrcan-open-frame',frame,'shell','#202421',refs,notes='Open source frame, estimated hiddenboss support; not complete factoryCAD.13.2case and19.7overall separated.');frame_ids=['pwrcan-open-frame']
 labels=[('pwr485',2,[170,364,170,475,220,475,220,364],[180,440],[4.5,10],[-18.45,-27.012,-2.2],[math.pi/2,0,0]),('dc',2,[555,364,555,485,607,485,607,364],[190,450],[4.7,10.7],[16.3,-27.012,-2.6],[math.pi/2,0,0]),('name',4,[289,379,289,500,626,500,626,379],[900,330],[30.5,10.8],[27.012,5.1,-3.9],[0,math.pi/2,math.pi/2]),('xt-a',6,[210,435,210,489,390,489,390,435],[700,210],[16.2,4.6],[-27.012,9,-5.85],[0,-math.pi/2,-math.pi/2]),('xt-b',6,[416,435,416,489,595,489,595,435],[700,210],[16.2,4.6],[-27.012,-9,-5.85],[0,-math.pi/2,-math.pi/2])]
 for name,n,quad,pixels,size,center,rotation in labels:
  file=a.photo(n,'own-case-'+name+'-label.webp',quad=quad,pixels=tuple(pixels));key='case-own-'+name+'-label';a.label(key,file,size,center,rotation,['photo-'+str(n)],notes='Finite own target paper patch; original source printing kept, estimated physical pose. White studio seen through HTwindow is not painted as device paper.');frame_ids.append(key)
 pcb=rounded(50.1,50.1,3.1)
 for x,y in corners:pcb=pcb.difference(Point(x,y).buffer(1.55,resolution=24))
 for x,y in heads:pcb=pcb.difference(Point(x,y).buffer(.72,resolution=20))
 a.pcb('pcb-main',pcb,1.6,[0,0,2.55],'#262e25',refs,[8,2.4],[3.2,-2.3]);top=pcb.buffer(-.06).difference(rectangle(16.4,-20.4,22.3,19.5))
 for i,(x,y)in enumerate(heads):
  top=top.difference(Point(x,y).buffer(1.7,resolution=24));name='own-silver-head-'+str(i);a.add(name,cyl(1.5,1.45,z=3.35,x=x,y=y),'fastener','#c2c4bc',['photo-0','photo-1']);face=name+'-source-face';a.surface(face,'own-top-rectified.webp',Point(x,y).buffer(1.31,resolution=24),[0,0,4.81],UV,['photo-1'],role='fastener');frame_ids.extend([name,face])
 a.surface('main-own-top-print','own-top-rectified.webp',top,[0,0,3.36],UV,['photo-1','dimensions'])
 # Independent target top30 and rear30 with real separate visiblewells.
 ins=box(3.6,38.6,2,z=3.35,x=19.18,y=-.4)
 for i in range(15):ins=ins.union(box(5.15,2.54,2,z=3.35,x=19.18,y=17.38-i*2.54,r=.48))
 a.add('upper-thirty-insulator',ins,'connector','#1e2520',['photo-1','dimensions'])
 for row,x in enumerate([17.91,20.45]):
  for i in range(15):a.add(f'upper-thirty-post-{row}-{i}',box(.58,.58,4.5,z=5.35,x=x,y=17.38-i*2.54),'contact','#c3c5b8',['photo-1','dimensions'],notes='Own15x2count and source6.5mm extension above13.2case. Localpin1/host mapping unverified.')
 socket=box(5.35,38.6,8.5,z=-6.75,x=19.11,y=-.4,r=.22)
 for x in[17.84,20.38]:
  for i in range(15):socket=socket.cut(box(1.04,1.04,7.9,z=-6.76,x=x,y=17.38-i*2.54,r=.07))
 a.add('rear-thirty-socket',socket,'connector','#1e2520',['photo-3','dimensions'],notes='Thirty own-source independent wells; bottomfloor/hiddencontact and8.5height are estimates, no certified mating.')
 component_ids=[]
 def component(name,shape,color,source_ids=['photo-3']):a.add(name,shape,'component',color,source_ids);component_ids.append(name)
 # One sourceHT4 and DCinput, no electrical route.
 ht=box(16,7.6,7.2,z=-4.2,x=-7,y=-23.2,r=.28)
 for i in range(4):ht=ht.cut(tube_y(1.45,5.1,-7+(i-1.5)*3.96,-27.05,-.65))
 component('ht396-four-housing',ht,'#d9782f',['photo-2','photo-3','dimensions'])
 for i in range(4):name='ht396-four-contact-'+str(i);a.add(name,box(.62,3.1,.62,z=-.96,x=-7+(i-1.5)*3.96,y=-23.25),'contact','#c6c4a3',['photo-2']);component_ids.append(name)
 dc=box(9.6,9.2,10.6,z=-7.6,x=9,y=-22.4,r=.3).cut(tube_y(2.75,7.3,9,-27.05,-3.3));component('dc5521-visible-housing',dc,'#1c221e',['photo-2','photo-3','docs'])
 name='dc5521-center-visible-contact';a.add(name,tube_y(.98,4,9,-24.4,-3.3),'contact','#c4c6b4',['photo-2','docs'],notes='SourceDC5521centerpositive fact; hiddenleaf/switchcontact/keying/tolerance unverified.');component_ids.append(name)
 # BothXT30 faces expose one sharedCAN bus;2power+2smallsignal contacts each.
 for side,cy in enumerate([9,-9]):
  housing=box(5.4,14,5.4,z=-2.45,x=-24.3,y=cy,r=.22).cut(box(4.0,9.4,3.8,z=-1.65,x=-25.1,y=cy-1.5,r=.22))
  for z in[1.15,-.75]:housing=housing.cut(tube_x(.6,4,-27.05,cy+5.15,z))
  component('xt30-'+str(side)+'-housing',housing,'#171f1a',['photo-6','photo-3','dimensions'])
  for j,y in enumerate([cy+1,cy-4]):
   contact=tube_x(.93,2.8,-25.4,y,.2).cut(box(.8,.20,2.1,z=-.85,x=-25.05,y=y)).cut(box(.8,2.1,.20,z=.1,x=-25.05,y=y));name=f'xt30-{side}-power-contact-{j}';a.add(name,contact,'contact','#c2af61',['photo-6'],notes='Visible source split-tip metal envelope; exact contactCAD/hidden returnpath/mating unknown.');component_ids.append(name)
  for j,z in enumerate([1.15,-.75]):name=f'xt30-{side}-signal-contact-{j}';a.add(name,tube_x(.22,2.8,-25.3,cy+5.15,z),'contact','#bca65c',['photo-6']);component_ids.append(name)
 # Source-visible largerpackage envelopes; incomplete board layout remainsUNKNOWN.
 packages=[('isolation-converter',2.8,22.0,20.6,5.0,4.8),('buck-visible-inductor',-10.2,22.0,5.0,5.2,3.5),('can-is3050-visible',3.7,6.6,7.8,5.8,1.8),('rs485-is3082-visible',3.4,-3.8,7.3,9.6,1.8),('can-protection-upper',-10.7,8.5,3.8,5.5,2.0),('can-protection-lower',-10.7,2.9,3.8,5.5,2.0),('rs485-protection-a',-10.6,-4.7,5.2,3.0,1.8),('rs485-protection-b',-10.6,-8.0,5.2,3.0,1.8)]
 exclusions=[rectangle(16.2,-20.5,22.0,19.4),rectangle(-24,-17,-14,18),rectangle(-15.5,-24,-.5,-17),rectangle(3.5,-25,14.3,-16)]
 for name,x,y,w,h,height in packages:
  component(name,box(w,h,height,z=1.75-height,x=x,y=y,r=.15),'#30382d');exclusions.append(rectangle(x-w/2-.15,y-h/2-.15,x+w/2+.15,y+h/2+.15));face=name+'-source-face';a.surface(face,'own-bare-back-rectified.webp',rectangle(x-w/2+.08,y-h/2+.08,x+w/2-.08,y+h/2-.08),[0,0,1.74-height],UV,['photo-3'],back=True,role='component');component_ids.append(face)
 for kind,x,y,count,height in[('can',3.7,6.6,4,5.8),('rs485',3.4,-3.8,8,9.6)]:
  for sign in[-1,1]:
   for i in range(count):name=f'{kind}-visible-package-lead-{sign}-{i}';a.add(name,box(1.0,.42,.18,z=1.55,x=x+sign*(4.3 if kind=='can' else 4.05),y=y+(i-(count-1)/2)*1.27),'contact','#aeb8a9',['photo-3'],notes='Own source packagevisible leads only; bends/routing/pad tolerances unresolved.');component_ids.append(name)
 routing_socket_ids=[];route_x=[8.0+(i-2.5)*2.08 for i in range(6)];route_y=[16.21,-11.65]
 for row,y in enumerate(route_y):
  body=box(13.0,2.65,3.15,z=-1.4,x=8,y=y,r=.18)
  for x in route_x:body=body.cut(box(.95,.95,2.6,z=-1.41,x=x,y=y,r=.05))
  name='routing-six-socket-'+str(row);a.add(name,body,'connector','#1a221c',['photo-3','schematic'],notes='Own sixwell count corroboratesP5/P6 Header6.2.08mm localpitch is photoestimate, not certified nominal connector footprint.');routing_socket_ids.append(name);exclusions.append(rectangle(1.2,y-1.5,14.8,y+1.5))
 # Two actual red120ohm selector bodies and fixed white sliders; no switching behavior.
 for name,x,y in[('can',-19.0,-.45),('rs485',-9.0,-10.9)]:
  key='termination-'+name+'-body';component(key,box(10.2,3.8,2.0,z=-.25,x=x,y=y,r=.14),'#af322a',['photo-3','schematic']);exclusions.append(rectangle(x-5.25,y-2.05,x+5.25,y+2.05));region=rectangle(x-5.0,y-1.8,x+5.0,y+1.8);slider_x=x+2.2;region=region.difference(rectangle(slider_x-1.0,y-1.0,slider_x+1.0,y+1.0));face='termination-'+name+'-source-face';a.surface(face,'own-bare-back-rectified.webp',region,[0,0,-.26],UV,['photo-3'],back=True,role='component');component_ids.append(face);slider='termination-'+name+'-visible-slider';a.add(slider,box(1.7,1.5,.45,z=-.70,x=slider_x,y=y,r=.12),'component','#c4c8bb',['photo-3'],notes='Source visible slider exterior fixedpose only; ON state/contact path and termination behavior not implemented.');component_ids.append(slider)
 # Main source face excludes modeled envelopes/leads and the hidden UNKNOWN patch.
 known=pcb.buffer(-.06)
 for region in exclusions+[rectangle(-1.3,-10.2,8.3,1.6),rectangle(-1.0,2.9,8.6,10.3)]:known=known.difference(region)
 for j,region in enumerate([known]if known.geom_type=='Polygon'else list(known.geoms)):
  if region.area>.1:a.surface('main-own-back-face-'+str(j),'own-bare-back-rectified.webp',region,[0,0,1.74],UV,['photo-3','dimensions'],back=True)
 # Removable truePINMAP carrier and2x8DIP, in assembled appearance, not a guest switch.
 source_outline=np.float32([[[280,254],[505,254],[505,462],[390,462],[390,493],[280,493]]]);outline=cv2.perspectiveTransform(source_outline,H[8])[0];routing=Polygon(outline.tolist())
 for y in route_y:
  for x in route_x:routing=routing.difference(Point(x,y).buffer(.38,resolution=20))
 a.pcb('pcb-routing',routing,.8,[0,0,-2.9],'#20291f',['photo-8','pinmap-board'],[10,2.5],[-7,4]);a.derived[-1]['geometry']['labelSide']='front';routing_ids=['pcb-routing'];visible=routing.buffer(-.04)
 for row,y in enumerate(route_y):
  for i,x in enumerate(route_x):
   name=f'routing-board-post-{row}-{i}';a.add(name,box(.42,.42,3.5,z=-2.5,x=x,y=y),'contact','#bdc2b0',['photo-7','photo-8','pinmap-board'],notes='Own two6-position rows; estimated localdepth/pitch, visible assembled support only, no solder/3D pinmap certification.');routing_ids.append(name)
 for bank,cy in enumerate([8.0,-4.0]):
  cx=8.2;body='routing-dip-'+str(bank)+'-body';a.add(body,box(5.6,11.4,3.0,z=-6.3,x=cx,y=cy,r=.12),'component','#1b231c',['photo-8','pinmap-board']);routing_ids.append(body);visible=visible.difference(rectangle(cx-3.8,cy-6.0,cx+3.8,cy+6.0));face_region=rectangle(cx-2.72,cy-5.62,cx+2.72,cy+5.62)
  for i in range(8):
   y=cy+(3.5-i)*1.27;name=f'routing-dip-{bank}-slider-{i}';a.add(name,box(1.15,.55,.38,z=-6.68,x=cx+.45,y=y),'component','#c2c8b8',['photo-8','pinmap-board'],notes='Fixed source-visible slider pose estimate only. No interactiveDIP or GPIO switching behavior.');routing_ids.append(name);face_region=face_region.difference(rectangle(cx+.45-.7,y-.4,cx+.45+.7,y+.4))
   for side in[-1,1]:name=f'routing-dip-{bank}-visible-lead-{side}-{i}';a.add(name,box(.9,.42,.18,z=-3.48,x=cx+side*3.2,y=y),'contact','#b4b78e',['photo-8','pinmap-board']);routing_ids.append(name)
  for j,region in enumerate([face_region]if face_region.geom_type=='Polygon'else list(face_region.geoms)):
   if region.area>.1:name=f'routing-dip-{bank}-source-face-{j}';a.surface(name,'own-routing-face-rectified.webp',region,[0,0,-6.31],UV,['photo-8','pinmap-board'],back=True,role='component');routing_ids.append(name)
 for j,region in enumerate([visible]if visible.geom_type=='Polygon'else list(visible.geoms)):
  if region.area>.1:name='routing-own-print-'+str(j);a.surface(name,'own-routing-face-rectified.webp',region,[0,0,-3.31],UV,['photo-8','pinmap-board'],back=True);routing_ids.append(name)
 groups=[dict(id='frame-inspection',parts=frame_ids,offsetMm=[36,0,-22],sourceIds=refs,notes='Frame/heads/paper rigidinspectiongroup only; not certified disassembly.'),dict(id='components-inspection',parts=component_ids,offsetMm=[0,0,-24],sourceIds=['photo-3'],notes='Visible component/port envelopes moved together to expose mainUNKNOWN; no cableflex/power simulation.'),dict(id='routing-board-inspection',parts=routing_ids,offsetMm=[-40,0,-18],sourceIds=['photo-7','photo-8','pinmap-board'],notes='Own removablePINMAP board source, inspection displacement only; physical insertion/contact routing unverified.')]
 a.finish([54.024,54.012,19.7],[('front',1),('back-bare',3),('back-routing',8),('oblique',0)],groups=groups,extra=dict(manufacturerModuleDimensions=dict(width=54,height=54,depth=19.7,caseHeight=13.2,unit='mm',sourceId='dimensions'),connectorAnchors=[dict(id='upper-mbus',type='MBUS-30P',centerMm=[19.18,-.4,9.85],allowConnections=False,pinOrderStatus='Own30count; localpin1/hostvariant map/mating unknown',sourceIds=['photo-1','dimensions']),dict(id='rear-mbus',type='MBUS-30P',centerMm=[19.11,-.4,-6.75],allowConnections=False,pinOrderStatus='Own30well count; mirroredphysicalpin mapping/hiddencontacts unknown',sourceIds=['photo-3','dimensions']),*[dict(id='xt30-'+str(j),type='XT30-2+2',centerMm=[-27,y,.25],normal=[-1,0,0],allowConnections=False,sharedBusId='one-isolated-can',pinOrderStatus='One sourceCANbus, direct9–24V power; localphysicalcontact mapping/fit unverified',sourceIds=['photo-6','schematic'])for j,y in enumerate([9,-9])],dict(id='ht396-four',type='HT3.96-4P',centerMm=[-7,-27,-.65],normal=[0,-1,0],allowConnections=False,pinOrderStatus='SourceRS485 and direct9–24V, not Grove; local3Dpin1/fit unverified',sourceIds=['photo-2','schematic']),dict(id='dc-input',type='DC5521',centerMm=[9,-27,-3.3],normal=[0,-1,0],allowConnections=False,pinOrderStatus='Source9–24V centerpositive; hiddenjack contacts/actualfit unverified',sourceIds=['docs','photo-2'])]))
 path=a.out/'model.json';m=json.loads(path.read_text());m['dimensions']['notes']='Actual visual AABB includes.012mm finitepaper standoff; independent main solid nominal54x54x19.7, case13.2.';m['provenance']['reproducer']=dict(file='tools/rebuild-stack053-m139.py',sha256=sha(__file__),helperFile='tools/rebuild-stack051-k012c.py',helperSha256=sha(R/'tools/rebuild-stack051-k012c.py'),upstreamHelperFile='tools/resume-k116-common-v1.py',upstreamHelperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,hiddenPCB='UNKNOWN source bounded envelopes, not complete PCB layout',physicalMating=False,guestExecution=False);m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='M139 mainmodule incl removablePINMAP board',packageQuantity=1,modeledQuantity=1,scope='Visible exterior bounded envelopes only')],unmodeledIncludedFunctionalResources=[dict(item='HT3.96-4P loosemate',packageQuantity=1,modeledQuantity=0),dict(item='XT30(2+2)PW-M cable',packageQuantity=1,modeledQuantity=0)],noBehaviorImplemented=True);m['presentation']['focusTargets']=[dict(id='unknown',label='主PCB UNKNOWN · 展开翻转查看',partId='pcb-main-unknown-back'),dict(id='routing-unknown',label='PINMAP板UNKNOWN · 展开正视',partId='pcb-routing-unknown-front')];write(path,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(path);v['sourceBoundedOnly']=True;write(a.out/'verification.json',v);return dict(modelSha256=sha(path),parts=len(m['parts']),derived=len(m['derivedParts']))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output)))
