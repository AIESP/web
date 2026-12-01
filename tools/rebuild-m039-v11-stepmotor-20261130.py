#!/usr/bin/env python3
"""OwnM039-V11 exterior and oneincluded8mate set; no otherSKUgeometry."""
import argparse,json,math,pathlib,numpy as np,cv2,cadquery as cq
from PIL import Image
from shapely.geometry import Point,box as polybox
from accessory_expansion_asset import box,cyl,circle,group,write,sha
from module_source_bound_20261130 import SourceBoundAsset,contour
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-stepmotor-driver-v11-m039-v11'
def tubeX(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def tubeY(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=SourceBoundAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];frame=box(54,54,13.2,z=-6.6,r=5).cut(box(50.6,50.6,13.4,z=-6.7,r=3.3))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.union(cyl(3.5,13.2,x,y,-6.6))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.union(cyl(2.5,13.2,x,y,-6.6))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.cut(cyl(1.5,14,x,y,-6.7))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.cut(cyl(.8,14,x,y,-6.7))
 frame=frame.cut(box(4,36.8,9.5,x=-26,z=-2.8,r=.15)).cut(box(31.3,4,9.5,y=26,z=-2.8,r=.15)).cut(box(16.4,4,10.4,x=-7.3,y=-26,z=-3.8,r=.2)).cut(box(9.2,4,10.4,x=8.8,y=-26,z=-3.8,r=.3));a.add('case-frame',frame,'shell','#373e38',refs,notes='Own54x54/13.2/R5/44M3spacing and36innerheadspacing fromownPDF. Wall/boss/portclearance estimates±.8..1.5mm not nativeCAD.');frameIds=['case-frame'];components=[]
 board=polybox(-25.6,-25.6,25.6,25.6).buffer(-3.5).buffer(3.5,resolution=24)
 for x in[-22,22]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(1.65,resolution=32))
 for x in[-18,18]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(.9,resolution=24))
 ring,holes=contour(board);a.pcb([51.2,51.2,1],[0,0,6.1],outline=ring,holes=holes,labelSide='back',labelSize=[6,2.2],labelOffset=[8.5,-7],color='#1c2a20',notes='Ownestimatedviewingcarrier. Actualhiddenoutline/layers/route UNKNOWN underownsourcecap; backbareboard not synthesized fromanotherSKU.')
 # Four sourceM3centers map only ownPCBplane. ExcludeMBUS/heads beforecarrier.
 world=np.array([[-22,22],[22,22],[22,-22],[-22,-22]],np.float32);pixels=np.array([[142,317],[437,153],[654,393],[343,586]],np.float32);M=cv2.getPerspectiveTransform(world,pixels);quad=cv2.perspectiveTransform(np.array([[[-25.6,25.6],[25.6,25.6],[25.6,-25.6],[-25.6,-25.6]]],np.float32),M)[0].astype(float).tolist();tex=a.quad_texture('pcb-own-front-rectified',0,quad,[51.2,51.2],(1200,1200));known=board.difference(polybox(16.1,-19,23,19))
 for x in[-18,18]:
  for y in[-22,22]:known=known.difference(Point(x,y).buffer(1.95,resolution=32))
 for i,region in enumerate([known]if known.geom_type=='Polygon'else list(known.geoms)):
  ring,holes=contour(region.buffer(-.04,join_style=2));a.photo_surface('pcb-own-front-visible-'+str(i),tex,ring,[0,0,6.61],[1/51.2,0,.5,0,1/51.2,.5],['photo-0','dimensions'],holes=holes,notes='OnlyownbarefrontPCB/silkscreen, sourceM3centers142/317,437/153,654/393,343/586 manuallyprojectiveregistered. Wholephotoproduct/case/ports not usedasflatbox; residualposeabout±2mm, no1:1 calibration.')
 for i,(x,y,px,py)in enumerate([(-18,-22,374,558),(-18,22,169,293),(18,-22,629,399),(18,22,412,154)]):
  n='source-visible-head-'+str(i);a.add(n,cyl(1.75,.6,x,y,6.6),'fastener','#b5bdb3',['photo-0','dimensions'],notes='Ownvisiblehead only; hiddenstandardthread/shank unverified.');frameIds.append(n);headtex=a.quad_texture(n+'-own-face',0,[[px-15,py-12],[px+15,py-12],[px+15,py+12],[px-15,py+12]],[3,3],(180,180));frameIds.append(a.photo_surface(n+'-own-face',headtex,circle(0,0,1.45),[x,y,7.21],[1/3,0,.5,0,1/3,.5],['photo-0','dimensions'],notes='Onlyownactualvisibleheadfacepixels manuallyregistered/resampled; abovePCBparallax not inheritedfromPCBhomography, not exactmanufacturedsocketgeometry.'))
 a.add('mbus-front-insulator',box(6.1,38.3,1.5,x=19.5,z=6.6,r=.15),'connector','#152019',['photo-0','photo-4','dimensions']);female=box(6.1,38.3,5.1,x=19.5,z=.5,r=.15)
 for col,x in enumerate([18.23,20.77]):
  for i in range(15):
   y=17.78-i*2.54;female=female.cut(box(1.1,1.1,3.7,x=x,y=y,z=.4,r=.08));a.add('mbus-front-male-'+str(col)+'-'+str(i),box(.5,.5,5,x=x,y=y,z=8.1),'contact','#b5beb1',['photo-0','photo-3','photo-4','dimensions'],notes='Own30male nominal2.54pitch/heightestimate; localpin1/hostfit unverified.');a.add('mbus-back-visible-contact-'+str(col)+'-'+str(i),box(.42,.42,.35,x=x,y=y,z=2.6),'contact','#aab5a5',['photo-1'],notes='Ownfemalevisiblecontact only; actualhiddenpassthrough/fit unverified.')
 a.add('mbus-back-female-housing',female,'connector','#142019',['photo-1','dimensions'],notes='Own30individualtrueviewingcavities, depthsestimated±1mm not manufacturedfit.')
 # Three own4Pmotorreceptacles on-X. Ownsource+Yrowhasfour2Pinputs.
 for j,y in enumerate([12.4,0,-12.4]):
  body=box(8,12.0,8.3,x=-23,y=y,z=-2.5,r=.15).cut(box(6.1,10.2,5.8,x=-24.05,y=y,z=-1.25,r=.12))
  for i in range(4):body=body.cut(box(2,1.5,1.4,x=-26.1,y=y+(i-1.5)*2.54,z=-2.6,r=.08));a.add('motor-4p-visible-contact-'+str(j)+'-'+str(i),tubeX(.3,2.8,-25.4,y+(i-1.5)*2.54,1.6),'contact','#b4bfa6',['photo-3','official-docs'],notes='Own4sourcecontacts nominal2.54pitch. Physicalpin1/B-/B+/A-/A+endview/hiddenkeyfit not accepted.')
  a.add('motor-4p-receptacle-'+str(j),body,'connector','#329b58',['photo-0','photo-1','photo-3','dimensions'],notes='Own3motorchannels,36.8mm bankspan estimate. Openmouth/notches approximate, not exactkeyingfit or electricalwiring.')
 for j,x in enumerate([-11.4,-3.8,3.8,11.4]):
  body=box(7.3,8,8.3,x=x,y=23,z=-2.5,r=.15).cut(box(5.6,6.1,5.8,x=x,y=24.05,z=-1.25,r=.12))
  for i in range(2):body=body.cut(box(1.5,2,1.4,x=x+(i-.5)*2.54,y=26.1,z=-2.6,r=.08));a.add('input-2p-visible-contact-'+str(j)+'-'+str(i),tubeY(.3,2.8,x+(i-.5)*2.54,22.6,1.6),'contact','#b4bfa6',['photo-0','photo-1','official-docs'],notes='Own2contactinputbank, not Grove; localpin1/route unverified.')
  a.add('input-2p-receptacle-'+str(j),body,'connector','#329b58',['photo-0','photo-1','dimensions'],notes='Own4input2Pbank, approximatephysicalmouth/notches, logicalinputschematic not localpin1approval.')
 # HT3.96PWR4854P andDC5521 are separate9-24Vports, not Grove.
 orange=box(17.1,10,10,x=-7.3,y=-22,z=-3.6,r=.18).cut(box(15.8,6.8,6.5,x=-7.3,y=-23.7,z=-.35,r=.15));a.add('pwr485-ht396-source-housing',orange,'connector','#e77821',['photo-1','photo-2','official-docs','dimensions'],notes='OwnorangeHT3.96-4P,17.1x10x10envelope and6.7deeptruecavity sourceestimate±1.5mm. RS485+9-24Vfunction stated, not wirefit/localpin1approval.')
 a.add('pwr485-source-visible-white-band',box(16.1,.1,2.3,x=-7.3,y=-27.0,z=-3.5),'connector','#e0e3d5',['photo-2'],notes='Ownvisiblewhitebandonly, material/hiddeninsert unassigned; not generatedlabel.')
 for i in range(4):a.add('pwr485-visible-contact-'+str(i),tubeY(.36,3,x=-7.3+(i-1.5)*3.96,y=-25.4,z=2.8),'contact','#b8c1a6',['photo-2','official-docs'],notes='Own4visibleposts/3.96nominaltypepitch, sourcepaperB/A/HV/G remainslogicalonly; physicalpin1/fit unknown.')
 jack=box(8.6,11,9.4,x=8.8,y=-21.5,z=-4,r=.25).cut(tubeY(2.75,6.5,8.8,-27.1,.9));a.add('dc5521-source-jack-body',jack,'connector','#152019',['photo-1','photo-2','dimensions','official-docs'],notes='OwncenterpositiveDC5521only, true6.4deepmouthestimated±1.5mm; no powerscheme/fitbudget proof.');a.add('dc5521-source-rim',tubeY(3.5,.3,8.8,-27,.9).cut(tubeY(2.75,.4,8.8,-27.05,.9)),'connector','#19231a',['photo-2','dimensions']);a.add('dc5521-source-center-pin',tubeY(1,2,8.8,-26,.9),'contact','#b6beb0',['photo-2','official-docs'],notes='Ownstatedcenterpositive/nominalpole, no actualwirefit.')
 # Threeownsourcevisibleheatsinks, eachfinitebase/sevenfins; not inventedhiddenHRlayout.
 for j,y in enumerate([15,3.5,-8]):
  sink=box(8.6,9.2,.8,x=-7.7,y=y,z=4.8,r=.08)
  for k in range(7):sink=sink.union(box(.65,9.2,4.25,x=-7.7+(k-3)*1.2,y=y,z=.6,r=.06))
  n='source-visible-heatsink-'+str(j);a.add(n,sink,'source-visible-component','#b4beb6',['photo-1','dimensions'],notes='Own3visiblealuminumsink silhouettes,7estimatedvisiblefins/8.6x9.2x5mm±1.5; exactfin/CAD/thermalmounting/hiddenHR8825mechanics unverified.');components.append(n)
  n='source-visible-adjuster-'+str(j);a.add(n,box(3.7,3.7,1.7,x=.3,y=y,z=3.9,r=.1),'source-visible-component','#a7b1a3',['photo-1','dimensions'],notes='Ownsourcecurrenttrimbody envelopeonly, no clickable/calibratedcurrentcontrol.');components.append(n);n2=n+'-visible-center';a.add(n2,cyl(.9,.3,.3,y,3.6).cut(box(.35,2,.4,x=.3,y=y,z=3.55)),'source-visible-component','#667564',['photo-1'],notes='Ownvisibletrimmerslotestimate, no inventedsetting.');components.append(n2)
 n='source-visible-electrolytic-cap';a.add(n,cyl(4.1,7.5,8.5,-7,-1.9),'source-visible-component','#1a241c',['photo-1','dimensions'],notes='Ownsourcevisiblecylinder8.2x7.5estimated±1.5, not hiddenchemistry/packageCAD.');components.append(n);image=np.array(Image.open(a.source_photo(1)).convert('RGB'));roi=cv2.cvtColor(image[416:491,325:413],cv2.COLOR_RGB2GRAY);cs,_=cv2.findContours((roi>180).astype('uint8'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);c=max(cs,key=cv2.contourArea).copy();c[:,:,0]+=325;c[:,:,1]+=416;(cx,cy),(ew,eh),angle=cv2.fitEllipse(c);theta=math.radians(angle);u=np.array([math.sin(theta),-math.cos(theta)])*eh/2;v=np.array([math.cos(theta),math.sin(theta)])*ew/2;center=np.array([cx,cy]);quad=[(center-u-v).tolist(),(center+u-v).tolist(),(center+u+v).tolist(),(center-u+v).tolist()];assert cv2.contourArea(np.array(quad,np.float32),oriented=True)>0;t=a.quad_texture('source-cap-own-printed-face',1,quad,[8,8],(400,400));components.append(a.photo_surface('source-cap-own-printed-face',t,circle(0,0,3.9),[8.5,-7,-1.91],[-1/8,0,.5,0,-1/8,.5],['photo-1','dimensions'],rotation=[math.pi,0,0],notes='Ownwhitecapface sourcepixels only, manuallyprojectiveestimatedparallax; no syntheticcomponenttext.'))
 for j,(x,y,w,h)in enumerate([(7.2,15.2,5.8,5.8),(9.5,5.3,5.1,5.1),(3.1,3.6,4.5,5)]):
  n='source-visible-ic-'+str(j);a.add(n,box(w,h,1.5,x=x,y=y,z=4.1,r=.12),'source-visible-component','#1c281f',['photo-1','dimensions'],notes='Ownvisiblecomponentenvelope fromowndimension/backphoto±1.5mm. No exactchipidentity/hiddenpackage/route guessed.');components.append(n)
 frameIds.append(a.paper('motor-own-logical-paper',3,[168,480,627,516],[36.8,2.85],[-27.015,0,-4.3],rotation=[math.pi/2,-math.pi/2,0],radiusMm=0,notes='OwnX/Y/Z B-/B+/A-/A+paperpixels; localpin1/endview not accepted.'))
 frameIds.append(a.paper('side-step-own-name',4,[273,375,658,519],[30.3,11.2],[27.015,0,-.15],rotation=[math.pi/2,math.pi/2,0],radiusMm=0,notes='OwnSTEPMOTORDRIVERV1.1label independentofshell.'))
 frameIds.append(a.paper('front-pwr485-own-paper',2,[141,384,198,512],[4.6,10.1],[-18.1,-27.015,.15],rotation=[math.pi/2,0,0],radiusMm=0,notes='OwnPWR485B/A/HV/G/hosttablepaperonly, not genericGrove or physicalpin1.'))
 frameIds.append(a.paper('front-dc-own-paper',2,[574,383,634,523],[4.7,11.1],[16.1,-27.015,-.1],rotation=[math.pi/2,0,0],radiusMm=0,notes='OwnDCINPUT9–24Vsourcepaper only.'))
 mates=[]
 for j,(pins,x,y,orangeMate)in enumerate([(2,-18,-43,False),(2,-10,-43,False),(2,-2,-43,False),(2,6,-43,False),(4,-15,-55,False),(4,0,-55,False),(4,15,-55,False),(4,43,0,True)]):
  if orangeMate:
   z=-5.6;body=box(17.5,6.0,2.2,x=x,y=y-2.1,z=z,r=.18).union(box(17.5,4.4,9.2,x=x,y=y+2.9,z=z,r=.18))
   for xx in[-4.0,4.0]:
    web=cq.Workplane('YZ').polyline([(y+.8,z+7.6),(y+.8,z+2.1),(y-4.0,z+2.1)]).close().extrude(.85).translate((x+xx-.425,0,0));body=body.union(web)
   for i in range(4):body=body.cut(cyl(1.12,2.7,x+(i-1.5)*3.96,y+2.9,z+6.6)).cut(tubeY(.85,3.2,x+(i-1.5)*3.96,y-5.2,z+1.1))
   a.add('included-mate-'+str(j),body,'included-functional-resource','#e98225',['photo-5','official-docs'],notes='OwnposterorangeHT3.96-4P exterior:17.5x10.2x9.2estimate±1.5mm, highrearscrewbank/lowfrontplatform/twotriangularwebs/fourtopwells/fourfrontwiremouths. Sourcevisibleoutlineonly, hiddenclamp/conductor/keyfit unknown.')
   mates.append('included-mate-'+str(j))
   for i in range(4):
    n='included-orange-visible-screwhead-'+str(i);a.add(n,cyl(.82,.22,x+(i-1.5)*3.96,y+2.9,z+6.65),'source-visible-contact','#b6bcb1',['photo-5'],notes='Ownposterfoursilverscrewheaddiscs visiblyinsidewells; slot/thread/clamp/hiddenconductor notresolved or invented. Nominalpositionestimate±1mm, no physical/electricalfit.');mates.append(n)
   continue
  pitch=3.96 if orangeMate else 2.54;w=17.5 if orangeMate else(pins*2.54+.8);h=10.2 if orangeMate else 7.6;d=9.2 if orangeMate else 5.8;z=-5.6;body=box(w,h,d,x=x,y=y,z=z,r=.2)
  for i in range(pins):body=body.cut(cyl(.8 if not orangeMate else 1.1,3.2,x+(i-(pins-1)/2)*pitch,y-.4,z+d-3.1)).cut(tubeY(.85 if not orangeMate else 1.1,3.2,x+(i-(pins-1)/2)*pitch,y-h/2-.1,z+1.5))
  n='included-mate-'+str(j);a.add(n,body,'included-functional-resource','#e98226'if orangeMate else'#449f60',['photo-5','official-docs'],notes='Oneownincludedfunctionalmatemodel,sourceposterquantity/type/color andnominalpitch, approximateexternalholes/body; hiddenclamp/conductor/realfit unknown. Not installedduplicate.');mates.append(n)
  for i in range(pins):n2=n+'-visible-web-'+str(i);a.add(n2,box(1.8 if not orangeMate else 2.6,2.3,2.7,x=x+(i-(pins-1)/2)*pitch,y=y+h/2+1.1,z=z+1.0,r=.1),'included-functional-resource','#e98226'if orangeMate else'#449f60',['photo-5'],notes='Ownposterfrontnoseweb exteriorestimate only.');mates.append(n2)
 a.anchors=[dict(id=n,type=t,centerMm=c,rotation=r,allowConnections=False,pinOrderStatus='Logicalsourceinterfaceonly, localpin1/endview/route/fit/powerbudget unverified',sourceIds=s)for n,t,c,r,s in[('mbus-front','M5BUS-30P-male',[19.5,0,13.1],[0,0,0],['photo-0','dimensions']),('mbus-back','M5BUS-30P-female',[19.5,0,.5],[math.pi,0,0],['photo-1','dimensions']),('pwr485','HT3.96-4P',[-7.3,-27,2.8],[math.pi/2,0,0],['photo-2','official-docs']),('dc5521','DC5521',[8.8,-27,.9],[math.pi/2,0,0],['photo-2','official-docs'])]]+[dict(id='motor-'+str(j),type='KF2EDGR-2.54-4P',centerMm=[-27,y,1.6],rotation=[math.pi/2,-math.pi/2,0],allowConnections=False,pinOrderStatus='Ownlogicalmotorport, no localpin1/endview/fit',sourceIds=['photo-3','official-docs'])for j,y in enumerate([12.4,0,-12.4])]+[dict(id='input-'+str(j),type='KF2EDGR-2.54-2P',centerMm=[x,27,1.6],rotation=[-math.pi/2,0,0],allowConnections=False,pinOrderStatus='Ownlogicalinputport, no localpin1/endview/fit',sourceIds=['photo-0','photo-1','official-docs'])for j,x in enumerate([-11.4,-3.8,3.8,11.4])]
 report=a.finish([group('frame-inspection',frameIds,[-36,0,-18],refs,'Ownframe/hardware/papermoverigid, inspectiononly no assemblysequence.'),group('source-components-inspection',components,[0,28,-25],['photo-1','dimensions'],'Ownsourcevisiblecomponentsmove toexposeUNKNOWN; no inventedhiddenPCB.'),group('included-mates-inspection',mates,[12,-12,-10],['photo-5','official-docs'],'One8matefunctionalset inlooseinspectionposes only, not packagingsize/mating.')]);p=pathlib.Path(output)/'model.json';m=json.loads(p.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Ownvisibleexterior/components; hiddenPCB/contactclamps/routes unknown',includedFunctionalResources=[dict(item='M039-V11mainmodule',packageQuantity=1,modeledQuantity=1),dict(item='green2Pmate',packageQuantity=4,modeledQuantity=4),dict(item='green4Pmate',packageQuantity=3,modeledQuantity=3),dict(item='orangeHT3.96-4Pmate',packageQuantity=1,modeledQuantity=1)],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='motor',label='电机端口 · 禁连',partId='motor-4p-receptacle-1')];m['provenance'].update(cadStatus='No exactM039-V11nativeCAD accepted; ownsourcephoto/dimension reconstruction only, no olderM039/GRBL geometry.',sourceLicense='Generatedgeometry projectcode; manufacturerphotos/drawings retainpublisher rights, not MIT relicensing.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py'),ownHelperFile='tools/module_source_bound_20261130.py',ownHelperSha256=sha(R/'tools/module_source_bound_20261130.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN layers/route/clamps; ownfinitefrontcarrier/visiblecomponentfaces only',guestExecution=False,physicalMating=False);write(p,m);report.update(modelSha256=sha(p),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Use emptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
