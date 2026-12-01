#!/usr/bin/env python3
"""Exact M035 bounded exterior, no stepper/GRBL/current/guest simulation."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,Polygon,box as rectangle
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-grbl-m035';spec=importlib.util.spec_from_file_location('frozen_k012_generic_helpers',R/'tools/rebuild-stack051-k012c.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base);common=base.common;assert common.digest(R/'tools/rebuild-stack051-k012c.py')=='cc33fb422e76ecfe7ba307126acfb3fee8a067d7cd88f9fcd42be545d0df1403';Builder=base.PoEBuilder;box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest;UV=[1/60,0,.5,0,1/60,.5]
def rounded(w,h,r):return rectangle(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def tube_y(r,h,x,y,z):return cyl(r,h).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(out):
 a=Builder(R,ID,out);H={};regs=[];P=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]])
 for n,px,mm,file in[(0,[[214.5,210.5],[580.5,206.5],[584.5,575.5],[218.5,576.5]],[[-22,22],[22,22],[22,-22],[-22,-22]],'own-front-rectified.webp'),(1,[[222,217],[586,219],[586,582],[221,581]],[[22,22],[-22,22],[-22,-22],[22,-22]],'own-back-rectified.webp')]:
  H[n]=cv2.getPerspectiveTransform(np.float32(px),np.float32(mm));im=np.array(Image.open(a.photo_path(n)).convert('RGBA'));im=cv2.warpPerspective(im,P@H[n],(1200,1200));Image.fromarray(im).save(a.out/file,lossless=True);rec=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarksPx=px,landmarkMm=mm,matrixSourceToMm=H[n].tolist(),matrixMmToPixels=P.tolist(),method='Own independent44mmhole registration on eachnormalface; not calibratedphotogrammetry or 3Dpinmap.',uncertaintyMm=1.5);regs.append(rec);a.textures.append(rec)
 def point(n,x,y):return cv2.perspectiveTransform(np.float32([[[x,y]]]),H[n])[0,0].tolist()
 def surface(name,file,reg,z,refs,back=False,role='source-visible-board-face'):
  reg=reg.buffer(-.0002);regions=[reg]if reg.geom_type=='Polygon'else list(reg.geoms);keys=[]
  for i,p in enumerate(regions):
   if p.area<=.02:continue
   key=name if len(regions)==1 else name+'-'+str(i);a.surface(key,file,p,[0,0,z],UV,refs,back=back,role=role);keys.append(key)
  return keys
 refs=['docs','dimensions','photo-0','photo-1'];corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-18,18]for y in[-22,22]];upper_x=[18.1,20.64];rear_x=[18.15,20.69];cy=-.5
 frame=box(54,54,13.2,z=-6.6,r=5).cut(box(50.2,50.2,14,z=-7,r=3.2))
 for x,y in corners:frame=frame.union(cyl(3.0,13.2,z=-6.6,x=x,y=y))
 for x,y in heads:frame=frame.union(cyl(1.7,13.2,z=-6.6,x=x,y=y))
 for x,y in corners:frame=frame.cut(cyl(1.55,15,z=-7.5,x=x,y=y))
 for x,y in heads:frame=frame.cut(cyl(.65,15,z=-7.5,x=x,y=y))
 for y in[14,0,-14]:frame=frame.cut(box(5,12.6,7,z=-1.3,x=-26,y=y,r=.25))
 frame=frame.cut(box(13.9,5,7,z=-1.3,x=-7.2,y=-26,r=.25)).cut(box(10,5,11.4,z=-5.9,x=7.2,y=-26,r=.25));frame=frame.cut(box(3.0,5,1.5,z=-6.61,x=0,y=26,r=.35));a.add('grbl-open-frame',frame,'shell','#242a27',refs,notes='Own54square drawing body13.2, fourtrueØ3.1bores andportcutouts. Article54.2squareconflict retained, not scaledCAD.');frame_ids=['grbl-open-frame']
 labels=[('axis',4,[240,452,240,479,562,481,562,455],[1280,108],[38.5,3.4],[-27.012,0,-4.65],[0,-math.pi/2,-math.pi/2]),('limit',5,[282,445,282,480,398,480,398,445],[696,210],[13.6,3.8],[-7.2,-27.012,-4.45],[math.pi/2,0,0]),('dc',5,[509,394,509,485,552,485,552,394],[258,546],[5.0,10.6],[15.3,-27.012,-.2],[math.pi/2,0,0]),('name',6,[315,390,315,483,576,482,576,388],[1100,390],[30.6,10.5],[27.012,5.4,.35],[0,math.pi/2,math.pi/2])]
 for name,n,quad,pixels,size,center,rotation in labels:
  file=a.photo(n,'own-case-'+name+'-label.webp',quad=quad,pixels=tuple(pixels));key='case-own-'+name+'-label';a.label(key,file,size,center,rotation,['photo-'+str(n)],notes='Actualtargetsourcepaper only; sourcecrop/size/poseestimated, not generatedmanufacturingtext or verifiedcontactmap.');frame_ids.append(key)
 pcb=rounded(50.1,50.1,3.1)
 for x,y in corners:pcb=pcb.difference(Point(x,y).buffer(1.60,resolution=24))
 for x,y in heads:pcb=pcb.difference(Point(x,y).buffer(.72,resolution=20))
 a.pcb('pcb-main',pcb,1.2,[0,0,6.0],'#29322d',refs,[7.5,2.0],[-11.6,-10.1]);front=pcb.buffer(-.06)
 for i,(x,y)in enumerate(heads):
  front=front.difference(Point(x,y).buffer(1.7,resolution=24));key='main-silver-head-'+str(i);a.add(key,cyl(1.5,1.1,z=6.6,x=x,y=y),'fastener','#bdc2b9',['photo-0','photo-2']);frame_ids.append(key);frame_ids+=surface(key+'-source-face','own-front-rectified.webp',Point(x,y).buffer(1.3,resolution=24),7.71,['photo-0'],role='fastener')
 for row,x in enumerate(upper_x):
  for i in range(15):
   y=cy+17.78-i*2.54;footx=x+(-.6 if row==0 else .6);front=front.difference(rectangle(footx-1.3,y-.91,footx+1.3,y+.91));pin=box(.58,.58,6.5,z=6.6,x=x,y=y).union(box(2.5,1.65,.18,z=6.6,x=footx,y=y,r=.15));a.add(f'upper-bare-post-{row}-{i}',pin,'contact','#c1c7bd',['photo-0','photo-2','photo-4','dimensions'],notes='Own30visibleposts with widerSMTfootenvelopes,6.5mm drawingoverallheight; localcenters/sourcepitchestimated, not certifiedMBuspin1/fit.')
 for i,px in enumerate([416,436,456,478,499,520]):
  x,y=point(0,px,197);front=front.difference(Point(x,y).buffer(1.05,resolution=20));a.add('isp-visible-unpopulated-pad-'+str(i),cyl(.9,.12,z=6.6,x=x,y=y).cut(cyl(.38,.3,z=6.5,x=x,y=y)),'contact','#b9c2b5',['photo-0','photo-1','schematic'],notes='SixvisibleunpopulatedISPannularpads only; no suppliedheader, hiddenpadroute/localpin1 unknown.')
 lx,ly=point(0,459,535);front=front.difference(Point(lx,ly).buffer(1.0,resolution=24))
 surface('main-own-white-front','own-front-rectified.webp',front,6.61,['photo-0','dimensions'])
 socket=box(5.35,38.6,8.5,z=-3.1,x=sum(rear_x)/2,y=cy,r=.22)
 for x in rear_x:
  for i in range(15):socket=socket.cut(box(1.04,1.04,7.95,z=-3.11,x=x,y=cy+17.78-i*2.54,r=.07))
 a.add('rear-thirty-socket',socket,'connector','#1d2721',['photo-1','dimensions'],notes='Own rear15x2 deepwells; hiddencontact and exactdepthsourcebounded, no localpin1/hostmate.');components=[];ports=[];cuts=[rectangle(15.0,-20.2,23.3,20.0)]
 def component(name,shape,color,source=['photo-1'],group=components,**extra):a.add(name,shape,'component',color,source,**extra);group.append(name)
 # Three independent realmotor mouths, fourvisiblemetalcontacts each.
 for axis,y in zip(['x','y','z'],[14,0,-14]):
  name='motor-'+axis+'-housing';housing=box(6.8,12.2,6.5,z=-1.0,x=-23.6,y=y,r=.15).cut(box(5.4,10.6,3.8,z=.25,x=-24.6,y=y,r=.15));housing=housing.cut(box(5.4,4.0,1.0,z=4.5,x=-24.6,y=y));a.add(name,housing,'connector','#1e2723',['photo-1','photo-4','docs'],notes='XH2.54-4Pstated; truefiniteopenmouth/keynotchenvelope, not HY2/Grove. Hiddenlatch/insertion profile unknown.');ports.append(name);cuts.append(rectangle(-25.0,y-6.3,-19.7,y+6.3))
  for i in range(4):key='motor-'+axis+'-contact-'+str(i);a.add(key,box(4.4,.58,.58,z=1.5,x=-23.1,y=y+(i-1.5)*2.54),'contact','#bcc4b6',['photo-4','photo-1'],notes='Visiblecontactbodyonly; sourcephasepaper separate, no certifiedphysicalpin1.');ports.append(key)
 # Limitport is a separateblueXH4P, not a secondmotor/Groveport.
 housing=box(13.2,7.0,6.5,z=-1.0,x=-7.2,y=-23.5,r=.15).cut(box(10.6,5.4,3.8,z=.25,x=-7.2,y=-24.6,r=.12)).cut(box(4.0,5.4,1,z=4.5,x=-7.2,y=-24.6));a.add('limit-blue-housing',housing,'connector','#1d59b5',['photo-1','photo-5','docs']);ports.append('limit-blue-housing');cuts.append(rectangle(-14.0,-25.0,-.3,-19.7))
 for i in range(4):key='limit-contact-'+str(i);a.add(key,box(.58,4.4,.58,z=1.5,x=-7.2+(i-1.5)*2.54,y=-23.1),'contact','#b9c3af',['photo-5'],notes='COM/Z/Y/Xprintedpaper separate from J3logicalEND_X/Y/Z/GND; oppositeface mappingunverified.');ports.append(key)
 # ActualsourceDC35135. SchematicJ1textDC5.5conflict kept, not substitutedDC5521.
 dc=box(9.2,12.0,11.0,z=-5.7,x=7.2,y=-21.0,r=.2).cut(tube_y(1.75,8,7.2,-27.1,-.7));component('dc35135-housing',dc,'#171e19',['photo-1','photo-5','docs'],ports);a.add('dc35135-visible-center-contact',tube_y(.675,3.7,7.2,-23.7,-.7),'contact','#bdc4b8',['photo-5','docs']);ports.append('dc35135-visible-center-contact');cuts.append(rectangle(2.3,-25,12.1,-14.7))
 # Ownvisiblecontroller/buck/inductor/capacitorenvelopes, no hiddenDRV8825layout.
 packs=[('atmega-visible-package',326,273,60,60,1.4),('buck-visible-package',335,451,44,46,1.5),('inductor-visible-package',371,379,60,60,3.8)]
 for name,px,py,pw,ph,h in packs:
  x,y=point(1,px,py);lo=point(1,px-pw/2,py-ph/2);hi=point(1,px+pw/2,py+ph/2);w=abs(lo[0]-hi[0]);l=abs(lo[1]-hi[1]);component(name,box(w,l,h,z=5.4-h,x=x,y=y,r=.2),'#323c31');cuts.append(rectangle(x-w/2-.2,y-l/2-.2,x+w/2+.2,y+l/2+.2));components+=surface(name+'-source-face','own-back-rectified.webp',rectangle(x-w/2+.08,y-l/2+.08,x+w/2-.08,y+l/2-.08),5.39-h,['photo-1'],True,'component')
 x,y=point(1,394,459);component('bulk-capacitor',cyl(3.6,6.1,z=-.7,x=x,y=y),'#a9b2a8');cuts.append(Point(x,y).buffer(3.8,resolution=24));components+=surface('bulk-capacitor-source-face','own-back-rectified.webp',Point(x,y).buffer(3.4,resolution=24),-.71,['photo-1'],True,'component')
 dx,dy=point(1,401,265);component('four-dip-body',box(6.1,6.8,3.0,z=2.4,x=dx,y=dy,r=.12),'#202922',['photo-1','schematic']);cuts.append(rectangle(dx-3.3,dy-4.2,dx+3.3,dy+4.2));dipface=rectangle(dx-2.9,dy-3.2,dx+2.9,dy+3.2)
 for i in range(4):
  x=dx+(i-1.5)*1.27;component('dip-slider-'+str(i),box(.6,1.6,.4,z=2.0,x=x,y=dy-.2,r=.06),'#cfcbc0',notes='Fixedsourceposition M0/M1/M2/ADDR only; no switchor driverbehavior.');dipface=dipface.difference(rectangle(x-.4,dy-1.25,x+.4,dy+.95))
  for s in[-1,1]:key=f'dip-lead-{s}-{i}';a.add(key,box(.45,.9,.16,z=5.22,x=x,y=dy+s*3.7),'contact','#b8c2b5',['photo-1']);components.append(key)
 components+=surface('four-dip-body-source-face','own-back-rectified.webp',dipface,2.39,['photo-1'],True,'component')
 for axis,px,py in [('x',500,276),('y',500,386),('z',500,485)]:
  x,y=point(1,px,py);heatsink=box(9.2,9.0,.7,z=4.7,x=x,y=y)
  for j in range(6):heatsink=heatsink.union(box(9.2,.55,2.2,z=2.5,x=x,y=y+(j-2.5)*1.45))
  component('driver-'+axis+'-visible-heatsink',heatsink,'#b5cbc4',['photo-1','photo-3'],notes='Sixvisibleapproxfinribs onconnectedbaseplate; hiddenDRV8825/contact/thermalpad not reconstructed. No thermalmodel.');cuts.append(rectangle(x-4.8,y-4.8,x+4.8,y+4.8))
  tx,ty=point(1,447,py-15);trimmer=box(2.9,3.8,1.0,z=4.4,x=tx,y=ty,r=.2).union(cyl(1.45,1.3,z=3.1,x=tx,y=ty));trimmer=trimmer.cut(box(.35,2.5,.45,z=3.0,x=tx,y=ty));component('current-trimmer-'+axis,trimmer,'#aeb8ab',['photo-1'],notes='Visiblepotentiometer/slottedhead only; no adjustmentvalue/currentbehavior.');cuts.append(rectangle(tx-1.7,ty-2.1,tx+1.7,ty+2.1))
 back=pcb.buffer(-.06)
 for c in cuts:back=back.difference(c)
 surface('main-own-black-back','own-back-rectified.webp',back,5.39,['photo-1','dimensions'],True)
 # PhysicalpowerLED is a separateunlitvisiblebody, no inventedonstate.
 lx,ly=point(0,459,535);frontled=cyl(.9,.18,z=6.6,x=lx,y=ly);a.add('visible-power-led-window',frontled,'component','#245b37',['photo-0','photo-2'],notes='Fixedunlitwindow, no current/LEDstatebehavior.')
 groups=[dict(id='case-inspection',parts=frame_ids,offsetMm=[35,0,-24],sourceIds=refs,notes='Rigidcase/paper inspectionpose, not certifieddisassembly.'),dict(id='components-inspection',parts=components,offsetMm=[0,0,-28],sourceIds=['photo-1'],notes='Visiblecomponentenvelopes only, hiddenPCB/drivercontacts unknown.'),dict(id='ports-inspection',parts=ports,offsetMm=[0,0,-18],sourceIds=['photo-1','photo-4','photo-5'],notes='Rigidexternalport inspection displacement; no acceptedwiring/mating.')]
 write(a.out/'source-registration.json',dict(transforms=regs,upperRowsXmm=upper_x,rearRowsXmm=rear_x,rowCenterYmm=cy,upperSolderFootIsWiderThanPost=True,nominalPitchEstimateMm=2.54,poseDepthUncertaintyMm=1.5,drawingCaseMm=[54,54,13.2],drawingWholeHeightMm=19.7,articleSizeConflictMm=[54.2,54.2,13.2],mountPitchMm=44,mountDiameterMm=3.1,physicalMating=False))
 a.finish([54.024,54.012,19.7],[('front',0),('back',1),('oblique',2),('motors',4),('limit-dc',5)],groups=groups,extra=dict(manufacturerModuleDimensions=dict(width=54.2,height=54.2,depth=13.2,unit='mm',scope='article-body-conflicts-drawing54square',sourceId='docs'),connectorAnchors=[dict(id=name,type=t,allowConnections=False,pinOrderStatus=note,sourceIds=sources)for name,t,note,sources in[('upper-mbus','MBUS-30P','30ownposts, physicalpin1/hostvariantunverified',['photo-0','photo-2']),('rear-mbus','MBUS-30P','30ownwells, face mirror/unverifiedlocalcontacts',['photo-1']),('motor-x','XH2.54-4P','PhasepaperandJ4logicalorder do not certify3Dpin1',['docs','schematic','photo-4']),('motor-y','XH2.54-4P','PhasepaperandJ5logicalorder do not certify3Dpin1',['docs','schematic','photo-4']),('motor-z','XH2.54-4P','PhasepaperandJ6logicalorder do not certify3Dpin1',['docs','schematic','photo-4']),('limit','XH2.54-4P','COM/Z/Y/Xpaper and J3source order oppositefacesnotmapped',['docs','schematic','photo-5']),('dc-input','DC35135','9–24Vcenterpositive, schematicDC5.5conflict, no fitverified',['docs','schematic','photo-5']),('isp','ISP-6PAD','Unpopulatedsixpads only, no includedheader/3Dpin1',['photo-0','schematic'])]]))
 p=a.out/'model.json';m=json.loads(p.read_text());m['dimensions'].update(scope='drawing-body-plus-posts',sourceId='dimensions',notes='Drawing54square/body13.2/whole19.7 conflicts article54.2square/body13.2; no dimensionalfit claim. Paperstandoff .012mm.');m['provenance']['reproducer']=dict(file='tools/rebuild-stack055-m035.py',sha256=sha(__file__),helperFile='tools/rebuild-stack051-k012c.py',helperSha256=sha(R/'tools/rebuild-stack051-k012c.py'),upstreamHelperFile='tools/resume-k116-common-v1.py',upstreamHelperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,hiddenPCB='UNKNOWN envelope andhiddenDRV8825/contactlayout, not fullfactoryPCB',physicalMating=False,guestExecution=False);m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='M035GRBLmodule',packageQuantity=1,modeledQuantity=1,scope='Visibleexteriorenvelopes only, hiddenPCB/driver/powercontacts unknown')],unmodeledFunctionalDetails=['HiddenPCB/DRV8825/ISPcontactmap','GRBL/AVR/hostfirmware execution','Motor/limit/microstep/current/thermal/power/DIPbehavior'],noBehaviorImplemented=True);m['presentation']['focusTargets']=[dict(id='unknown',label='GRBL主PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back')];write(p,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(p);v['sourceBoundedOnly']=True;write(a.out/'verification.json',v);return dict(modelSha256=sha(p),parts=len(m['parts']),derived=len(m['derivedParts']))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use emptyoutput';print(json.dumps(build(args.output)))
