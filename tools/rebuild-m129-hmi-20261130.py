#!/usr/bin/env python3
"""M129 sourceboundedexterior andonebuiltinbattery, no host/otherSKUinheritance."""
import argparse,json,math,pathlib,cadquery as cq,numpy as np
from PIL import Image
from shapely.geometry import Point,box as polybox
from accessory_expansion_asset import box,cyl,circle,group,write,sha
from module_source_bound_20261130 import SourceBoundAsset,contour
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-hmi-m129'
def tubeX(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def wire(points,r):
 path=cq.Workplane('XY').spline(points);normal=tuple(np.array(points[1])-np.array(points[0]));return cq.Workplane(cq.Plane(origin=points[0],normal=normal)).circle(r).sweep(path,isFrenet=True)
def build(output):
 a=SourceBoundAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];frame=box(54,54,6.6,z=-3.3,r=5).cut(box(50.6,50.6,6.8,z=-3.4,r=3.3))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.union(cyl(3.5,6.6,x,y,-3.3))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.union(cyl(2.5,6.6,x,y,-3.3))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.cut(cyl(1.5,7,x,y,-3.4))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.cut(cyl(.8,7,x,y,-3.4))
 for x in[-8,8]:frame=frame.cut(box(10.4,4,5.7,x=x,y=26,z=-2.2,r=.15))
 frame=frame.cut(box(4,14.0,3.5,x=-26,y=10.6,z=-1.8,r=.2))
 for y in[-4.5,-14.5]:frame=frame.cut(tubeX(1.35,5,-29,y,1.6))
 for y in[-1,-11]:frame=frame.cut(box(4,.9,2.6,x=-26,y=y,z=.8,r=.1))
 for x in[-14,14]:frame=frame.cut(cyl(.8,5).rotate((0,0,0),(1,0,0),-90).translate((x,-28,.0)))
 frame=frame.cut(box(3.8,4,3.0,y=-26,z=.5,r=1.0));a.add('case-frame',frame,'shell','#444a43',refs,notes='Own54x54R5/6.6frame,44M3/36innerheads andsourceports/controlwindows, wall/boss estimates±.8mm not nativeCAD.');frameIds=['case-frame'];components=[];battery=[]
 board=polybox(-25.6,-25.6,25.6,25.6).buffer(-3.5).buffer(3.5,resolution=24)
 for x in[-22,22]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(1.65,resolution=32))
 for x in[-18,18]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(.9,resolution=24))
 for x in[-14,-11.46,-8.92,-6.38,-3.84]:board=board.difference(Point(x,-23.3).buffer(.43,resolution=24))
 ring,holes=contour(board);a.pcb([51.2,51.2,1],[0,0,2.8],outline=ring,holes=holes,labelSide='back',labelSize=[10,3],labelOffset=[1.4,.9],color='#1d2b22',notes='Ownestimated1mmviewingcarrier. Fivevisibleunpopulatedfrontpads approximatedasholes, sourcevoltagelabel/conflictingSWDpinroles not accepted. Hiddenlayers/route UNKNOWN underownbattery.')
 known=board.difference(polybox(16.1,-19,23,19))
 for x in[-18,18]:
  for y in[-22,22]:known=known.difference(Point(x,y).buffer(1.95,resolution=32))
 for i,region in enumerate([known]if known.geom_type=='Polygon'else list(known.geoms)):
  ring,holes=contour(region.buffer(-.04,join_style=2));a.photo_surface('pcb-own-front-visible-'+str(i),a.source_photo(0).name,ring,[0,0,3.31],[9.76/800,0,.5,0,9.76/800,.5],['photo-0','dimensions'],holes=holes,notes='OnlyownfrontbarePCB/silkscreen, excludedMBUS/heads/visiblepadholes.400pxorigin/9.76px-per-mm estimate±.8mm, no fullproductpainting/hiddenroute.')
 for i,(x,y,px,py)in enumerate([(-18,22,220,186),(18,22,575,186),(-18,-22,223,616),(18,-22,578,616)]):
  n='source-visible-head-'+str(i);a.add(n,cyl(1.75,.6,x,y,3.3),'fastener','#b2b9ae',['photo-0','dimensions'],notes='Ownvisiblehead only, hiddenthread/shank unverified.');frameIds.append(n);frameIds.append(a.photo_surface(n+'-own-face',a.source_photo(0).name,circle(0,0,1.48),[x,y,3.91],[9.76/800,0,px/800,0,9.76/800,1-py/800],['photo-0','dimensions']))
 a.add('mbus-front-insulator',box(6.1,38.3,1.5,x=19.5,z=3.3,r=.15),'connector','#152019',['photo-0','photo-5','dimensions']);female=box(6.1,38.3,4.5,x=19.5,z=-2.2,r=.15)
 for col,x in enumerate([18.23,20.77]):
  for i in range(15):
   y=17.78-i*2.54;female=female.cut(box(1.1,1.1,3.3,x=x,y=y,z=-2.3,r=.08));a.add('mbus-front-male-'+str(col)+'-'+str(i),box(.5,.5,5,x=x,y=y,z=4.8),'contact','#bbc4b7',['photo-0','photo-5','dimensions'],notes='Own2x15male andown13.1drawingheight, nominal2.54pitch; officialcurrent13.0andlocalpin1/endview/fit remainunresolved.');a.add('mbus-back-visible-contact-'+str(col)+'-'+str(i),box(.42,.42,.3,x=x,y=y,z=.4),'contact','#adb8a6',['photo-1'],notes='Ownfemalevisiblecontact only, no hiddenpassthrough/fit approval.')
 a.add('mbus-back-female-housing',female,'connector','#152019',['photo-1','dimensions'],notes='Own30individualfemaleviewingholes,4.5housing/3.2depth estimate±1mm; localpin1/route unknown.')
 # OwnBblack/Cblueface, twoexplicitdigital/UARTports; not I2C/Qwiicautowiring.
 for name,x,color in[('port-b',-8,'#1b211d'),('port-c',8,'#0099b5')]:
  a.grove(name,[x,27,.5],rotation=[-math.pi/2,0,0],color=color,photo=2);a.add(name+'-own-visible-rear-envelope',box(10.1,3.5,5.1,x=x,y=20.4,z=-2.05,r=.1),'connector',color,['photo-0','photo-1','photo-2','dimensions'],notes='OwnvisibleHYrearbodyfootprint estimates, not hiddencontactmoulding/route. Genericnominal2mmmouths only, localpin1/hostvoltage andfit disabled.')
 # Own16-edgeknurlwheel, diameter/envelope estimatedfromownback/sourcePDF.
 points=[]
 for i in range(128):
  angle=2*math.pi*i/128;radius=7.7 if i%8 in[0,1,6,7]else 7.2;points.append((-21.1+radius*math.cos(angle),10.6+radius*math.sin(angle)))
 wheel=cq.Workplane('XY').polyline(points).close().extrude(4.0).translate((0,0,-1.7));a.add('source-visible-encoder-wheel',wheel,'source-visible-component','#17211b',['photo-1','photo-3','dimensions'],notes='Ownsourcevisibleknurledwheel silhouette, estimated16periods/r7.2..7.7/4mmthickness and1.8protrusion. Exactencoderpackage/hiddenaxle/rotation/detents unknown, no interactivecontrol.');components.append('source-visible-encoder-wheel');tex=a.crop('encoder-own-face',1,[527,234,659,368],size=[14,14],radiusMm=0);components.append(a.photo_surface('encoder-own-face',tex,circle(0,0,6.8),[-21.1,10.6,-1.71],[-1/14,0,.5,0,-1/14,.5],['photo-1','dimensions'],rotation=[math.pi,0,0],notes='Onlyownencoderblackface sourcepixels, not generatedmould/markings; registeredcrop estimate±1mm.'))
 for j,y in enumerate([-4.5,-14.5]):
  n='source-button-body-'+str(j);a.add(n,box(4.6,4.5,4.1,x=-24.5,y=y,z=-1.8,r=.15),'source-visible-component','#151f18',['photo-1','photo-3','dimensions'],notes='Ownsourcevisiblebuttonbody, source4.5switchdescription/estimate, no hiddenelectricalnet or fakebuttonfunction.');components.append(n);n2='source-button-visible-plunger-'+str(j);a.add(n2,tubeX(1.25,2.3,-27.8,y,1.6),'source-visible-component','#151e18',['photo-3','dimensions'],notes='Own2.5diameter/0.8protrudingblackbutton fromdrawing, sourcepose/fit unverified, noninteractive.');components.append(n2)
 for j,y in enumerate([-1,-11]):
  n='source-visible-led-package-'+str(j);a.add(n,box(2.4,1.4,.8,x=-23,y=y,z=1.5,r=.1),'source-visible-component','#c4c7aa',['photo-1','photo-3','schematic'],notes='Ownunlitpackagecolor/sizeestimate, schematicRed0603emission separate; no inventedemissivestate/interactiveLED.');components.append(n)
 n='source-visible-stm32-body';a.add(n,box(6.2,4.1,1.1,x=-14.3,y=-4.5,z=1.2,r=.1),'source-visible-component','#1a261e',['photo-1','schematic'],notes='OwnsourcevisibleMCUenvelope, no nativepackage/hiddenroute.');components.append(n)
 for side,y in enumerate([-7.15,-1.85]):
  for i in range(10):
   n='source-mcu-visible-pad-'+str(side)+'-'+str(i);a.add(n,box(.4,1.0,.2,x=-14.3+(i-4.5)*.65,y=y,z=2.0,r=.03),'source-visible-contact','#a9b3a4',['photo-1','schematic'],notes='Ownsourcephoto clearlytwo10padrows, not anothercontroller4x8footprint. Nominal.65pitch/photoestimate only, hiddenbends/routes unverified.');components.append(n)
 # Onebuiltin500mAh pack exterior only. Ownfoil/tape/wirepixels not a syntheticbatterylabel.
 a.add('builtin-battery-white-foil-envelope',box(23,33,4.2,x=1.4,y=.9,z=-1.9,r=1.2),'included-functional-resource','#bdc5bc',['photo-1','official-docs'],notes='Own500mAhbuiltincell exteriorphotoestimate23x33whitefoil/4.2depth±1mm; internalchemistry/protection/layers unknown, no dischargebehavior.');battery.append('builtin-battery-white-foil-envelope')
 tex=a.crop('builtin-battery-own-white-face',1,[278,247,494,553],size=[22.4,31.7],radiusMm=.8);face=polybox(-11.2,-15.85,11.2,15.85).buffer(-1.4).buffer(1.4,resolution=24);ring,holes=contour(face);battery.append(a.photo_surface('builtin-battery-own-white-face',tex,ring,[1.4,.9,-1.91],[-1/22.4,0,.5,0,-1/31.7,.5],['photo-1','official-docs'],rotation=[math.pi,0,0],notes='Ownbatterywhitefoilprintedface only, exactpixelcrop kept; approximateextrinsicpose, no createdcapacity/serialtext.'))
 a.add('builtin-battery-yellow-tape-envelope',box(23,8.2,4.2,x=1.4,y=-19.7,z=-1.9,r=.65),'included-functional-resource','#c9b029',['photo-1'],notes='Ownvisibleyellowwrap exterioronly, foldededges/hiddenbatteryPCB unknown.');battery.append('builtin-battery-yellow-tape-envelope');tex=a.crop('builtin-battery-own-tape-face',1,[278,555,494,625],size=[22.4,7.4],radiusMm=.4);face=polybox(-11.2,-3.7,11.2,3.7).buffer(-.8).buffer(.8,resolution=24);ring,holes=contour(face);battery.append(a.photo_surface('builtin-battery-own-tape-face',tex,ring,[1.4,-19.7,-1.91],[-1/22.4,0,.5,0,-1/7.4,.5],['photo-1'],rotation=[math.pi,0,0],notes='Ownvisibleyellowtape/underwrapsourcepixels only, no hiddenPCBclaim.'))
 paths=[[(-7.2,-23,-1.6),(-10,-23.8,-1.7),(-13.4,-22.5,-1.6),(-16.2,-19.8,-1.2),(-15.4,-16.3,-.5)],[(-6.5,-23.6,-1.5),(-9.8,-24.5,-1.6),(-13.9,-23.1,-1.5),(-17,-20,-1.0),(-16.2,-16.3,-.5)]]
 for j,path in enumerate(paths):
  n='builtin-battery-source-visible-wire-'+str(j);a.add(n,wire(path,.28),'included-functional-resource','#b32224'if j==0 else'#172019',['photo-1'],notes='Onlyownvisible red/blackwiresections, estimated3Dpath±1mm, hiddenconductor/polarity/localpin1/actualrouting not accepted.');battery.append(n)
 a.add('source-battery-inserted-2p-white-envelope',box(4.3,4.0,2.7,x=-15.6,y=-15.8,z=-.4,r=.15),'connector','#e3e5d6',['photo-1'],notes='Ownalreadyinsertedwhite2Passembly visibleenvelopeonly. No openfakeport/madeupcontactroute or localpin1; sourcewiresmove forinspectiononly.')
 frameIds.append(a.paper('side-hmi-own-name',5,[296,437,645,495],[28.2,4.7],[27.015,0,-.3],rotation=[math.pi/2,math.pi/2,0],radiusMm=0,notes='OwnHMIMODULEnamepaper only; independentofshellmaterial.'))
 # Twoactualdirectcaseinkglyphs underLEDslots, not generatedfont/text.
 for name,y,crop in[('a',-1,[389,469,425,509]),('b',-11,[510,467,554,512])]:
  im=Image.open(a.source_photo(3)).convert('RGBA').crop(crop);pixels=np.array(im);luma=pixels[:,:,:3].astype(float).mean(axis=2);pixels[:,:,3]=np.round(np.clip((70-luma)/25,0,1)*255).astype('uint8');filename='case-own-'+name+'-ink.webp';Image.fromarray(pixels).save(a.out/filename,lossless=True,exact=True);assert np.array_equal(np.array(Image.open(a.out/filename).convert('RGBA')),pixels),'SourceinkRGB/alpha changed';a.textures.append(dict(file=filename,sourceId='photo-3',cropXYXY=crop,physicalSizeMm=[2.8,3.0],alpha='Sourceinkonly:alpha=clip((70-meanRGB)/25,0,1), sourceRGBunchanged; no newfont/glyph.',method='Deterministicexactowncaseinkcrop/backgroundalpha extraction, no generatedprinting.'));inkid='case-own-'+name+'-ink';a.derived.append(dict(id=inkid,kind='label',texture=filename,geometry=dict(sizeMm=[2.8,3.0],centerMm=[-27.015,y,-1.5],rotation=[math.pi/2,-math.pi/2,0]),basis='image-measurement',sourceIds=['photo-3','dimensions'],notes='OwnactualA/Bdirectcaseink sourcepixels only. ExistinglabelshaderalphaTest.5 honorsbackgroundcutout; no generatedfont/paperobject/coreedit. Nominalpose±.8mm.'));frameIds.append(inkid)
 # SideC/Bpaperpositions derive ownfrontsidephoto, no physicalpin1 fromtext.
 frameIds.append(a.paper('port-c-own-paper',2,[139,441,230,500],[7.4,4.9],[18.0,27.015,-.1],rotation=[-math.pi/2,0,math.pi],radiusMm=0,notes='OwnPORT.C/R/T/V/Gsourcepaper only, not localpin1/endview or portI2C/Qwiic approval.'))
 frameIds.append(a.paper('port-b-own-paper',2,[556,442,647,501],[7.4,4.9],[-17.5,27.015,-.1],rotation=[-math.pi/2,0,math.pi],radiusMm=0,notes='OwnPORT.B/I/O/V/Gpaper only, hostGPIOprofiles not universalpinmap.'))
 a.anchors +=[dict(id=n,type=t,centerMm=c,rotation=r,allowConnections=False,pinOrderStatus='Ownlogicalinterfaceonly; docs/schematicnumberingconflict, localpin1/endview/route/physicalfit unknown',sourceIds=s)for n,t,c,r,s in[('mbus-front','M5BUS-30P-male',[19.5,0,9.8],[0,0,0],['photo-0','dimensions']),('mbus-back','M5BUS-30P-female',[19.5,0,-2.2],[math.pi,0,0],['photo-1','dimensions'])]]
 report=a.finish([group('frame-inspection',frameIds,[-35,0,-16],refs,'Ownframe/hardware/papermoverigid, inspectiononly no actualdisassembly.'),group('builtin-battery-inspection',battery,[0,-38,-22],['photo-1','official-docs'],'Onebuiltinpack exterior/wires move toexposeUNKNOWN, no realdisassembly/protectionroute proof.')]);p=pathlib.Path(output)/'model.json';m=json.loads(p.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Ownvisibleexterior/PCBface/components, hiddenlayers/contacts/cellinternals unknown',includedFunctionalResources=[dict(item='M129mainmodule',packageQuantity=1,modeledQuantity=1),dict(item='builtin500mAhbatteryexterior',packageQuantity=1,modeledQuantity=1)],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='ports',label='B/C 口 · 禁连',partId='port-c')];m['provenance'].update(cadStatus='No exactM129nativeCAD accepted; ownsourcephoto/dimension estimates only. Current54x55.8x13.0 vsown54case/13.1whole retained, actualmodelbboxreportedindependently.',sourceLicense='Generatedgeometry projectcode; manufacturerphotos/drawings retainpublisher rights, not MIT relicensing.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py'),ownHelperFile='tools/module_source_bound_20261130.py',ownHelperSha256=sha(R/'tools/module_source_bound_20261130.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN actualoutline/layers/routes; ownfinitefrontcarrier/visiblecomponents only',guestExecution=False,physicalMating=False);write(p,m);report.update(modelSha256=sha(p),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Use emptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
