#!/usr/bin/env python3
"""Own M025-B GoPlus2 board/ports and functional battery in estimated own source pose."""
from pathlib import Path
import argparse,json,math
import cadquery as cq
import cv2,numpy as np
from PIL import Image,ImageDraw
from shapely.geometry import box as polygon_box,Point,Polygon
from accessory_expansion_asset import ROOT,box,cyl,circle,group,write,sha
from generated_accessory_surfaces import GeneratedSurfaceAsset
ID='m5stack-goplus2-module-m025-b';gray='#252c29';black='#151917';metal='#a7aaa5'
def poly(points,d,z=0):return cq.Workplane('XY').polyline(points).close().extrude(d).translate((0,0,z))
def axis_cyl(r,d,c,axis='y'):
 q=cyl(r,d)
 if axis=='y':q=q.rotate((0,0,0),(1,0,0),-90)
 if axis=='x':q=q.rotate((0,0,0),(0,1,0),90)
 return q.translate(tuple(c))
def add(a,name,q,role,color,refs,notes,**extra):a.add(name,q,role,color,refs,notes=notes,**extra);return name
def surface(a,name,texture,outline,center,uv,refs,holes=None,side='front',rotation=(0,0,0)):
 a.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,rotation=rotation,notes='Finite own M025-B photographed face on its actual supported carrier. Photo registration/depth estimated; major raised packages/headers/holes excluded; fine solder relief is appearance only are not flattened into PCB artwork.');return name
def regions(a,name,tex,items,center,uv,refs,side='front'):
 result=[]
 for i,item in enumerate(items):
  for j,q in enumerate([item]if item.geom_type=='Polygon'else item.geoms):
   if q.area>.03:result.append(surface(a,f'{name}-{i}-{j}',tex,[list(x)for x in list(q.exterior.coords)[:-1]],center,uv,refs,holes=[[list(x)for x in list(r.coords)[:-1]]for r in q.interiors],side=side))
 return result
def warp(a,name,n,quad,size,flip=False,target=None):
 im=np.array(Image.open(a.source_photo(n)).convert('RGBA'));quad=np.array(quad,dtype='float32');target=np.array(target or[[0,0],[511,0],[511,511],[0,511]],dtype='float32');H=cv2.getPerspectiveTransform(quad,target)
 if flip:H=np.array([[-1,0,511],[0,1,0],[0,0,1]])@H
 out=cv2.warpPerspective(im,H,(512,512),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));Image.fromarray(out).save(a.out/(name+'.webp'),lossless=True);a.textures.append(dict(file=name+'.webp',sourceId='photo-'+str(n),sourceQuadPx=quad.tolist(),homographySourceToTexture=H.tolist(),physicalSizeMm=size,flipHorizontal=flip,method='Own visible face projective registration. Source controlpoint uncertainty at least1.5px; placement/height estimated.'));return name+'.webp'
def head(a,name,center):
 r,d,hr,pocket=1.75,.8,.60,.30;q=cyl(r,d).cut(poly(circle(0,0,hr),pocket+.02,d-pocket)).translate(tuple(center));out=[add(a,name+'-body',q,'fastener',metal,['photo-3'],'Own visible gray metal head and unresolved shallow drive recess, round envelope only;3.5diameter/.8depth/.30pocket estimated. Source reflections are not a screw standard or exact lobe/shaft/thread/fit.',material={'metalness':.55,'roughness':.48})];tex=a.crop(name+'-source',3,[222,190,254,223],size=[3.5,3.5]);uv=[1/3.5,0,.5,0,1/3.5,.5];out.append(surface(a,name+'-cap',tex,circle(0,0,r-.035),[center[0],center[1],center[2]+d+.006],uv,['photo-3'],holes=[circle(0,0,hr+.04)]));out.append(surface(a,name+'-floor',tex,circle(0,0,hr-.035),[center[0],center[1],center[2]+d-pocket+.006],uv,['photo-3']));return out
