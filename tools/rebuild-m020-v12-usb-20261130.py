#!/usr/bin/env python3
"""ExactM020-V12 ownsource geometry. No otherSKU geometry/host behavior."""
import argparse,json,math,pathlib
from shapely.geometry import Point,box as polybox
from shapely.affinity import scale
from accessory_expansion_asset import box,cyl,circle,group,write,sha
from module_source_bound_20261130 import SourceBoundAsset,contour
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-usb-v12-m020-v12'
def tubeX(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def tubeY(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=SourceBoundAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];frame=box(54,54,6.6,z=-3.3,r=5).cut(box(50.8,50.8,6.8,z=-3.4,r=3.4))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.union(cyl(3.5,6.6,x,y,-3.3))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.union(cyl(2.5,6.6,x,y,-3.3))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.cut(cyl(1.5,7,x,y,-3.4))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.cut(cyl(.8,7,x,y,-3.4))
 frame=frame.cut(box(15.2,4,5.5,y=-26,z=-2.6,r=.2)).cut(box(4,20.5,3.0,x=-26,z=.4,r=.1)).cut(box(20.5,4,3.0,y=26,z=.4,r=.1))
 for x in[-14,14]:frame=frame.cut(tubeY(.8,4,x,-28,.3))
 a.add('case-frame',frame,'shell','#424744',refs,notes='Own54x54/6.6mmframe/R5 andtwofront1.6holes perown drawing; walls/bosses estimates±.8mm not nativeCAD.');frameIds=['case-frame'];components=[]
 board=polybox(-25.6,-25.6,25.6,25.6).buffer(-3.5).buffer(3.5,resolution=24)
 for x in[-22,22]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(1.65,resolution=32))
 for x in[-18,18]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(.9,resolution=24))
 ring,holes=contour(board);a.pcb([51.2,51.2,1],[0,0,2.8],outline=ring,holes=holes,labelSide='back',labelSize=[4.4,2.1],labelOffset=[-5.5,5.3],color='#202b23',notes='Ownestimated1mmviewingcarrier; hiddenPCBoutline/layers/route UNKNOWN underownMAXbody. No relatedUnitgeometry.')
 known=board.difference(polybox(16.1,-19,23,19))
 for x in[-18,18]:
  for y in[-22,22]:known=known.difference(Point(x,y).buffer(1.95,resolution=32))
 for i,region in enumerate([known]if known.geom_type=='Polygon'else list(known.geoms)):
  ring,holes=contour(region.buffer(-.035,join_style=2));a.photo_surface('pcb-own-front-visible-'+str(i),a.source_photo(0).name,ring,[0,0,3.31],[8.89/800,0,.5,0,8.89/800,.5],['photo-0','dimensions'],holes=holes,notes='OwnfrontvisiblebarePCB/silkscreenonly, excludedheads/MBUS. Origin400px,8.89px/mm approximate±.8mm, not fullproductpainting.')
 back=board
 for rect in[(16.1,-19,23,19),(-8,-27,8,-12.3),(7,-22,14.6,-15),(-9.3,1,-1.5,9.6),(2,-7.3,8,7),(1.6,9,6.3,13.6),(-12,8,-6.3,15.2),(-12,-3.5,-5.7,3.7),(7,-10.5,12.7,-3.9)]:back=back.difference(polybox(*rect))
 for x in[-18,18]:
  for y in[-22,22]:back=back.difference(Point(x,y).buffer(2,resolution=24))
 for i,region in enumerate([back]if back.geom_type=='Polygon'else list(back.geoms)):
  ring,holes=contour(scale(region.buffer(-.035,join_style=2),xfact=1,yfact=-1,origin=(0,0)));a.photo_surface('pcb-own-back-visible-'+str(i),a.source_photo(1).name,ring,[0,0,2.29],[-8.89/800,0,.5,0,-8.89/800,.5],['photo-1','dimensions'],holes=holes,rotation=[math.pi,0,0],notes='Ownbarebackprintedcarrieronly, allmajor3Dcomponents/connectorareas removed; tinyflatvisiblepads remainpixels, not height/hiddenroute reconstruction.')
 for i,(x,y,px,py)in enumerate([(-18,22,239,204),(18,22,560,204),(-18,-22,240,596),(18,-22,562,596)]):
  n='source-visible-head-'+str(i);a.add(n,cyl(1.75,.6,x,y,3.3),'fastener','#b6bcb4',['photo-0','dimensions'],notes='Ownvisiblehead only, no hiddenstandardthread.');frameIds.append(n);frameIds.append(a.photo_surface(n+'-own-face',a.source_photo(0).name,circle(0,0,1.48),[x,y,3.91],[8.89/800,0,px/800,0,8.89/800,1-py/800],['photo-0','dimensions']))
 a.add('mbus-front-insulator',box(6.1,38.3,1.5,x=19.5,z=3.3,r=.15),'connector','#151e17',['photo-0','dimensions']);female=box(6.1,38.3,4.5,x=19.5,z=-2.2,r=.15)
 for col,x in enumerate([18.23,20.77]):
  for i in range(15):
   y=17.78-i*2.54;female=female.cut(box(1.1,1.1,3.3,x=x,y=y,z=-2.3,r=.08));a.add('mbus-front-male-'+str(col)+'-'+str(i),box(.5,.5,4.7,x=x,y=y,z=4.8),'contact','#bec6bb',['photo-0','photo-3','dimensions'],notes='Own2x15male nominalpitch/heightestimate; localpin1/endview/hostfit unverified.');a.add('mbus-back-visible-contact-'+str(col)+'-'+str(i),box(.42,.42,.3,x=x,y=y,z=.4),'contact','#aeb9a8',['photo-1'],notes='Actualownfemaleviewingmouth; estimatedcontactnotphysicalpassthrough/fit approval.')
 a.add('mbus-back-female-housing',female,'connector','#151e17',['photo-1','dimensions'],notes='Thirtyindividualtrueholes,4.5housing/3.2viewdepth estimated±1mm, no manufacturedcontactfit.')
 # Exactsource has8Psideinput/output:5GPIO plus3powerpins. No Grove.
 for bank in['input','output']:
  if bank=='input':body=box(7.3,20.4,2.54,x=-23.35,z=.5,r=.1)
  else:body=box(20.4,7.3,2.54,y=23.35,z=.5,r=.1)
  for i in range(8):
   p=8.89-i*2.54
   if bank=='input':body=body.cut(box(5.2,1.05,1.05,x=-24.5,y=p,z=1.25,r=.05));contact=box(.35,.44,.38,x=-21.85,y=p,z=1.6)
   else:body=body.cut(box(1.05,5.2,1.05,x=-p,y=24.5,z=1.25,r=.05));contact=box(.44,.35,.38,x=-p,y=22.025,z=1.6)
   a.add(bank+'-8p-visible-contact-'+str(i),contact,'contact','#adb7a5',['photo-1','photo-4'if bank=='output'else'photo-5','dimensions'],notes='Own8individualfemalecontactview,nominal2.54pitch; names/powerprintedsourceonly, physicalpin1/route/fit unknown.')
  a.add(bank+'-8p-female-housing',body,'connector','#142019',['photo-1','photo-4'if bank=='output'else'photo-5','dimensions'],notes='Own8Prightanglefemale,20.4width fromown drawing; estimated5.1viewingdepth with8realholes, no matingapproval.')
 # USB-A sourcefrontsocket, deepmetalwall+blacktongue+fourvisiblegoldcontacts.
 outer=box(14.5,13.2,5.2,y=-20.4,z=-2.4,r=.25);usb=outer.cut(box(13.5,10.8,4.15,y=-21.7,z=-1.9,r=.2));a.add('usb-a-source-metal-shell',usb,'connector','#a8b3aa',['photo-1','photo-2','dimensions','official-docs'],notes='OwnUSB-Ametalouter14.5x5.2mouth estimate±.8mm;10.7deepviewwellestimated±1.5, no IEC/USBmating/calibration approval.');components.append('usb-a-source-metal-shell');a.add('usb-a-source-tongue',box(10.4,8.8,1.15,y=-22.4,z=-.2,r=.1),'connector','#18211a',['photo-2','photo-6'],notes='Ownvisibleblacktongue estimated, no hiddenrearcontactmould.');components.append('usb-a-source-tongue')
 for i in range(4):n='usb-a-source-contact-'+str(i);a.add(n,box(.6,5.3,.12,x=(i-1.5)*2,y=-22.6,z=-.32),'contact','#c3b57a',['photo-2'],notes='FourvisibleUSB2contactstrips only, standardtypenominalpitchestimate; localendview/pin1/electricalroute unknown.');components.append(n)
 # ExactsourceemptyMX1.25battery2P, mouthnormal-Z. No includedcell.
 mx=box(4.5,4.1,3.1,x=10.7,y=-18.8,z=-.8,r=.15).cut(box(2.9,2.1,2.4,x=10.7,y=-18.8,z=-.9,r=.1));a.add('mx125-source-empty-battery-housing',mx,'connector','#e0dfbd',['photo-1','photo-6','official-docs'],notes='OwnemptyMX1.25-2P,sourcevisiblewall/notch approximate; no fakeincludedcell, polarity/charging/protection/fit unverified.');components.append('mx125-source-empty-battery-housing')
 for i in range(2):n='mx125-source-visible-contact-'+str(i);a.add(n,box(.35,.35,.35,x=10.7+(i-.5)*1.25,y=-18.8,z=.9),'contact','#b9bea3',['photo-1','official-docs'],notes='Own2contacts/1.25nominaltypepitch,localpin1unknown.');components.append(n)
 # OwnbackMAXvisiblebody, not frontprintedfunctionaldiagram or a host MCU.
 n='source-visible-max3421-body';a.add(n,box(6.2,6.2,1.6,x=-5.5,y=5.3,z=.7,r=.12),'source-visible-component','#263028',['photo-1','schematic'],notes='OwnsourcevisibleMAXbodyenvelope±.8mm, no nativepackage/hiddenwires.');components.append(n);tex=a.quad_texture(n+'-own-face',1,[[430,327],[468,327],[468,371],[430,371]],[6,6],(400,400));components.append(a.photo_surface(n+'-own-face',tex,[[-3,-3],[3,-3],[3,3],[-3,3]],[-5.5,5.3,.69],[-1/6,0,.5,0,-1/6,.5],['photo-1','dimensions'],rotation=[math.pi,0,0],notes='OnlyownMAXpackageprintedfacequad, exactsourcepixels rectified; frontphotochipbox isonlyprinteddiagram.'))
 for side in range(4):
  for i in range(8):
   t=(i-3.5)*.65;x=-5.5+(t if side<2 else(-3.7 if side==2 else 3.7));y=5.3+((-3.7 if side==0 else 3.7)if side<2 else t);n='max-visible-pad-'+str(side)+'-'+str(i);a.add(n,box(.4 if side<2 else 1.0,1.0 if side<2 else .4,.25,x=x,y=y,z=2.0,r=.04),'source-visible-contact','#a7b0a5',['photo-1'],notes='Ownvisible8padsperside approximation, hiddenbends/routes unknown.');components.append(n)
 # Sourcebanks:3SS+2INT; fixedvisiblelevers not interactivecontrol.
 for bank,(count,yc)in enumerate([(2,4.8),(3,-2.3)]):
  h=3.4 if count==2 else 4.8;n='source-dip-'+str(bank);a.add(n,box(5.2,h,1.5,x=5.2,y=yc,z=.8,r=.1),'source-visible-component','#1b241e',['photo-1','schematic'],notes='Own2INT/3SSbank, sourcefixedposition; no fakecontrol/selectorstate or GPIOshort.');components.append(n)
  for i in range(count):n2=n+'-visible-lever-'+str(i);a.add(n2,box(1.5,.55,.55,x=5.2,y=yc+(i-(count-1)/2)*1.15,z=.25,r=.05),'source-visible-component','#c6cabb',['photo-1'],notes='Ownsourcevisiblelever count/estimate only, not clickableDIP.');components.append(n2)
 for i,(x,y,w,h)in enumerate([(3.8,11.2,1.6,3.1),(9.8,-6.9,2.9,3.4)]):
  n='source-visible-yellow-cap-'+str(i);a.add(n,box(w,h,1.2,x=x,y=y,z=1.1,r=.1),'source-visible-component','#c9b35e',['photo-1'],notes='Ownsourcevisibleyellowcomponentenvelope, identity/hiddenvalue not guessed.');components.append(n)
 for i,(x,y)in enumerate([(-9,11.8),(-9,.3)]):
  n='source-visible-metal-package-'+str(i);a.add(n,box(3.4,2.6,1.0,x=x,y=y,z=1.3,r=.2),'source-visible-component','#adb7ad',['photo-1'],notes='Ownsourcevisiblemetalcanenvelope only, axispose/heightestimated, exactpartnotassigned.');components.append(n)
 frameIds.append(a.paper('side-usb-own-name',3,[311,409,619,461],[28,4.9],[27.015,0,-.1],rotation=[math.pi/2,math.pi/2,0],radiusMm=0,notes='OwnUSBV1.2casepaperonly, estimatedsize/pose±1mm.'))
 frameIds.append(a.paper('input-own-logical-paper',5,[281,428,516,467],[21.5,3.4],[-27.015,0,-1.4],rotation=[math.pi/2,-math.pi/2,0],radiusMm=0,notes='OwnIN0..4/railpaper exactpixels; no localphysicalpin1approval.'))
 frameIds.append(a.paper('output-own-logical-paper',4,[286,431,516,467],[21.5,3.4],[0,27.015,-1.4],rotation=[-math.pi/2,0,math.pi],radiusMm=0,notes='OwnOUT0..4/railpaper exactpixels, sourceorientationindependentlyread.'))
 a.anchors=[dict(id=n,type=t,centerMm=c,rotation=r,allowConnections=False,pinOrderStatus='Ownsourceinterfaceonly; localpin1/endview/route/physicalfit andpowerscheme unverified',sourceIds=s)for n,t,c,r,s in[('mbus-front','M5BUS-30P-male',[19.5,0,9.5],[0,0,0],['photo-0','official-docs']),('mbus-back','M5BUS-30P-female',[19.5,0,-2.2],[math.pi,0,0],['photo-1','official-docs']),('usb-a','USB-A',[0,-27,.2],[math.pi/2,0,0],['photo-2','official-docs']),('input-8p','2.54mm-8P-input',[-27,0,1.8],[math.pi/2,-math.pi/2,0],['photo-5','dimensions']),('output-8p','2.54mm-8P-output',[0,27,1.8],[math.pi/2,0,math.pi],['photo-4','dimensions']),('battery-2p','MX1.25-2P',[10.7,-18.8,-.8],[math.pi,0,0],['photo-1','official-docs'])]]
 report=a.finish([group('frame-inspection',frameIds,[-35,0,-16],refs,'Ownframe/paper/headsmoverigid, inspectiononly not actualdisassembly.'),group('source-components-inspection',components,[0,25,-20],['photo-1','dimensions'],'Ownvisiblecomponentenvelopes move toexposeUNKNOWN, hiddenlayers/routes unmodeled.')]);p=pathlib.Path(output)/'model.json';m=json.loads(p.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Ownvisibleexterior/boardfaces/components; hiddenPCB/contacts/routes unknown',includedFunctionalResources=[dict(item='M020-V12mainmodule',packageQuantity=1,modeledQuantity=1)],batteryIncluded=False,guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='usb',label='USB-A · 禁连',partId='usb-a-source-metal-shell')];m['provenance'].update(cadStatus='No exactM020-V12nativeCAD accepted; exactownsourcephoto/dimensionestimate only, no relatedUSBUnitgeometry.',sourceLicense='Generatedgeometry projectcode; manufacturerphotos/drawings retainpublisher rights, not MIT relicensing.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py'),ownHelperFile='tools/module_source_bound_20261130.py',ownHelperSha256=sha(R/'tools/module_source_bound_20261130.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN actualoutline/layers/routes; ownvisiblecarrierfaces andcomponentfacepixels only',guestExecution=False,physicalMating=False);write(p,m);report.update(modelSha256=sha(p),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Use emptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
