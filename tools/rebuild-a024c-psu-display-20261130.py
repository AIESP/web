#!/usr/bin/env python3
"""A024-C historicalownEUgallery appearance; uncalibrated normalized coordinates."""
import argparse,pathlib,json,math,cadquery as cq
from accessory_expansion_asset import box,cyl,group,write,sha
from psu_display_asset_20261130 import DisplayAsset,wire
ID='m5stack-psu-eu-a024-c'
def tubeY(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=DisplayAsset(ID,output);src=['photo-0'];outer=box(62,100,36,z=-18,r=10);inner=box(58,96,32,z=-16,r=8);case=outer.cut(inner);lower=case.intersect(box(80,120,30,z=-18));upper=case.intersect(box(80,120,6,z=12))
 # Onlysourcevisibletop/+Xgripgrooves, shallow mouldedrecesses NOTventilationholes.
 for i in range(10):
  y=-36+i*8;upper=upper.cut(box(54,.65,1.0,y=y,z=17.5,r=.2))
  if y>-5:lower=lower.cut(box(1.0,.65,8,x=30.7,y=y,z=3,r=.2))
 lower=lower.cut(box(44,12,18,y=48,z=-9,r=1.2)).cut(tubeY(3.1,5,0,-53,-5));a.add('case-lower-visible-envelope',lower,'shell','#26312a',src,notes='Ownsingle3quarter sourceexterior. Bodylongestnormalizedto100displayunits,62width/36depth/rounding/lid12seam are provisional shape ratios, NOTmillimetres or calibratedphotogrammetry. No inventedunseenbackgrips/screws/PCB.');a.add('case-top-visible-envelope',upper,'shell','#26312a',src,notes='Ownvisibleplan-roundedtop andapproximate10shallowgripgrooves; top-edgefilletcrosssectionnotreconstructed; exactdepth/count/partinggeometry unknown, no vent/electricalroute claim.');a.unknown_board([50,80,1],[0,0,0],[20,5])
 a.add('own-docking-pocket-rear',box(44,2,18,y=39,z=-9,r=.6),'connector-interior','#101d16',src,notes='Ownvisibleopeninputcaprecess, estimateddisplayviewingdepth only. Backingnot electronicsorhiddenlatch reconstruction.');a.add('own-docking-pocket-floor',box(44,10,1.5,y=44,z=-10.5,r=.3),'connector','#17241c',src)
 for j,x in enumerate([-12,12]):
  lip=tubeY(3,.65,x,45.0,0).cut(tubeY(2.1,.9,x,44.9,0)).intersect(box(7,2,3.2,x=x,y=45.2,z=-3.2));a.add('own-visible-dock-metal-lip-'+str(j),lip,'source-visible-contact','#b3bfb8',src,material=dict(metalness=.8,roughness=.35),notes='Onlyowntwo sourcevisiblesilverUglintenvelopes. Unknownspring/contactroute/ACrole/standard/matingdepth; no pinpolarity/approvedlivecontact inference.')
 # Ownmouldedsidekeyhole-likeoutline, noninteractive; no buttonfunctionassumed.
 shape=cq.Workplane('YZ').moveTo(13,-3).lineTo(24,-3).threePointArc((28,0),(24,3)).lineTo(13,3).threePointArc((9,0),(13,-3)).close().extrude(.5).translate((30.7,0,0));a.add('own-visible-side-moulding-outline',shape,'source-visible-component','#18251d',src,notes='Ownvisiblecase-moulding/latchoutline approximation only, hiddenaction unknown, not a guestbutton.')
 a.paper_quad('own-visible-rating-paper',0,[[167,336],[220,300],[225,341],[176,387]],[25,20],[31.015,-21,0],rotation=[math.pi/2,math.pi/2,0],paper_mask=dict(roi=[150,285,245,390],threshold=160))
 # Integralmanufacturerlead, not an externalconnectedcable. Exactlength/conductors/hiddenrouteunknown.
 a.add('own-output-strain-core',tubeY(3.2,14,0,-64,-5),'included-functional-resource','#15221a',src)
 for i in range(6):a.add('own-output-strain-ring-'+str(i),tubeY(5-i*.2,1.1,0,-52.4-2*i,-5),'included-functional-resource','#15221a',src)
 coilStart=(-8+35*math.cos(2*math.pi*.58),-107+22*math.sin(2*math.pi*.58),-9)
 coilEnd=(-8+35*math.cos(2*math.pi*2.68),-107+22*math.sin(2*math.pi*2.68),-1.5)
 a.add('own-attached-output-cord',wire([(0,-64,-5),(-14,-77,-7),(-39,-89,-9),(-43,-105,-10),coilStart],1.4),'included-functional-resource','#121e17',src,notes='Onlyownvisibleblackcord exterior, spline/diameter uncalibrateddisplaypose, no realleadlength/shield/conductorcount or powerconnection proof.')
 coil=[]
 for i in range(121):
  t=2*math.pi*(i/120*2.1+.58);coil.append((-8+35*math.cos(t),-107+22*math.sin(t),-9+7.5*i/120))
 a.add('own-output-cord-coil',wire(coil,1.4),'included-functional-resource','#121e17',src,notes='Ownbundledblackcord visualcoil, loopcount/radii/path onlyinspectionconvention, no actualprovidedlength or physicalcoilfit.')
 a.add('own-source-visible-red-tail',wire([(coilEnd[0]+.8,coilEnd[1],coilEnd[2]),(-8,-143,-8),(22,-130,-7),(41,-111,-6),(42,-94,-6)],.75),'included-functional-resource','#b32023',src,notes='Onlyownvisible redinsulationsectioninold1Agallery, no polarity/hiddenroute orinheritance tonewDblacktail.')
 a.add('own-source-visible-black-tail',wire([coilEnd,(-5,-137,-3),(22,-119,-5),(36,-101,-6),(38,-94,-6)],.9),'included-functional-resource','#121e17',src)
 a.add('own-xt30-visible-rear-envelope',box(11,12,6,x=40,y=-86,z=-9,r=1.2),'connector','#d9aa29',src,notes='OwnyellowXT30familyend visibleouterrear envelope only; sourcefront/F-M variant/key/contactdepth unknown, not inheritedXT30U-FfromD orgenericstandarddimensions.');a.add('own-xt30-source-wire-boot',box(9,4,5.6,x=40,y=-94,z=-8.8,r=.5),'included-functional-resource','#15221a',src)
 a.derived.append(dict(id='xt30-unseen-front-unknown',kind='printed-marking',lines=['UNKNOWN'],color='#f2f2e9',geometry=dict(sizeMm=[8,2],centerMm=[40,-79.985,-6],rotation=[-math.pi/2,0,0]),basis='unknown',sourceIds=src,notes='PlatformUNKNOWN onsource-unseenconnectorfront; no claimofrealprintedproductmarking/sockettype/mouth/pinorder.'))
 # OwnEUcap shown detached, independentlynormalized; no standardmetric/fit inference.
 a.add('own-loose-eu-cap-platform',box(45,36,4,x=105,y=15,z=-13,r=3.0),'connector','#1c2921',src,notes='OwnEUloosecapvisibleflange, independentlynormalizeddisplayresource; notcommonphysicalscalewithbody, no Europlugstandard or mechanicalfitapproval.')
 a.add('own-loose-eu-cap-raised-body',box(38,26,17,x=105,y=15,z=-9,r=3.0),'connector','#1c2921',src,notes='Ownsourcevisibleraisedbodybehindtworoundposts, approximateprofiles only; hiddenlatch/base/insulationstructureunknown.')
 for j,x in enumerate([94,116]):
  a.add('own-eu-pin-insulation-envelope-'+str(j),cyl(3.5,9,x=x,y=15,z=8),'connector','#17241b',src,notes='Ownsourcevisibleblackpinsleeveappearance; estimateddisplaygeometry, notverifiedinsulationlength/material/safetycertification.')
  metal=cyl(2.8,21,x=x,y=15,z=17).edges('>Z').fillet(.8)
  a.add('own-eu-visible-round-pin-'+str(j),metal,'source-visible-contact','#b8c3b9',src,material=dict(metalness=.85,roughness=.35),notes='OwnEUtworoundmetalposts, topglintshapeapproximatedwithoutinventedhole; no source-backedphysicaldiameter/spacing/standard/pinrole or insertedstate.')
 a.anchors+=[dict(id=n,type=t,centerMm=c,allowConnections=False,pinOrderStatus='Uncalibrateddisplayonly; pin1/polarity/contactfit/physicalscale unknown',sourceIds=src)for n,t,c in[('regional-ac','EU-round-shape-only',[105,15,38]),('dc-end','XT30-family-front-unknown',[40,-80,-6])]]
 return a.finish_display([group('top-cover-inspection',['case-top-visible-envelope'],[-75,0,55],src,'Estimatedviewingseparation only, no actualdisassembly/manufacturingtolerance.'),group('loose-cap-inspection',['own-loose-eu-cap-platform','own-loose-eu-cap-raised-body']+['own-eu-pin-insulation-envelope-'+str(i)for i in range(2)]+['own-eu-visible-round-pin-'+str(i)for i in range(2)],[0,45,0],src,'OwnEUcap remainsdetached; inspectionmovement not a matingtest.')],dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='A024-CsourcevisiblePSUbody',packageQuantity=1,modeledQuantity=1),dict(item='ownEUregionalcapvisibleexterior',packageQuantity=1,modeledQuantity=1),dict(item='integraloutputcordandXT30familyendexterior',packageQuantity=1,modeledQuantity=1)],unmodeled=['Unverifiedtop-edgebevelcrosssection/wall/latchdetails','Unseencasefaces/layers/internalboard/componentlayout/contactmating','XT30frontvariant/mouth/poles andactualleadlength/physicalscale'],guestBehavior=False),[dict(id='unknown',label='内部 UNKNOWN · 仅展示',partId='pcb-main-unknown-front'),dict(id='end-unknown',label='XT30 未知面 · 禁连',partId='xt30-unseen-front-unknown')])
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Useemptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
