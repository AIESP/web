#!/usr/bin/env python3
"""M133 ownsource exterior, five mates and twelve jumpers; no electricalfit."""
import argparse,json,math,pathlib,cadquery as cq
from shapely.geometry import Point,box as polygon_box
from accessory_expansion_asset import box,cyl,circle,group,write,sha
from module_source_bound_20261130 import SourceBoundAsset,contour
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-ain4-20ma-m133'
def tubeX(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def tubeY(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=SourceBoundAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];frame=box(54,54,13.2,z=-6.6,r=5).cut(box(50.4,50.4,13.4,z=-6.7,r=3.2))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.union(cyl(3.8,13.2,x,y,-6.6))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.union(cyl(2.6,13.2,x,y,-6.6))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.cut(cyl(1.5,14,x,y,-6.7))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.cut(cyl(.8,14,x,y,-6.7))
 frame=frame.cut(box(4,35.1,9.3,x=-26,y=0,z=-2.6,r=.15)).cut(box(9,4,9.3,x=7.1,y=-26,z=-2.6,r=.3))
 for y in[-27,27]:frame=frame.cut(box(3,1.1,1.0,y=y,z=5.8,r=.1))
 a.add('case-frame',frame,'shell','#333a35',refs,notes='Own54x54x13.2 openframe/dimension structure, cornerboss andwall estimates±.8mm; not nativehousingCAD.');frameIds=['case-frame'];components=[]
 board=polygon_box(-25.7,-25.7,25.7,25.7).buffer(-3.7).buffer(3.7,resolution=24)
 for x in[-22,22]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(1.65,resolution=32))
 for x in[-18,18]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(.9,resolution=24))
 ring,holes=contour(board);a.pcb([51.4,51.4,1],[0,0,6.1],outline=ring,holes=holes,labelSide='back',labelSize=[7,2.2],labelOffset=[10.5,13.5],color='#1c2921',notes='Estimatedownviewingcarrier, not exactnativePCBoutline/layers. Ownfrontprintedface retained; hiddenlayers/route UNKNOWN under sourcepowerbrick, never relatedUnitU162layout.')
 known=board.difference(polygon_box(16.1,-19,23,19))
 for x in[-18,18]:
  for y in[-22,22]:known=known.difference(Point(x,y).buffer(1.95,resolution=32))
 known=known.buffer(-.035,join_style=2)
 for i,region in enumerate([known]if known.geom_type=='Polygon'else list(known.geoms)):
  ring,holes=contour(region);a.photo_surface('pcb-own-front-visible-'+str(i),a.source_photo(0).name,ring,[0,0,6.61],[9.78/800,0,.5,0,9.78/800,1-404/800],['photo-0','dimensions'],holes=holes,notes='Only ownvisiblebarefrontPCB/silkscreen, finitecarrier andexcludedMBUS/hardware. Origin400/404px,9.78px/mm estimate±.8mm, not wholeproductphoto stretch or hiddenPCB reconstruction.')
 for i,(x,y,px,py)in enumerate([(-18,22,223,190),(18,22,576,190),(-18,-22,224,620),(18,-22,577,620)]):
  n='source-visible-head-'+str(i);a.add(n,cyl(1.75,.6,x,y,6.6),'fastener','#b3bcb5',['photo-0','dimensions'],notes='Ownvisiblehead only, no inventedstandardthread/shank.');frameIds.append(n);n2=a.photo_surface(n+'-own-face',a.source_photo(0).name,circle(0,0,1.5),[x,y,7.21],[9.78/800,0,px/800,0,9.78/800,1-py/800],['photo-0','dimensions']);frameIds.append(n2)
 # Own double-ended30pinMBUS. Logicalnumbering is not a localpin1 approval.
 a.add('mbus-front-insulator',box(6.1,38.3,1.5,x=19.5,z=6.6,r=.15),'connector','#18211b',['photo-0','photo-2','dimensions'])
 female=box(6.1,38.3,5.1,x=19.5,z=.5,r=.15)
 for col,x in enumerate([18.23,20.77]):
  for i in range(15):
   y=17.78-i*2.54;female=female.cut(box(1.1,1.1,3.7,x=x,y=y,z=.4,r=.08));a.add('mbus-front-male-'+str(col)+'-'+str(i),box(.5,.5,5,x=x,y=y,z=8.1),'contact','#c0c8bf',['photo-0','photo-2','photo-4','dimensions'],notes='Own2x15frontmale, nominal2.54pitch/photo/drawingheight; no verifiedlocalpin1/hostfit.');a.add('mbus-back-visible-contact-'+str(col)+'-'+str(i),box(.42,.42,.35,x=x,y=y,z=2.6),'contact','#aab4aa',['photo-1'],notes='Ownfemaleopeningvisiblecontact estimate; trueviewingrecess not a manufacturedcontactdepth or passthroughwire approval.')
 a.add('mbus-back-female-housing',female,'connector','#172019',['photo-1','dimensions'],notes='Own2x15backfemale, thirtyrealindividualcavities.5.1mmhousing/3.6mmdepth estimates±1mm; localpin1/fit/route unknown.')
 # Fiveownfixed2Pgreenreceptacles: oneDCinput, fourcurrentinputs.
 for j,y in enumerate([14,7,0,-7,-14]):
  body=box(8,6.8,8,x=-23,y=y,z=-2.5,r=.15).cut(box(6.1,5.1,5.8,x=-24.05,y=y,z=-1.4,r=.15)).cut(box(2.2,1.6,1.3,x=-26.05,y=y,z=-2.6,r=.1));a.add('fixed-2p-receptacle-'+str(j),body,'connector','#32985b',['photo-0','photo-1','photo-2','dimensions'],notes='Ownbank8mmdepth/34.9mmband. Openmouth/keynotch viewingestimate, not exactKFkeying/fit. Source0DCpower and1..4currentchannels remain separate.')
  for i in range(2):a.add('fixed-2p-visible-contact-'+str(j)+'-'+str(i),tubeX(.35,2.7,-25.4,y+(i-.5)*2.54,1.4),'contact','#b7c1a6',['photo-2','official-docs'],notes='Ownvisible2contacts,2.54mmpitch; localpin1/physicalpolarity/depth unverified.')
 # Four own2x3jumperbanks (three2pinselections perchannel) remain onPCB;
 # thetwelveincludedcaps are separateunpluggedinventory, not duplicatedstates.
 for channel,yc in enumerate([15.2,5.5,-4.2,-13.9]):
  a.add('fixed-jumper-bank-'+str(channel),box(5.5,7.6,1.5,x=-14.8,y=yc,z=4.1,r=.1),'connector','#17221b',['photo-1','photo-5','official-docs'],notes='Ownsourcevisible2x3bank perchannel, layoutapprox±2mm fromobliquesource; hiddenroute/selectionmap not inferred.')
  for slot in range(3):
   for col,x in enumerate([-16.07,-13.53]):a.add('fixed-jumper-male-'+str(channel)+'-'+str(slot)+'-'+str(col),box(.5,.5,3,x=x,y=yc+(slot-1)*2.54,z=1.1),'contact','#abb5aa',['photo-1','photo-5'],notes='Ownvisiblejumperposts,2.54pitchnominal, localpin1/headerroute/mating unverified.')
 # SourcefrontDC5521opening. The estimateddeepwell is geometric, not a fit.
 jack=box(8.6,11,8.1,x=7.1,y=-21.5,z=-2.5,r=.25).cut(tubeY(2.75,6.5,7.1,-27.1,2.8));a.add('dc5521-source-jack-body',jack,'connector','#131d16',['photo-3','photo-5','dimensions','official-docs'],notes='OwnDC5521mouth; centerpositive is stated inarticle, but physicalwiremap/mating not accepted. Hiddenviewingdepth6.4mm estimate±1.5.')
 a.add('dc5521-source-rim',tubeY(3.5,.3,7.1,-27,2.8).cut(tubeY(2.75,.4,7.1,-27.05,2.8)),'connector','#1f2821',['photo-3','dimensions']);a.add('dc5521-source-center-pin',tubeY(1.0,2.0,7.1,-26.0,2.8),'contact','#b5beb4',['official-docs','photo-3'],notes='OwnstatedcenterpositiveDC5521standardtype, modelpole nominalestimate only; no electricalroute or adapterapproval.')
 # Source-visiblebackcomponents only. Exacthiddenboard/package identity/route
 # is not inferred from their drawnshapes; all visiblefaces use ownpixels.
 quads=[[[302,267],[362,238],[402,295],[341,328]],[[350,339],[413,307],[452,365],[388,399]],[[398,412],[461,380],[503,440],[438,475]],[[447,485],[510,452],[551,514],[487,548]]]
 for i,y in enumerate([17,6.6,-3.8,-14.2]):
  n='source-visible-isolator-body-'+str(i);a.add(n,box(9,7.8,3.45,x=-4.6,y=y,z=2.15,r=.15),'source-visible-component','#202a22',['photo-1','dimensions'],notes='Ownvisible8pinisolatorbody footprint/height estimate±1mm, obliquephotopose±2mm; not manufacturerpackageCAD or guessedhiddenlayout.');components.append(n)
  tex=a.quad_texture(n+'-own-face',1,quads[i],[8.7,7.5],(360,300));n2=a.photo_surface(n+'-own-face',tex,[[-4.35,-3.75],[4.35,-3.75],[4.35,3.75],[-4.35,3.75]],[-4.6,y,2.14],[-1/8.7,0,.5,0,-1/7.5,.5],['photo-1','dimensions'],rotation=[math.pi,0,0],notes='Only exactownsourcebodytopquad, projectivelyrectified/resampled, not generatedchipprinting or independentlycalibrated1:1 fit.');components.append(n2)
  for side,x in enumerate([-10.0,.8]):
   for k in range(4):
    n3='isolator-visible-pad-'+str(i)+'-'+str(side)+'-'+str(k);a.add(n3,box(1.1,.65,.3,x=x,y=y+(k-1.5)*1.8,z=5.25,r=.08),'source-visible-contact','#aab5a7',['photo-1'],notes='Ownvisiblepadapproximation only; hiddenlegbends/routes unknown.');components.append(n3)
 n='source-visible-power-brick';a.add(n,box(9.6,18,10,x=10.5,y=13.5,z=-4.4,r=.15),'source-visible-component','#202820',['photo-1','dimensions'],notes='OwnsourcevisibleMORNSUNbrick envelope9.6x18x10mm estimate±1.2; datasheetF2424Srole not a nativegeometry or allprintedrevision reconciliation.');components.append(n)
 tex=a.quad_texture(n+'-own-face',1,[[197,305],[256,269],[342,396],[281,432]],[9.3,17.7],(260,460));components.append(a.photo_surface(n+'-own-face',tex,[[-4.65,-8.85],[4.65,-8.85],[4.65,8.85],[-4.65,8.85]],[10.5,13.5,-4.41],[-1/9.3,0,.5,0,-1/17.7,.5],['photo-1','dimensions'],rotation=[math.pi,0,0],notes='Ownbrickprintedface only, manuallyboundedquad projectiverectification; no generatedvendorlabel or exactpackageclaim.'))
 a.add('source-visible-small-ic',box(4.5,5.8,1.3,x=10.5,y=-10,z=4.3,r=.1),'source-visible-component','#1b261f',['photo-1'],notes='OwnvisibleICenvelope estimate, exactphysicalchipidentity/layout not assigned.');components.append('source-visible-small-ic')
 # Owncasepaper remains independent of shellcolour/material changes.
 frameIds.append(a.paper('side-ain-own-name',4,[296,390,627,507],[30.6,10.6],[27.015,5.4,-.45],rotation=[math.pi/2,math.pi/2,0],radiusMm=0,notes='Ownsidepaperonly; pose/sizeestimate±1.2mm, no wholeproductphoto stretch.'))
 frameIds.append(a.paper('bank-own-logical-paper',2,[177,500,619,535],[36.7,2.9],[-27.015,0,-4.45],rotation=[math.pi/2,-math.pi/2,0],radiusMm=0,notes='OwnDC/analogchannelpaper, exactpixelprinting retained; physicalpin1/endview not inferred.'))
 tex=a.quad_texture('front-dc-own-paper',3,[[460,545],[523,512],[522,536],[460,568]],[10,5.3],(400,220));frameIds.append(a.photo_surface('front-dc-own-paper',tex,[[-5,-2.65],[5,-2.65],[5,2.65],[-5,2.65]],[-2.5,-27.015,-.7],[.1,0,.5,0,1/5.3,.5],['photo-3','dimensions'],rotation=[math.pi/2,0,0],notes='OwnactualDCINPUT9–24Vpaper quad only, projectivelyrectified/resampled. Pose/size±1.5mm, no inventedtext or hiddenpowerscheme.'))
 # Oneincludedset only. Mates/caps are looseinspectionposes, not insertedduplicates.
 mateIds=[]
 for j in range(5):
  x=(j-2)*8;y=-44;z=-5.6;body=box(5.8,7.6,5.8,x=x,y=y,z=z,r=.2)
  for i in range(2):
   body=body.cut(cyl(.75,3.1,x+(i-.5)*2.54,y-.4,z+2.8)).cut(tubeY(.8,3.1,x+(i-.5)*2.54,y-3.9,z+1.45))
  n='included-2p-mate-'+str(j);a.add(n,body,'included-functional-resource','#439c60',['official-docs','photo-5'],notes='Oneof5includedKF2EDGK2.54-2Pmates: ownposterexternalsilhouette/2screwwells/2wireholes, estimated5.8x7.6x5.8mm±1; hiddenclamp/contactroute/realfit unknown.');mateIds.append(n)
  for i in range(2):
   n2='included-mate-visible-nose-'+str(j)+'-'+str(i);a.add(n2,box(1.7,2.2,2.5,x=x+(i-.5)*2.54,y=y+4.7,z=z+1.1,r=.12),'included-functional-resource','#439c60',['photo-5'],notes='Ownpostersourcevisiblematefrontweb only, not hiddenpin/physicalfit proof.');mateIds.append(n2)
 capIds=[]
 for j in range(12):
  x=35+(j%3)*7;y=(j//3-1.5)*9;z=-5.6;body=box(5.2,2.4,4.8,x=x,y=y,z=z,r=.12)
  for i in range(2):body=body.cut(box(1.0,1.0,2.8,x=x+(i-.5)*2.54,y=y,z=z-.01,r=.08))
  n='included-jumper-cap-'+str(j);a.add(n,body,'included-functional-resource','#1a231c',['official-docs','photo-5'],notes='Oneof12included2pinjumpers, ownpostersilhouette/count plus nominal2.54pitch estimatedcavities. Hiddenconductivebridge/material/mating not established; not an electricalshort in simulator.');capIds.append(n)
 a.anchors=[dict(id='mbus-front',type='M5BUS-30P-male',centerMm=[19.5,0,13.1],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Logical30table only; localpin1/endview/hoststackfit unverified',sourceIds=['official-docs','photo-0','dimensions']),dict(id='mbus-back',type='M5BUS-30P-female',centerMm=[19.5,0,.5],rotation=[math.pi,0,0],allowConnections=False,pinOrderStatus='Own30female, localpin1/passthroughroute/fit unverified',sourceIds=['photo-1','dimensions']),dict(id='dc5521',type='DC5521',centerMm=[7.1,-27,2.8],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='Sourcecenterpositive9–24V; localmating/route/powerbudget unverified',sourceIds=['official-docs','photo-3','dimensions'])]+[dict(id='fixed-2p-'+str(j),type='KF2EDGR-2.54-2P',centerMm=[-27,y,1.4],rotation=[math.pi/2,-math.pi/2,0],allowConnections=False,pinOrderStatus='Source0DC/1..4currentinput, not verifiedlocalpin1/endview/fit',sourceIds=['official-docs','photo-2'])for j,y in enumerate([14,7,0,-7,-14])]
 a.anchors += [dict(id='jumper-'+str(ch)+'-'+str(slot),type='2.54mm-2P-jumper',centerMm=[-14.8,y+(slot-1)*2.54,1.1],rotation=[math.pi,0,0],allowConnections=False,pinOrderStatus='Ownsourceheader only; no actualactive/passiveconnection route, pin1 or matingapproval',sourceIds=['photo-1','photo-5','official-docs'])for ch,y in enumerate([15.2,5.5,-4.2,-13.9])for slot in range(3)]
 groups=[group('frame-inspection',frameIds,[-36,0,-18],refs,'Ownframe/hardware/papermoverigid, inspectionlayout only, no actualdisassembly claim.'),group('source-components-inspection',components,[0,28,-24],['photo-1','dimensions'],'Onlysourcevisiblecomponentenvelopes move toexposeUNKNOWN; no hiddenPCB/assemblysequence or realboardlayout claim.'),group('included-mates-inspection',mateIds,[0,-12,-10],['official-docs','photo-5'],'Oneincludedset retained, inspectionposes not realpack/mating.'),group('included-caps-inspection',capIds,[15,0,-10],['official-docs','photo-5'],'Twelveownincludedcaps remainindividual, no duplicatedinstalledstate or electricalshort.')]
 report=a.finish(groups);p=pathlib.Path(output)/'model.json';m=json.loads(p.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Ownvisibleexterior/boardfaces/sourcevisiblecomponentenvelopes, hiddenlayers/routes/clamps unknown',includedFunctionalResources=[dict(item='M133mainmodule',packageQuantity=1,modeledQuantity=1),dict(item='KF2EDGK2.54-2Pmate',packageQuantity=5,modeledQuantity=5),dict(item='2pinjumpercap',packageQuantity=12,modeledQuantity=12)],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='bank',label='DC/4–20mA · 禁连',partId='fixed-2p-receptacle-2')];m['provenance'].update(cadStatus='No exactM133nativeCAD accepted; ownphoto/dimension bounded. RelatedUnitU162CAD not used. Includedmates/caps sourceposter-only geometryestimates.',sourceLicense='Generatedgeometry projectcode; manufacturerphotos/drawings retainpublisher rights, not MIT relicensing.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py'),ownHelperFile='tools/module_source_bound_20261130.py',ownHelperSha256=sha(R/'tools/module_source_bound_20261130.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN actualoutline/layers/routes; ownvisiblefrontface andboundedcomponentfacepixels only',guestExecution=False,physicalMating=False);write(p,m);report.update(modelSha256=sha(p),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Use emptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