def unknown(path):
 g={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001']};im=Image.new('RGBA',(424,90),(0,0,0,0));d=ImageDraw.Draw(im)
 for n,ch in enumerate('UNKNOWN'):
  for y,row in enumerate(g[ch]):
   for x,v in enumerate(row):
    if v=='1':d.rectangle([4+n*60+x*10,10+y*10,13+n*60+x*10,19+y*10],fill='white')
 im.save(path)
def wire_mesh(points,r=.45):
 import trimesh
 edge=cq.Edge.makeSpline([cq.Vector(*p)for p in points]);count,sectors=80,12;centers=np.array([[p.x,p.y,p.z]for p in[edge.positionAt(i/count)for i in range(count+1)]]);t=np.empty_like(centers);t[0]=centers[1]-centers[0];t[-1]=centers[-1]-centers[-2];t[1:-1]=centers[2:]-centers[:-2];t/=np.linalg.norm(t,axis=1)[:,None];v=[];previous=None
 for center,tangent in zip(centers,t):
  normal=np.cross(tangent,[0,0,1])if previous is None else previous-tangent*np.dot(previous,tangent);normal/=np.linalg.norm(normal);b=np.cross(tangent,normal);previous=normal
  for j in range(sectors):angle=2*math.pi*j/sectors;v.append(center+r*(normal*math.cos(angle)+b*math.sin(angle)))
 faces=[]
 for i in range(count):
  for j in range(sectors):p=i*sectors+j;q=i*sectors+(j+1)%sectors;s=(i+1)*sectors+j;u=(i+1)*sectors+(j+1)%sectors;faces.extend([[p,q,s],[q,u,s]])
 v.extend([centers[0],centers[-1]]);first,last=len(v)-2,len(v)-1
 for j in range(sectors):faces.extend([[first,(j+1)%sectors,j],[last,count*sectors+j,count*sectors+(j+1)%sectors]])
 m=trimesh.Trimesh(vertices=np.array(v),faces=np.array(faces),process=True);assert m.is_watertight and m.is_winding_consistent and m.volume>0;return m
def build(output):
 a=GeneratedSurfaceAsset(ID,output);frame=[];board=[];rear=[];battery=[];holes=[(x,y)for x in[-22,22]for y in[-22,22]];refs=['dimensions','photo-1','photo-3','photo-5','photo-6','photo-7'];case=box(54,54,13.2,r=5).cut(box(51,51,13.8,z=-.3,r=3.5))
 # Own port walls, not a generic13.2 rectangle with painted mouths.
 for y in[14.3,0,-14.3]:case=case.cut(box(4,10.4,6.0,x=-26.5,y=y,z=7.3))
 case=case.cut(box(17.1,4,6.3,x=-7.4,y=26.5,z=7.0)).cut(box(2.5,4,3.2,x=10.4,y=26.5,z=10.0,r=.3))
 case=case.cut(box(19.0,4,6.1,x=-6.85,y=-26.5,z=7.2)).cut(box(12.0,4,9.1,x=8.2,y=-26.5,z=4.2))
 case=case.cut(box(4,6.0,.8,x=26.5,y=-15,z=-.1,r=.3))
 frame.append(add(a,'m025b-open-frame',case,'shell',gray,refs,'Own54square/R5/13.2 open frame, current article13.0 conflict retained. Specific three PortB slots -X, two XH motor and IR +Y, servo/DC -Y; dimensions unannotated port/wall depths estimated. No fullheight corner boss hiding photographedPCB bore annuli, no M144 thin shell reused.'))
 earTexture=a.crop('rear-lug-own-center',1,[244,211,259,226],size=[1.2,1.2])
 for x in[-18,18]:
  for y in[-22,22]:
   name=f'rear-lug-{x}-{y}';q=cyl(2.1,.8,x=x,y=y,z=12.4).union(box(4.2,3.5,.8,x=x,y=y+(1.75 if y>0 else-1.75),z=12.4)).cut(cyl(.62,.32,x=x,y=y,z=12.38));frame.append(add(a,name,q,'shell',gray,['photo-1','photo-4'],'Own dark rear lug and own central impression, estimated support depth only. Hidden insert/shaft/actual material/thread unknown.'));frame.append(surface(a,name+'-own-floor',earTexture,circle(0,0,.53),[x,y,12.685],[1/1.2,0,.5,0,1/1.2,.5],['photo-1'],side='back'))
 pcb=box(50.4,50.4,1.0,z=13.2,r=2.7)
 for x,y in holes:pcb=pcb.cut(cyl(1.55,1.4,x=x,y=y,z=13.0))
 board.append(add(a,'m025b-main-pcb-carrier',pcb,'pcb','#8b3026',['photo-1','photo-3','dimensions'],'Own visible red rear/white printed front PCB,50.4square/1.0thickness estimated, source44grid/Phi3.1 bores. Exact hidden outline/layers/stackup/mounting unknown.'))
 edge=256-22*512/50.4;target=[[edge,edge],[511-edge,edge],[511-edge,511-edge],[edge,511-edge]];front=warp(a,'front-pcb-own',3,[[204,208],[595,206],[598,596],[207,598]],[50.4,50.4],target=target);back=warp(a,'rear-pcb-own',1,[[220,219],[579,218],[580,579],[222,579]],[50.4,50.4],True,target);uv=[1/50.4,0,.5,0,1/50.4,.5]
 frontregion=polygon_box(-22,-22,22,22).buffer(2.1,quad_segs=24)
 for x,y in holes:frontregion=frontregion.difference(Point(x,y).buffer(2.2,quad_segs=24))
 for x in[-18,18]:
  for y in[-22,22]:frontregion=frontregion.difference(Point(x,y).buffer(1.9,quad_segs=24))
 for x in[17.6,20.14]:
  for n in range(15):frontregion=frontregion.difference(Point(x,-17.78+n*2.54).buffer(.65,quad_segs=8))
 board+=regions(a,'front-pcb-own',front,[frontregion],[0,0,14.215],uv,['photo-3'])
 for x,y in holes:
  for side,tex,z,srefs in[('front',front,14.215,['photo-3']),('back',back,13.185,['photo-1'])]:board.append(surface(a,f'{side}-pcb-bore-annulus-{x}-{y}',tex,circle(x,y,2.12),[0,0,z],uv,srefs,holes=[circle(x,y,1.59)],side=side))
 # Own bare long needles: no unsupported M144-style black male spacer.
 for col,x in enumerate([17.6,20.14]):
  for n in range(15):board.append(add(a,f'mbus-male-{col}-{n}',box(.6,.6,5.7,x=x,y=-17.78+n*2.54,z=14.2),'component',metal,['photo-3','photo-5','photo-7','dimensions'],'Own bare long needle directly above PCB,19.9 whole drawingtip. Crosssection.6/XY estimated, localpin1/current/mating unknown.',material={'metalness':.7,'roughness':.35}))
 socket=box(5.08,38.1,9.0,x=18.87,y=0,z=4.2)
 for col,x in enumerate([17.6,20.14]):
  for n in range(15):socket=socket.cut(box(1.15,1.15,6.0,x=x,y=-17.78+n*2.54,z=4.0))
 rear.append(add(a,'mbus-female-body',socket,'component',black,['photo-1','photo-4'],'Own30 female wells;9depth/floor10.0 are estimates. No electrical pin1/physical insertion profile.'))
 for col,x in enumerate([17.6,20.14]):
  for n in range(15):rear.append(add(a,f'mbus-female-{col}-{n}',box(.75,.75,.15,x=x,y=-17.78+n*2.54,z=9.85),'component',metal,['photo-1'],'Own individual recessed visible face touches actual well floor10.0; hidden spring geometry unknown.',material={'metalness':.6,'roughness':.4}))
 # Three actual GPIO PortB sockets; no passive I2C hub route.
 for port,y in enumerate([14.3,0,-14.3],1):
  body=box(8.0,9.8,5.6,x=-23,y=y,z=7.6).cut(box(6.4,8.2,3.9,x=-24.3,y=y,z=8.3));rear.append(add(a,f'portb-{port}-housing',body,'component',black,['photo-1','photo-7'],'Own black4-position frontal mouth with sidewalls/floor/back and retaining lip;8x9.8x5.6 depth estimates. Local I/O/V/G contact order and hidden spring/fit unknown. This is STM32 GPIO PortB, not I2C hub.'))
  for k,dy in enumerate([-3,-1,1,3]):rear.append(add(a,f'portb-{port}-contact-{k}',box(3.6,.45,.45,x=-22.9,y=y+dy,z=11.2),'component',metal,['photo-7','photo-1'],'One visible metal blade, estimated direct support at rear housing innerwallX-21.1. No source GPIO assigned to local visual index.',material={'metalness':.6,'roughness':.4}))
  rear.append(add(a,f'portb-{port}-retaining-lip',box(1.2,7.2,.55,x=-26.4,y=y,z=8.15,r=.12),'component','#343c36',['photo-7'],'Own lower lip appearance, estimated. No plastic standard or mating stop claim.'))
 # Own two white motor mouths,2 contacts each; labels B and A are source names only.
 for motor,x in enumerate([-3.7,-11.1]):
  body=box(7.4,5.8,6.0,x=x,y=24.1,z=7.2).cut(box(5.9,4.6,4.0,x=x,y=25.1,z=8.4));rear.append(add(a,f'motor-{motor}-housing',body,'component','#d6d9d2',['photo-1','photo-5'],'Own XH2.0-2P source visible mouth, two independent DC motor outputs. Two-contact count visible, exact latches/depth/local polarity unverified.'))
  for k,dx in enumerate([-1,1]):rear.append(add(a,f'motor-{motor}-contact-{k}',box(.5,3.4,.5,x=x+dx,y=24.5,z=9.8),'component',metal,['photo-5'],'Own visible blade, backY22.8 touches actual housing floor; not local MotorA/B polarity assignment.',material={'metalness':.6,'roughness':.4}))
 # Two2x3 right-angle banks, four servo outputs total. Bent lead route avoids mutual intersections.
 for bank,x in enumerate([-11.9,-1.8]):
  rear.append(add(a,f'servo-bank-{bank}-body',box(7.62,2.54,5.08,x=x,y=-18.7,z=8.12),'component',black,['photo-1','photo-6','dimensions'],'Own2x3 bank for two servos behind case opening, nominal2.54 pitch/estimatedbody. Sourcechannel and S/V/G labels separate from local3D index.'))
  for row,(z,tailY)in enumerate([(9.39,-13.0),(11.93,-15.54)]):
   for col,dx in enumerate([-2.54,0,2.54]):
    q=box(.6,tailY+25.8,.6,x=x+dx,y=(tailY-25.8)/2,z=z-.3).union(box(.6,.6,13.2-(z-.3),x=x+dx,y=tailY,z=z-.3));rear.append(add(a,f'servo-{bank}-{row}-{col}',q,'component',metal,['photo-1','photo-6'],'Own visible long bent lead, sourceestimated Z/route, lowerrow reaches farther PCB to avoid invented selfshort. Exactchannel/localpolarity and leadbend metallurgy/fit unknown.',material={'metalness':.7,'roughness':.35}))
 dc=box(10.2,13.4,10.0,x=8.2,y=-20.3,z=3.2).cut(axis_cyl(2.75,8.4,[8.2,-27.2,9.4]));rear.append(add(a,'dc5521-open-body',dc,'component',black,['photo-1','photo-6','official-docs'],'Own DC5521 nominal5.5/2.1 compatible centerpositive6..12V sourcefunction, real open5.5 bore. Body dimensions/8.2depth/axisZ9.4 estimates; no calibrated plug fit or guest current.'))
 rear.append(add(a,'dc5521-visible-center-pin',axis_cyl(1.05,6.0,[8.2,-24.8,9.4]),'component',metal,['photo-6','official-docs'],'Own visible central metal contact, nominal2.1diameter only; backY-18.8 touches actual body cavity floor. Source center-positive does not approve local cable/generation or power propagation.',material={'metalness':.7,'roughness':.35}))
 rear.append(add(a,'visible-ir-receiver',box(4.2,3.5,3.9,x=10.4,y=24.5,z=9.3,r=.3),'component',black,['photo-1','photo-5','schematic-netlist'],'Own dark receiver visible envelope only, exact lens/interior/leads unverified. Source IR_IN host direct, not STM32 PortB register.'))
 led=axis_cyl(1.25,2.7,[5.2,23.1,12.6]).union(cq.Workplane('XY').sphere(1.25).translate((5.2,25.7,12.6)));rear.append(add(a,'visible-ir-emitter-lens',led,'component','#9eaead',['photo-5','photo-1'],'Own pale visible IR lens bounded envelope,2.5diameter/axis12.6 estimates, not an emitter simulation. Source current IR_OUT22 versus old11/G5 and heroG5 remains unresolved.',material={'roughness':.3,'opacity':.8}))
 # Major visible rear package envelopes, own clipped faces. No package identity inferred just from shape.
 specs=[('visible-main-square',6.9,13.9,6.4,6.4,1.3),('visible-upper-rectangle',-11.55,13.9,5.3,5.4,1.0),('visible-central-square',-1.8,-3.6,5.0,4.0,1.2),('visible-inductor-22',.4,2.2,4.6,4.4,3.5),('visible-inductor-3r3',-11.0,6.3,5.0,4.0,3.2),('visible-inductor-2r2',-11.65,-9.5,6.4,6.4,4.0),('visible-small-left',10.4,1.1,3.5,3.0,1.0),('visible-small-right',-11.4,-3.0,3.8,2.5,.9)]
 excluded=[polygon_box(-25.1,-20.0,-17.4,20.0),polygon_box(-15.1,20.1,.3,25.1),polygon_box(3.5,-25.3,13.6,-13.3),polygon_box(-16.5,-25.3,2.5,-11.4),polygon_box(8.2,-11.9,13.7,-1.5),polygon_box(3.2,22.0,13.0,25.3)]
 for name,x,y,w,h,d in specs:
  rear.append(add(a,name,box(w,h,d,x=x,y=y,z=13.2-d,r=.08),'component','#687268'if'inductor'in name else black,['photo-1'],'Own visible carrier with finite registered face; sourceestimated envelope/heights, electrical identity/hiddenlead count not assigned from appearance.'));rear+=regions(a,name+'-own-face',back,[polygon_box(x-w/2+.05,y-h/2+.05,x+w/2-.05,y+h/2-.05)],[0,0,13.2-d-.015],uv,['photo-1'],side='back');excluded.append(polygon_box(x-w/2-.2,y-h/2-.2,x+w/2+.2,y+h/2+.2))
 rear.append(add(a,'visible-round-gold-envelope',cyl(2.1,2.0,x=14.1,y=17.6,z=11.2),'component','#a49137',['photo-1','photo-4'],'Own visible round goldtone part, depth/identity unknown, not assigned as capacitor/button merely by appearance.'));rear.append(surface(a,'visible-round-gold-own-face',back,circle(14.1,17.6,2.04),[0,0,11.185],uv,['photo-1'],side='back'));excluded.append(Point(14.1,17.6).buffer(2.35,quad_segs=24))
 interface=box(3.8,9.4,2.7,x=11.1,y=-6.9,z=10.5,r=.15)
 for y in[-8.6,-5.2]:interface=interface.cut(box(1.6,1.4,1.2,x=9.5,y=y,z=11.1))
 rear.append(add(a,'visible-white-board-interface',interface,'component','#d7dad2',['photo-1','schematic-netlist'],'Own finite white interface with two visible sidewindows/end retention envelopes. JP4 four duplicate power pads is not physical spring count or connector family; mating/contacts concealed, no invented generic JST.'))
 region=polygon_box(-24.0,-24.0,14.4,24.0)
 for q in excluded:region=region.difference(q)
 for x,y in holes:region=region.difference(Point(x,y).buffer(1.75,quad_segs=24))
 for x in[-18,18]:
  for y in[-22,22]:region=region.difference(Point(x,y).buffer(2.3,quad_segs=24))
 board+=regions(a,'rear-pcb-own',back,[region],[0,0,13.185],uv,['photo-1'],side='back')
 for x in[-18,18]:
  for y in[-22,22]:board+=head(a,f'front-visible-head-{x}-{y}',[x,y,14.2])
 # Finite actual printed decal regions, no full wall photograph as shell texture.
 frame.append(a.paper('portb-printed-decal',7,[205,481,623,523],[44.4,4.6],[-27.015,0,4.4],rotation=[math.pi/2,-math.pi/2,0],radiusMm=.1,notes='Own contiguous gray printed PortB1/2/3 I/O/V/G decal region, estimated44.4x4.6. Hidden adhesive/material and physical contact mapping unverified.'))
 frame.append(a.paper('motor-printed-decal',5,[397,487,554,525],[15.0,3.6],[-7.4,27.015,4.6],rotation=[-math.pi/2,0,math.pi],radiusMm=.08,notes='Own DC B/A printed label only, not whole black IR wall; estimated size/placement.'))
 frame.append(a.paper('servo-printed-decal',6,[234,481,420,523],[18.0,4.0],[-6.85,-27.015,4.4],rotation=[math.pi/2,0,0],radiusMm=.08,notes='Own S/V/G and1/2/3/4 printed decal; localvisual lead index remains unmapped.'))
 frame.append(a.paper('dc-printed-decal',6,[435,500,607,523],[16.0,2.1],[11.5,-27.015,2.5],rotation=[math.pi/2,0,0],radiusMm=.05,notes='Own lower6-12V label region. No cable polarity/current approval beyond source centerpositive function.'))
 frame.append(a.paper('dc-input-printed-decal',6,[538,424,607,499],[7.0,8.2],[17.8,-27.015,7.8],rotation=[math.pi/2,0,0],radiusMm=.05,notes='Own red DC INPUT printed sticker, inside actual source red region only; no black socket/background stretched into printing.'))
 # Battery follows own photo4 relative position, with separate group and deliberately unknown attachment.
 cell=box(32,31,6,x=-3,y=5,z=1,r=1.2);battery.append(add(a,'included-battery-pouch-envelope',cell,'component','#abb0a7',['photo-4','official-docs'],'Included functional500mAh battery in own estimated sourcepose. Photoestimated32x31x6 envelope, depth uncertainty±2mm; NOT vendor dimensions from703030 ink. Hidden attachment/internalstack/chemistry/charging/terminal route unverified.',material={'metalness':.25,'roughness':.6}));celltex=warp(a,'battery-own-visible-face',4,[[296,229],[574,232],[568,485],[292,481]],[32,31],True);battery.append(surface(a,'included-battery-own-face',celltex,[[-15,-14.5],[15,-14.5],[15,14.5],[-15,14.5]],[-3,5,.985],[1/32,0,.5,0,1/31,.5],['photo-4'],side='back'));battery.append(add(a,'included-battery-visible-yellow-edge',box(6.0,30.0,5.8,x=10.1,y=5,z=1.1,r=.35),'component','#bb7516',['photo-4'],'Own visible amber tape edge/envelope, estimated only and overlapping pouch support. No hidden wrapping layer extrapolated as PCB geometry.',material={'roughness':.65}))
 paths=[[[11.8,-8.4,3.0],[13.0,-12.0,2.5],[9.3,-16.8,2.3],[1.5,-17.7,2.0],[-5.7,-14.8,1.8],[-6,-11.3,2.0],[-4.0,-10.1,3.0]],[[10.6,-8.5,3.2],[10.1,-11.9,2.6],[4.8,-14.9,2.0],[-2.5,-15.0,1.9],[-6,-13.2,2.2],[-4.4,-10.0,3.2]]]
 for i,points in enumerate(paths):battery.append(add(a,f'included-battery-visible-lead-{i}',wire_mesh(points),'component','#ad241e'if i==0 else black,['photo-4'],'Own red/black visible XY lead segments, diameter.9/Z estimated. Both ends terminate in source-occluded regions, not an asserted cell terminal, plug insertion, electrical loop or charging connection. No duplicate loose consumable cable added.'))
 unknown(a.out/'project-unknown.png');a.derived.append(dict(id='main-pcb-unknown-under-controller',kind='label',texture='project-unknown.png',geometry=dict(sizeMm=[5.8,1.8],centerMm=[6.9,13.9,13.185],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='Project UNKNOWN on actual PCB hidden beneath main square controller. Known bare rear PCB/photo regions preserved. Components and battery inspection offsets reveal unknown; no MCU interior/layout invented.'));board.append('main-pcb-unknown-under-controller')
 groups=[group('frame-inspection',frame,[-35,0,-6],refs,'Temporary ownframe inspection offset, not disassembly or hidden mounting claim.'),group('main-board-inspection',board,[0,0,24],['photo-1','photo-3'],'Own white front/red back carrier and front heads stay together.'),group('visible-components-inspection',rear,[0,0,-12],['photo-1','photo-5','photo-6','photo-7'],'All own ports/contacts/packages retained; hidden spring and MCU topology unknown.'),group('included-functional-battery-inspection',battery,[12,0,-26],['photo-4'],'Included battery/attached visible leads separate semantic group, original estimated relation follows ownsource4; inspectionoffset not calibrated removal procedure.')]
 a.anchors.extend([dict(id='mbus-visual',type='M-Bus-I2C-IR-power',centerMm=[18.87,0,19.9],allowConnections=False,sourceIds=['official-docs','photo-3','schematic-netlist'],pinOrderStatus='Publishedviews reversed for listed signals, IR_OUT exception unresolved; local3Dpin1/current unknown'),*[dict(id=f'portb-{i}-visual',type='HY2.0-4P-STM32-GPIO',centerMm=[-27,y,10.2],allowConnections=False,sourceIds=['photo-7','schematic-netlist','i2c-protocol'],pinOrderStatus='Own I/O/V/G label, not I2C hub. VCC_5V power/3.3V MCU signal tolerance and localcontact orientation/mating unknown')for i,y in enumerate([14.3,0,-14.3],1)],*[dict(id=f'motor-{i}-visual',type='XH2.0-2P-motor',centerMm=[x,27,10.4],allowConnections=False,sourceIds=['photo-5','official-docs'],pinOrderStatus='Two visible blades, actual localA/B polarity/contact depth/current unknown')for i,x in enumerate([-3.7,-11.1])],dict(id='servo-visual',type='four-servo-2x3-banks',centerMm=[-6.85,-27,10.7],allowConnections=False,sourceIds=['photo-6','schematic-netlist'],pinOrderStatus='Own S/V/G/channel print separate from local12lead index/actualclock/currentbudget'),dict(id='dc5521-visual',type='DC5521',centerMm=[8.2,-27,9.4],allowConnections=False,sourceIds=['official-docs','photo-6'],pinOrderStatus='Source6..12V centerpositive, actualmating/hidden switching/contactroute/current unverified')]);a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['completeness']=a.plan['modelCompleteness'];m['presentation']['focusTargets']=[dict(id='pcb-unknown',label='PCB UNKNOWN',partId='main-pcb-unknown-under-controller')];m['presentation']['includedResources']=[dict(id='functional500mah-battery',parts=battery,pose='ownphoto4 estimated back-board relative pose, independent semantic/inspection group; hiddenattachment/mating/charging unknown')];m['provenance']['cadStatus']='No accepted exact M025-B manufacturerCAD; completefixedtree exact/GoPlusaliases and ownPDF inspected only. Own13.2/19.9 drawing dimensions used, article13.0 conflict retained. All geometry generated from own photos/annotated dimensions, no related shell/CAD borrowed.';m['provenance']['sourceLicense']='Manufacturer photos/drawings have no independently verified open redistribution license; not relicensed as project MIT. No external CAD geometry installed.';m['provenance']['generator']=dict(file='tools/rebuild-m5-m025b-20261130.py',sha256=sha(__file__),planFile='model-plan.json',planSha256=sha(a.src/'model-plan.json'),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(ROOT/'tools/accessory_expansion_asset.py'),generatedNormalsHelperFile='tools/generated_accessory_surfaces.py',generatedNormalsHelperSha256=sha(ROOT/'tools/generated_accessory_surfaces.py'));write(path,m);return dict(id=ID,modelSha256=sha(path),generatedParts=len(a.parts),derivedParts=len(a.derived),nativeManufacturerFacets=0,partial=True,behavior=False)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output)))
