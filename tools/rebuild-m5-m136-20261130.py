#!/usr/bin/env python3
"""M136 own-frame/ports/four-loosepieces; offline generated partial visual only."""
from pathlib import Path
import argparse,json,math
import cadquery as cq
import cv2,numpy as np
from PIL import Image,ImageDraw
from shapely.geometry import box as polygon_box,Point
from accessory_expansion_asset import ROOT,box,cyl,circle,group,write,sha
from generated_accessory_surfaces import GeneratedSurfaceAsset
ID='m5stack-lan-module132-m136';black='#161917';metal='#a5aaa5';gold='#b2a06c';orange='#d27b32'
def rect(x0,y0,x1,y1):return[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]
def poly(points,d,z=0):return cq.Workplane('XY').polyline(points).close().extrude(d).translate((0,0,z))
def axis_cyl(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def add(a,name,q,role,color,refs,notes,**extra):a.add(name,q,role,color,refs,notes=notes,**extra);return name
def surface(a,name,texture,outline,center,uv,refs,holes=None,side='front',rotation=(0,0,0)):
 a.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,rotation=rotation,notes='Finite own-source clipped carrier face; raisedbody/head/header excluded. Photo registration/height estimate, no PCB/CAD/hiddenlayout inference.');return name
def unknown_texture(path):
 glyph={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001']};im=Image.new('RGBA',(424,90),(0,0,0,0));d=ImageDraw.Draw(im)
 for n,ch in enumerate('UNKNOWN'):
  for y,row in enumerate(glyph[ch]):
   for x,v in enumerate(row):
    if v=='1':d.rectangle([4+n*60+x*10,10+y*10,13+n*60+x*10,19+y*10],fill='white')
 im.save(path)
def source_head(a,name,x,y,z,back=False):
 refs=['photo-8'if back else'photo-7'];r=1.65;depth=.7;center=.58;items=[]
 if back:
  body=cyl(r,depth,x=x,y=y,z=z-depth);face=z-depth-.006;crop=[224,185,251,212];photoId=8
  # Actual own rearphoto appears cross-like, but the tiny black cavity does not
  # establish a screw standard. Retain source face on a supported shallow cap.
  items.append(add(a,name+'-body',body,'fastener','#151a17',refs,'Own black rear visible head only; .7depth/3.3diameter estimated. Source drive impression retained in ownface, no guessed thread/shaft or standard.'))
  texture=a.crop(name+'-source',photoId,crop,size=[3.3,3.3]);items.append(surface(a,name+'-cap',texture,circle(0,0,r-.035),[x,y,face],[1/3.3,0,.5,0,1/3.3,.5],refs,side='back'))
 else:
  pocket=.27;hexagon=circle(0,0,center,6);body=cyl(r,depth,x=x,y=y,z=z).cut(poly(hexagon,pocket+.02,z+depth-pocket).translate((x,y,0)));face=z+depth+.006;floor=z+depth-pocket+.006;texture=a.crop(name+'-source',7,[210,177,244,211],size=[3.3,3.3]);items.append(add(a,name+'-body',body,'fastener',metal,refs,'Own gray shallow hex-like visible recess only, not a standarddrive claim;3.3diameter/.7depth/.27pocket estimated. Base supported at frontPCB; hiddenshaft/thread unknown.',material={'metalness':.55,'roughness':.48}));items.append(surface(a,name+'-cap',texture,circle(0,0,r-.035),[x,y,face],[1/3.3,0,.5,0,1/3.3,.5],refs,holes=[circle(0,0,center+.04,6)]));items.append(surface(a,name+'-floor',texture,circle(0,0,center-.035,6),[x,y,floor],[1/3.3,0,.5,0,1/3.3,.5],refs))
 return items
def photo_regions(a,texture,regions,center,uv,refs,prefix,side='front'):
 out=[]
 for i,region in enumerate(regions):
  for j,p in enumerate([region]if region.geom_type=='Polygon'else region.geoms):
   if p.area>.02:out.append(surface(a,f'{prefix}-{i}-{j}',texture,[list(x)for x in list(p.exterior.coords)[:-1]],center,uv,refs,holes=[[list(x)for x in list(r.coords)[:-1]]for r in p.interiors],side=side))
 return out
def build(output):
 a=GeneratedSurfaceAsset(ID,output);frame=[];board=[];rear=[];loose=[];refs=['dimensions','photo-1','photo-4','photo-5','photo-6'];holes=[(x,y)for x in[-22,22]for y in[-22,22]]
 # True open frame. No invented rear floor hiding the visible W5500 and ports.
 case=box(54,54,13.2,r=5).cut(box(51,51,14,z=-.4,r=3.5))
 for x,y in holes:case=case.union(cyl(3.2,13.2,x=x,y=y)).cut(cyl(1.5,14,x=x,y=y,z=-.4))
 # Own frontaperture, eight actual oppositeedge vents, and two side panels.
 case=case.cut(box(11.0,4,8.3,x=-11.5,y=-26.4,z=5.4)).cut(box(17.5,4,12.3,x=8.3,y=-26.4,z=1.1))
 for i in range(8):case=case.cut(box(2.0,4,9.4,x=-15.2+i*4.3,y=26.4,z=2.1))
 for y in[-10.0,10.0]:
  case=case.cut(box(4,16,9.2,x=-26.4,y=y,z=2.2));frame.append(add(a,'left-visible-panel-'+str(y),box(1.15,14.5,7.8,x=-26.3,y=y,z=3.5),'shell',black,['photo-6','dimensions'],'Own visible side panel surrounded by source-visible gaps; panel thickness/attachment estimated. No removablepanel mechanism or terminalinstallation claimed.'));frame.append(add(a,'left-panel-support-'+str(y),box(1.15,1.0,1.9,x=-26.3,y=y,z=11.3),'shell',black,['photo-6'],'Bounded visible upper connection of own sidepanel; thickness estimated, no hidden latch.'))
 frame.append(add(a,'m136-open-frame',case,'shell',black,refs,'Own54square/R5/13.2frame,44pitchPhi3bores. Openrear,8ownoppositeedgevents and sidepanel gaps;1.5wall/ventwidth/height/bossdiameter estimates. No generic13.2solidcube or hiddenfloor.'))
 # Main board carrier is estimated and finite; both own faces clipped separately.
 pcb=box(50.4,50.4,.8,z=13.2,r=2.7)
 for x,y in holes:pcb=pcb.cut(cyl(1.52,1.3,x=x,y=y,z=13.0))
 board.append(add(a,'m136-pcb-carrier',pcb,'pcb','#202723',['photo-7','photo-8','dimensions'],'Visible own board carrier only;50.4/.8/Z estimated. Realoutline/layers/hiddenrouting/packageheights unknown; originalschematic gives nets, not PCB CAD.'))
 front=a.crop('pcb-front-own',7,[166,166,638,638],size=[50.4,50.4]);uv=[1/50.4,0,.5,0,1/50.4,.5]
 # Main artwork finitepieces avoid raised rightbank, cornerheads and outerholes.
 regs=[polygon_box(-24.5,-18.5,-15.0,18.5),polygon_box(-14.6,-18.5,14.2,18.5),polygon_box(-14.7,18.5,12.0,24.1),polygon_box(-14.7,-24.1,12.0,-18.5)]
 board+=photo_regions(a,front,regs,[0,0,14.015],uv,['photo-7'],'pcb-front-own')
 # Physical30male tips with one own2x15bank. No localpin1 numbering inferred.
 board.append(add(a,'mbus-male-body',box(5.08,38.1,2.1,x=18.97,y=-.22,z=14),'component',black,['photo-3','photo-7','dimensions'],'Own30male bank,2.54pitch. BodyZ14..16.1/tip19.7 and XY from ownphoto/drawing; pitch nominal and localpin1/fit unverified.'))
 for col,x in enumerate([17.7,20.24]):
  for n in range(15):board.append(add(a,f'mbus-male-{col}-{n}',box(.6,.6,3.6,x=x,y=-18+n*2.54,z=16.1),'component',metal,['photo-3','photo-7','dimensions'],'Visible square male tip only; no actual signal number or enabledhostconnection.',material={'metalness':.7,'roughness':.35}))
 # One actualback female bank with30 separate open wells and recessedcontacts.
 socket=box(5.08,38.1,8.5,x=18.97,y=-.22,z=4.7)
 for col,x in enumerate([17.7,20.24]):
  for n in range(15):socket=socket.cut(box(1.15,1.15,7.3,x=x,y=-18+n*2.54,z=4.5))
 rear.append(add(a,'mbus-female-body',socket,'component',black,['photo-8','photo-1'],'Own opposite30female bank,30true openwells facing-Z. Body8.5/recess7.1 estimated, no hidden fullspring/plugdepth or pin1 certification.'))
 for col,x in enumerate([17.7,20.24]):
  for n in range(15):rear.append(add(a,f'mbus-female-{col}-{n}',box(.75,.75,.15,x=x,y=-18+n*2.54,z=11.65),'component',metal,['photo-8'],'One recessed ownwell contactface; fullspring/profile/throughrouting unmodeled.',material={'metalness':.65,'roughness':.4}))
 # Threeactual3position jumperbanks and observed2positioncaps. No live shortselection.
 for bank,cy in enumerate([12.5,0,-12.5]):
  rear.append(add(a,f'jumper-bank-{bank}',box(2.4,7.62,1.1,x=24.0,y=cy,z=12.1),'component',black,['photo-20','photo-8','pdf-0'],'Own3pin CS/RST/INT bank; nominal2.54pitch, position/heights estimated. Visualcap placement copied from ownsource doesnotconfigure runtime shorts.'))
  for n in range(3):rear.append(add(a,f'jumper-pin-{bank}-{n}',box(.5,.5,3.4,x=24.0,y=cy-2.54+n*2.54,z=8.7),'component',metal,['photo-20'],'Visiblejumper pin only; no derived3Dpin1 or hiddenrouting.',material={'metalness':.6,'roughness':.4}))
  cap=box(2.5,5.1,3.1,x=24.0,y=cy-1.27,z=8.6)
  for yy in[cy-2.54,cy]:cap=cap.cut(box(.85,.85,1.8,x=24.0,y=yy,z=8.4))
  rear.append(add(a,f'jumper-cap-{bank}',cap,'component',black,['photo-20','photo-8'],'Sourceobserved twoholecap as shallowopenprofile, separatefrom3pinbank. Exactinnercontact/spring/mechanicalfit unknown; no automatic short/hostIO assignment.'))
 # Rearphoto is flipped about localY so its physical +X becomes sourceleft.
 back=Image.open(a.source_photo(8)).convert('RGBA').crop((166,166,638,638)).transpose(Image.Transpose.FLIP_LEFT_RIGHT);back.save(a.out/'pcb-rear-own.webp',lossless=True);a.textures.append(dict(file='pcb-rear-own.webp',sourceId='photo-8',cropXYXY=[166,166,638,638],flip='horizontal',physicalSizeMm=[50.4,50.4],method='Own backside aligned to +Z world XY; onlyfinitepatches used.'))
 # Rear bareboard/artwork strips explicitly exclude raised MCU/transformer/inductor/jacks.
 backregs=[polygon_box(-24.1,-17.6,-14.3,17.2),polygon_box(-14.2,18.6,11.4,23.8),polygon_box(12.8,-6.0,15.0,18.3),polygon_box(-14.0,-3.8,-11.0,8.5),polygon_box(-1.5,-8.7,11.6,-5.6)]
 board+=photo_regions(a,'pcb-rear-own.webp',backregs,[0,0,13.185],uv,['photo-8'],'pcb-rear-own',side='back')
 # Only sourcevisible package envelopes at their ownpositions, source top on real supportedfaces.
 for name,x,y,w,h,d,crop in [('w5500',2.0,14.3,7.4,7.4,1.0,[355,235,419,300]),('transformer',3.0,-1.8,12.0,6.1,2.4,[314,392,424,451]),('inductor',-5.0,5.5,6.0,6.6,3.5,[419,316,482,385])]:
  rear.append(add(a,name+'-envelope',box(w,h,d,x=x,y=y,z=13.2-d,r=.2),'component','#343a33'if name!='inductor'else'#8c9088',['photo-8'],'Ownvisible package envelope from actualsource, width/height/depth/registration estimates. Undersidebody/pinprofile unknown; no inferredboardCAD.'));tex=a.crop(name+'-own-source',8,crop,size=[w,h]);# sourcephoto rect must mirror to worldXY
  im=Image.open(a.out/tex).transpose(Image.Transpose.FLIP_LEFT_RIGHT);im.save(a.out/tex,lossless=True);region=polygon_box(-w/2+.2,-h/2+.2,w/2-.2,h/2-.2).buffer(.15,quad_segs=16);rear.append(surface(a,name+'-own-face',tex,[list(p)for p in list(region.exterior.coords)[:-1]],[x,y,13.2-d-.015],[1/w,0,.5,0,1/h,.5],['photo-8'],side='back'))
 # Openfront RJ45 jack; eight signalmouth contacts, LED windows separate.
 jack=box(17.0,18.8,11.8,x=8.3,y=-17.6,z=1.4).cut(box(12.5,13.0,8.1,x=8.3,y=-21.0,z=4.3)).cut(box(6.6,13,2.6,x=8.3,y=-21,z=1.9))
 rear.append(add(a,'rj45-open-body',jack,'component','#101613',['photo-4','photo-8','pdf-0'],'Own black RJ45 openmouth;17x18.8/12.5x8.1/mainnotch/depth estimated. Physicalmouth8signals distinct from schematicJ5totalterminals; spring and LED internalrouting unverified.'))
 for n in range(8):rear.append(add(a,f'rj45-mouth-contact-{n}',box(.33,12.2,.28,x=4.8+n*1.0,y=-20.5,z=11.65),'component',gold,['photo-4'],'One of8sourcevisible uppermouthconductors; pitch/length/height estimated; rearend overlaps actualjackbackwall .1mm as bounded support, not hidden springprofile. Not schematic12terminals or liveEthernet.',material={'metalness':.75,'roughness':.35}))
 rear.append(add(a,'rj45-lower-metal-lip',box(6.1,.8,.6,x=8.3,y=-26.6,z=1.9),'component',metal,['photo-4'],'Ownvisible lowerlatch metalappearance, not calibrated shield/spring/fit.',material={'metalness':.6,'roughness':.4}))
 for n,x in enumerate([1.7,14.9]):rear.append(add(a,f'rj45-led-window-{n}',box(2.0,.15,1.0,x=x,y=-27.015,z=2.15,r=.04),'component','#75a620'if n==0 else'#b9ac21',['photo-4'],'Ownvisible LEDwindow only; no guest/drivenlinkstatus or inferredsignal.'))
 # DC barrel is a genuinely open mouth, not a blackfrontblock.
 dc=box(10.4,12.3,10.3,x=-11.5,y=-20.85,z=2.9).cut(axis_cyl(3.0,5.9,-11.5,-27.2,8.6));rear.append(add(a,'dc-open-body',dc,'component','#171c18',['photo-4','official-docs'],'CurrentdocsDC5521centerpositive9..24V. Ownopenroundmouth3.0radius/depth5.9/body10.4x12.3x10.3 estimated; schematicPWR3.5label not used as exactmechanicalfootprint. No plugfit/current or powerbehavior.'))
 sleeve=axis_cyl(2.95,1.0,-11.5,-27.03,8.6).cut(axis_cyl(2.60,1.2,-11.5,-27.13,8.6));rear.append(add(a,'dc-visible-sleeve',sleeve,'component',metal,['photo-4'],'Ownvisible metalrim, innercavity/hiddensprings estimated; positivecenter meaning separatefrom 3Dfit.',material={'metalness':.7,'roughness':.4}));rear.append(add(a,'dc-center-contact',axis_cyl(.9,4.3,-11.5,-25.5,8.6),'component',metal,['photo-4','official-docs'],'Recessedcentercontact visuallybounded; actualDC5521plugmating not verified.',material={'metalness':.7,'roughness':.4}))
 # Side whitepaper only, no sourcegraycase projected onto a label.
 frame.append(a.paper('m136-side-paper',3,[293,385,624,504],[29.1,10.9],[27.015,1.8,6.7],rotation=[math.pi/2,math.pi/2,0],radiusMm=.1,notes='Ownsourcewhite LANModule13.2 paper only;29.1x10.9 allocation photoestimated±1.0mm, sourcegraycase/background excluded.'))
 # FrontDC/RJ45 printedpaper: exactwhite/red actual source, finite supportedsegments.
 frame.append(a.paper('dc-front-paper',4,[238,471,343,509],[8.1,3.0],[-11.0,-27.025,3.3],rotation=[math.pi/2,0,0],radiusMm=0,notes='Ownfront DCINPUT/9-24V actualpaper finite source region; size/placement estimates, sourceblackhousing excluded.'))
 frame.append(a.paper('rj45-front-paper',4,[347,391,382,510],[3.0,10.5],[-3.2,-27.025,7.1],rotation=[math.pi/2,0,0],radiusMm=0,notes='Ownfront whiteRJ45arrow actualpaper finite source region; not shellorportmouth.'))
 for x in[-18,18]:
  for y in[-22,22]:board+=source_head(a,f'front-head-{x}-{y}',x,y,14);board+=source_head(a,f'rear-head-{x}-{y}',x,y,13.2,True)
 # UNKNOWN exactly on the unphotographed board area behind the RJ45body.
 unknown_texture(a.out/'project-unknown.png');a.derived.append(dict(id='pcb-unknown-hidden-by-jack',kind='label',texture='project-unknown.png',geometry=dict(sizeMm=[14,3.0],centerMm=[7.8,-17.0,13.185],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='Project UNKNOWN on actualsupported hiddenboard underside, behindjack in ownsource. Expandedview separatesbody to expose thisarea; doesnotreplace knownfront/backphotography.'));board.append('pcb-unknown-hidden-by-jack')
 # Exactown visible silverwell face; no screwdrive standard inferred.
 screwTexture=a.crop('loose-terminal-own-screw',0,[475,281,480,284],size=[2.08,2.08])
 # Four functional included loose pieces. Their detached positions are not installedfit.
 for n,(kind,cx,cy)in enumerate([('terminal',51,46),('terminal',51,70),('socket',75,46),('socket',75,70)]):
  name=f'loose-{kind}-{n}';g=[];refs=['photo-0','official-docs','storefront']
  if kind=='terminal':
   # Own photographed screwterminal wedge profile; no assumed internalmetalpaths.
   profile=[[-5,0],[5,0],[5,10],[.8,10],[.8,3.7],[-5,3.7]];body=cq.Workplane('YZ').polyline(profile).close().extrude(17.0).translate((cx-8.5,cy,0))
   for j in range(4):
    x=cx-5.94+j*3.96;body=body.cut(axis_cyl(1.20,6.0,x,cy-5.1,1.9)).cut(cyl(1.35,4.0,x=x,y=cy+2.8,z=8.1))
   for ribX in[-3.96,3.96]:
    rib=cq.Workplane('YZ').polyline([[-2.0,3.7],[.8,3.7],[.8,8.0]]).close().extrude(.95).translate((cx+ribX-.475,cy,0));body=body.union(rib)
   g.append(add(a,name+'-body',body,'component',orange,refs,'One of2includedremovable4Pterminals.3.96nominalpitch,17x10x10rear highrail/frontlow shelf plus2sourcevisible diagonalribs, all ownphotoestimates. Fourtruewiremouths andscrewaccesswells; exactprofile/contactspring/insulationratings unknown.'))
   for j in range(4):
    x=cx-5.94+j*3.96;g.append(add(a,f'{name}-wire-contact-{j}',axis_cyl(.93,1.2,x,cy-.3,1.9),'component',metal,['photo-0'],'One recessedwirecontactface; hiddenclamp/profile unknown.',material={'metalness':.65,'roughness':.4}));g.append(add(a,f'{name}-screw-face-{j}',cyl(1.04,.20,x=x,y=cy+2.8,z=8.1),'component',metal,['photo-0'],'Ownsilver screwaccessfloor with finiteown5x3px grayimpression only; tiny drivegeometry unresolved. Depth1.7estimated fromvisiblewell, no standarddrive/hiddenthread inference.',material={'metalness':.65,'roughness':.4}));g.append(surface(a,f'{name}-screw-own-{j}',screwTexture,circle(0,0,1.0),[x,cy+2.8,8.315],[1/2.08,0,.5,0,1/2.08,.5],['photo-0']))
  else:
   body=box(17.0,6.6,1.1,x=cx,y=cy,z=3.0).union(box(17,1.0,6.9,x=cx,y=cy+2.8,z=3.0)).union(box(17,.9,3.8,x=cx,y=cy-2.85,z=3.0))
   for x in[cx-8.1,cx+8.1]:body=body.union(box(.8,6.6,4.0,x=x,y=cy,z=3.0))
   g.append(add(a,name+'-body',body,'component',orange,refs,'One of2included4Psolder-in socketmates. OwnopenUcarrier;17x6.6x6.9/sidewallshape estimates. No inferredinstalledposition or factorysolder/traceconnection.'))
   for j in range(4):
    x=cx-5.94+j*3.96;contact=box(.72,3.2,.6,x=x,y=cy-1.3,z=4.1).union(box(.72,.72,4.7,x=x,y=cy+.0,z=0));g.append(add(a,f'{name}-contact-{j}',contact,'component',metal,['photo-0'],'One of4visiblebentcontact/pins, no exactspring/shaftplating or verifiedmatingdepth.',material={'metalness':.7,'roughness':.4}))
  loose+=g
 groups=[group('frame-inspection',frame,[-35,0,-6],refs,'Temporarycase inspectionoffset, not disassemblyfit.'),group('board-inspection',board,[0,0,24],['photo-7','photo-8'],'Actualboard/frontbank/heads stay together, unphotographedarea remainsUNKNOWN.'),group('rear-components-inspection',rear,[0,0,-12],['photo-8','photo-4'],'Sourcevisible rearbody envelopes separate to reveal unknownbehindjack; no fullPCB/CADclaim.'),group('included-four-pieces-inspection',loose,[12,0,0],['photo-0'],'Allfourincludedfunctionalpieces kept detached in allviews; no soldered/prewiredinstallation.')]
 a.anchors.extend([dict(id='mbus-visual',type='M-Bus-2x15',centerMm=[18.97,-.22,19.7],allowConnections=False,sourceIds=['photo-3','photo-7','dimensions'],pinOrderStatus='Localpin1/matingdepth unverified; electricalbus table retained separately'),dict(id='ethernet-visual',type='RJ45',centerMm=[8.3,-27.0,8.6],allowConnections=False,sourceIds=['photo-4'],pinOrderStatus='8mouthconductors visible;3D pin1/plugfit unverified'),dict(id='dc-visual',type='DC5521',centerMm=[-11.5,-27.0,8.6],allowConnections=False,sourceIds=['official-docs','photo-4'],pinOrderStatus='Centerpositive9..24V sourcefact; fit/current unknown')]);a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['completeness']=a.plan['modelCompleteness'];m['presentation']['focusTargets']=[dict(id='pcb-unknown',label='PCB UNKNOWN',partId='pcb-unknown-hidden-by-jack')];m['presentation']['includedResources']=[dict(id='four-functional-ht396-pieces',parts=loose,pose='detached visual layout only; no installation or continuity')];m['provenance']['cadStatus']='No accepted exactM136 manufacturerCAD; exactown drawings/photographs only. SourcePCB9pad artwork doesnotestablish two4Ppin mapping or throughholes.';m['provenance']['sourceLicense']='Official photos/drawings have no independently verified redistributionlicense; not relicensedasMIT. No externalCAD geometry used.';m['provenance']['generator']=dict(file='tools/rebuild-m5-m136-20261130.py',sha256=sha(__file__),planFile='model-plan.json',planSha256=sha(a.src/'model-plan.json'),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(ROOT/'tools/accessory_expansion_asset.py'),generatedNormalsHelperFile='tools/generated_accessory_surfaces.py',generatedNormalsHelperSha256=sha(ROOT/'tools/generated_accessory_surfaces.py'));write(path,m);return dict(id=ID,modelSha256=sha(path),nativeManufacturerFacets=0,parts=len(a.parts),partial=True,behavior=False)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use emptyoutput';print(json.dumps(build(args.output)))
