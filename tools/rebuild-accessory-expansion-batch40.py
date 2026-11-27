#!/usr/bin/env python3
"""Five source-locked visual previews. One exact-SKU CAD assembly and four
independent drawing/photo reconstructions; no host routing or guest execution.
"""
import argparse,json,math,hashlib
from pathlib import Path
import numpy as np,trimesh
from accessory_expansion_asset import Asset,ROOT,write,box,cyl,circle,group,cq
IDS=['m5stack-unit-8servos2-i2c-u222','m5stack-unit-scales-u108','m5stack-addon-display-in-poe-p4-u220','m5stack-atomic-dtu-lorawan-eu868-a152','m5stack-atomic-dtu-nbiot2-v11-a106-v21']
def axis_cyl(r,h,c,axis='y'):
 q=cq.Workplane('XY').circle(r).extrude(h)
 if axis=='y':q=q.rotate((0,0,0),(1,0,0),-90)
 if axis=='x':q=q.rotate((0,0,0),(0,1,0),90)
 return q.translate(c)
def rect(w,h):return [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]
def glyph(q,a,z):
 tr=json.load(open(a.src/'drawing-m5-outline.json'))
 for row in tr['polygons']:
  cut=cq.Workplane('XY').polyline(row['outline']).close().extrude(.25).translate((0,0,z))
  for hole in row['holes']:cut=cut.cut(cq.Workplane('XY').polyline(hole).close().extrude(.3).translate((0,0,z-.01)))
  q=q.cut(cut)
 return q

def head(a,name,x,y,z,photo,r=1.7):
 q=cyl(r,.5,x,y,z).cut(cq.Workplane('XY').polygon(6,r*.9).extrude(.25).translate((x,y,z-.01)));a.add(name,q,'fastener','#acafaa',['photo-'+str(photo)],material=dict(metalness=.8,roughness=.3),notes='Only source-visible head at native/drawing recess. Hidden shaft/thread/torque unverified.')
def source_pcb(a,name,n,crop,size,center,holes=None,rotation=(0,0,0)):
 tex=a.crop(name,n,crop,size=size);return a.photo_surface(name,tex,rect(*size),center,[1/size[0],0,.5,0,1/size[1],.5],['photo-'+str(n)],holes=holes,rotation=rotation,notes='Exact target PCB visible-face appearance only. Perspective/height/outline estimates; photo shading is not component geometry or known routing. Modeled ports/holes clipped, UNKNOWN opposite surface retained.')
def add_antenna(a,total,diam,n):
 # A detached layout is not an assertion of RF/SMA mating. Only total nominal
 # length and independently photographed outer silhouette constrain this shape.
 x=30;y0=-30;z=7;rodlen=total-26
 profile=np.array([[0,0],[diam*.42,0],[diam*.5,4],[diam*.5,rodlen*.22],[diam*.33,rodlen-3],[diam*.22,rodlen],[0,rodlen]])
 rod=trimesh.creation.revolve(profile,sections=64);T=trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0]);T[:3,3]=[x,y0+26,z];rod.apply_transform(T);a.add('antenna-rubber-rod',rod,'component','#151916',['official-docs','photo-'+str(n)],notes='Separately photographed functional antenna. Nominal total length allocated to26mm coupling/hinge and remaining tapered rod; profile, hinge and length definition uncertain≥1mm, hidden radiator unknown.')
 q=axis_cyl(diam*.52,22.5,(x+3.5,y0+26,z),'x').cut(axis_cyl(diam*.30,2,(x+24.1,y0+26,z),'x'));a.add('antenna-coupling-shell',q,'component','#141916',['official-docs','photo-'+str(n)],notes='Bounded coupling outer housing with real mouth, not a verified SMA/RP-SMA thread/contact/mating. Chosen detached inspection pose.');a.add('antenna-hinge',axis_cyl(diam*.54,7,(x-3.5,y0+26,z),'x'),'component','#141916',['photo-'+str(n)],notes='Photo-bounded visible hinge; no articulation, spring or hidden pin claim.');a.add('antenna-visible-annular-lip',axis_cyl(diam*.32,.3,(x+25.7,y0+26,z),'x').cut(axis_cyl(diam*.27,.4,(x+25.65,y0+26,z),'x')),'component','#aeb3ad',['photo-'+str(n)],material=dict(metalness=.8,roughness=.3));return group('antenna-resource',['antenna-rubber-rod','antenna-coupling-shell','antenna-hinge','antenna-visible-annular-lip'],[12,0,8],['official-docs','photo-'+str(n)],'Separate included functional antenna; chosen inspection layout, not attached/mating or simulated RF.')
def build(id,out):
 a=Asset(id,out);p=a.plan;s=p['sku'];groups=[];pcb=['pcb-main'];front=[];back=[];extra=[]
 if s=='U108':
  a.native();front=['shell-load-platform','shell-center-coupler'];back=['shell-back'];base=['shell-base'];a.paper('back-paper',8,[290,210,514,585],[24.0,40.4],[0,0,.185],(0,math.pi,0),radiusMm=.2);back+=['back-paper']
  for x in[-16,16]:head(a,'rear-head-'+str(x),x,-14,.35,8);back+=['rear-head-'+str(x)]
  a.grove('grove-host',[0,-28,4.6],photo=6);a.pcb([24,14,.8],[0,-16,4.5],labelSize=[17,3],color='#526d62',notes='Bounded partial UNKNOWN carrier avoids the four native corner bores; no hidden HX711/MCU layout inferred.')
  a.add('load-cell-visible-metal-collar',cyl(11.0,4.0,z=23.25),'component','#b9beb9',['photo-3','photo-5','photo-6','dimension-source-0'],material=dict(metalness=.9,roughness=.26),notes='Source-visible metal collar between native lower cylinder and upper coupling. R11/height4mm estimated from same-view41mm envelope; internal load cell/strain mechanics unknown.');a.add('load-cell-visible-seat',cyl(9.8,2.53,z=27.25),'component','#9ba49c',['photo-6','dimension-source-0'],material=dict(metalness=.8,roughness=.4),notes='Visible upper circular seat under native platform, bounded by native undersideZ29.78. Knurl tooth dimensions/hidden fixing not measured.');base+=['load-cell-visible-metal-collar','load-cell-visible-seat']
  q=cq.Workplane('XY').polygon(6,6.0).extrude(3.5).rotate((0,0,0),(1,0,0),-90).translate((0,-14,25.1));q=q.cut(axis_cyl(1.2,3.6,(0,-14.05,25.1)));a.add('load-cell-visible-gland',q,'component','#a8afa7',['photo-3','photo-6'],material=dict(metalness=.8,roughness=.3),notes='Photographed wire-entry collar only. Six visible-flat interpretation and3.5mm depth are photo estimates; exact nut/thread/strain calibration unknown.');base+=['load-cell-visible-gland']
  curve=[]
  for t in np.linspace(0,1,18):curve.append([0,-14.2-5.0*math.sin(math.pi*t),25.1-17*t])
  curve=np.array(curve);vertices=[];faces=[];count=20
  for i,c in enumerate(curve):
   t=curve[min(i+1,len(curve)-1)]-curve[max(i-1,0)];t=t/np.linalg.norm(t);u=np.array([1.,0,0]);v=np.cross(t,u)
   for j in range(count):
    angle=2*math.pi*j/count;vertices.append(c+1.2*(u*math.cos(angle)+v*math.sin(angle)))
  for i in range(len(curve)-1):
   for j in range(count):a0=i*count+j;b0=i*count+(j+1)%count;c0=(i+1)*count+j;d0=(i+1)*count+(j+1)%count;faces.extend([[a0,b0,d0],[a0,d0,c0]])
  tube=trimesh.Trimesh(vertices=vertices,faces=faces,process=False)
  a.add('load-cell-visible-cable',tube,'component','#141a16',['photo-3','photo-6'],notes='Only the visible curved internal sensor lead from gland into base. Path/radius estimate, not an external consumable cable or signal routing implementation.');base+=['load-cell-visible-cable']
  a.add('tare-visible-button',cyl(2.2,.6,x=-12,y=16,z=7.3),'component','#303832',['photo-4','photo-5'],notes='Visible tare cap estimate at native access region; no input/guest weighing behavior.');pcb+=['tare-visible-button'];groups=[group('load-platform',front,[0,0,30],['manufacturer-cad','photo-6'],'Native top plate/coupler retained rigidly; no mechanical strain simulation.'),group('base-housing',base,[0,0,2],['manufacturer-cad','photo-6'],'Native case and separately sourced visible load-cell appearance.'),group('back-cover',back,[0,0,-18],['manufacturer-cad','photo-8'],'Native back cover, independent label and two photographed heads.'),group('pcb-assembly',pcb+a.pcbExtras,[0,0,10],['official-docs','photo-6'],'Partial UNKNOWN acquisition carrier; hidden board/routing unknown.')]
 elif s=='U222':
  outer=box(24,56,8,r=3);shell=outer.cut(box(21.6,53.6,5.6,z=1.2,r=1.8));shell=shell.cut(box(10.4,8.5,7.0,y=-25.5,z=2.25)).cut(box(10.4,5,5.7,y=28,z=2.25));shell=shell.cut(box(8.2,30.4,3,x=6,y=3.2,z=6.2)).cut(axis_cyl(3.0,4,(9,-7.19,3.5),'x'))
  for x in[-8,8]:shell=shell.cut(cyl(2.425,10,x=x,y=-16,z=-1)).cut(cyl(3.05,.8,x=x,y=-16,z=7.3))
  for x in[-11.5,11.5]:shell=shell.cut(box(1.3,4.5,1.7,x=x,y=-22,z=-.1))
  shell=glyph(shell,a,-.1);a.add('shell-front',shell.intersect(box(26,58,1.8,z=6.2)),'shell','#dddeda',['dimension-source-0','photo-2'],notes='Independent target drawing/photo case:24×56,R3,16mm bore spacing at12mm from end; front cutout8×30.25. Wall1.2/seam6.2/hidden latches estimated.');a.add('shell-back',shell.intersect(box(26,58,6.2)),'shell','#dddeda',['dimension-source-0','photo-7'],notes='Source rear M5 contour is traced from the linked drawing, depth/sign estimated. Native/sibling CAD is not claimed.')
  # The printed paper has a real L boundary around the switch/header bay.
  tex=a.crop('front-paper',2,[604,304,990,1002],size=[20.8,37.6]);outline=[[-10.4,-18.8],[1.8,-18.8],[1.8,11.6],[10.4,11.6],[10.4,18.8],[-10.4,18.8]];a.photo_surface('front-paper',tex,outline,[0,7.6,8.015],[1/20.8,0,.5,0,1/37.6,.5],['photo-2'],notes='Exact L-shaped source paper avoids the physical switch/header bay. Position and boundary estimated from source drawing/photo; no plastic under the open bay.');front=['shell-front','front-paper'];a.paper('back-paper',7,[624,326,976,1012],[20.8,40.4],[0,7.1,-.015],(0,math.pi,0),radiusMm=.25);back=['shell-back','back-paper'];a.grove('grove-host',[0,-28,4.6],photo=3);a.derived[-1].update(housingVariant='open-roof',sourceIds=['photo-2','photo-3','official-docs'],notes='Exact target front photo shows open roof over the lower Grove pin channel. Local mating/pin order still unverified; cables disabled.');a.grove('grove-pass-through',[0,28,4.6],rotation=(-math.pi/2,0,0),photo=4);a.pcb([18,30,.8],[0,7,5.2],labelSize=[14,3],color='#546d5d')
  for k,y in enumerate([-9.9,-4.3,1.3,6.9]):
   q=box(7.5,5.1,2.4,x=6,y=y,z=6.2)
   for x in[3.46,6,8.54]:q=q.cut(box(.8,5.3,.8,x=x,y=y,z=6.1))
   name='servo-header-base-'+str(k);a.add(name,q,'component','#d8af38',['photo-2','photo-4','official-docs'],notes='Four photographed dual-row yellow carriers, eight independent3P outputs. Within-channel2.54mm pitch is official; row/group separations and housing profile estimated.');pcb.append(name)
   for row in range(2):
    for col,x in enumerate([3.46,6,8.54]):
     name=f'servo-contact-{k*2+row}-{col}';a.add(name,box(.63,.63,2.9,x=x,y=y+(row-.5)*2.54,z=8.6),'component','#b6a05a',['photo-2','photo-4','official-docs'],material=dict(metalness=.8,roughness=.3),notes='24 visible male contacts only; channel placement/3D signal order and physical mating unverified.');pcb.append(name)
  a.add('address-rotary-body',box(7.6,7.5,2.0,x=6,y=14.4,z=8.0),'component','#333c34',['photo-2'],notes='Source-visible16-position rotary switch body estimate. Instance detent unknown; no simulated address selection.');a.add('address-rotary-face',cyl(2.6,.15,x=6,y=14.4,z=10.0).cut(box(.6,3.8,.2,x=6,y=14.4,z=9.99)),'component','#858b7c',['photo-2'],notes='Photographed neutral face and real screwdriver slot. Chosen slot pose is illustrative, not a detected switch state.');pcb+=['address-rotary-body','address-rotary-face']
  q=box(4.76,6.4,6.7,x=9.6,y=-7.19,z=.15).cut(axis_cyl(2.75,5,(7.1,-7.19,3.5),'x'));a.add('dc-input-housing',q,'component','#151b17',['photo-4','photo-6','dimension-source-0'],notes='Source DC5521 opening,6mm drawing envelope and3.5mm axis height. Hidden depth/contact/part tolerance estimated; center-positive logical specification is not a local 3D mapping.');a.add('dc-input-center-contact',axis_cyl(1.0,3.8,(7.4,-7.19,3.5),'x'),'component','#abb3a9',['photo-6','official-docs'],material=dict(metalness=.8,roughness=.3));pcb+=['dc-input-housing','dc-input-center-contact'];groups=[group('front-cover',front,[0,0,20],['dimension-source-0','photo-2'],'Independently reconstructed front and L-shaped paper.'),group('back-cover',back,[0,0,-18],['dimension-source-0','photo-7'],'Separate bounded rear case and paper.'),group('pcb-assembly',pcb+a.pcbExtras,[0,0,8],['official-docs','photo-2','photo-4'],'UNKNOWN carrier and photographed output/power/switch appearance. Shared I2C facts do not enable connected cables.')]
 elif s=='U220':
  # Trace the source board outline, including four corner chamfers, literal
  # rectangular slot . Source RST/GND circular features are solid test pads, not holes. Thickness remains estimated.
  outline=[[-10,-29.3],[-9.3,-30],[9.3,-30],[10,-29.3],[10,29.3],[9.3,30],[-9.3,30],[-10,29.3]];q=cq.Workplane('XY').polyline(outline).close().extrude(.58).translate((0,0,8.54));q=q.cut(box(14,1.84,1,y=-18.7,z=8.3,r=.35))
  a.add('pcb-main',q,'pcb','#12616b',['dimension-source-0','photo-2','photo-5'],notes='Independent bare-board reconstruction,20×60mm board outline and literal source14×1.84 slot. Thickness0.58 and boardZ8.54 are image-derived allocation within15.54mm envelope, not measured stackup/PCB CAD. Unknown layout/heights retained.');pcb=['pcb-main'];tex=a.crop('pcb-front',5,[461,180,740,1007],size=[20,60]);holes=[rect(15.8,10)]
  # Preserve only exposed PCB regions; no USB/HDMI/FPC image is baked over its
  # independent connector geometry. The source photo cannot prove component height.
  regions=[([-10,-13.3],[10,-11.1]),([-10,-29.8],[-7,-22]),([7,-29.8],[10,-22]),([-10,-9.7],[-8.0,18.3]),([8.0,-9.7],[10,18.3]),([-8.0,-3.8],[8.0,18.3])]
  for i,(lo,hi)in enumerate(regions):
   o=[[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]];a.photo_surface('pcb-front-source-'+str(i),tex,o,[0,0,9.125],[1/20,0,.5,0,1/60,.5],['photo-5'],notes='Clipped target source PCB face, separate from modeled HDMI/USB/FPC and slot. Small-component heights/photo lighting not physical layout fidelity.')
   pcb.append('pcb-front-source-'+str(i))
  tex=a.crop('pcb-back',2,[459,174,745,1020],size=[20,60]);regions=[([-10,19.8],[10,29.8]),([-7.5,.5],[7.5,19.6]),([-10,-29.8],[10,-21])]
  for i,(lo,hi)in enumerate(regions):
   o=[[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]];a.photo_surface('pcb-back-source-'+str(i),tex,o,[0,0,8.535],[1/20,0,.5,0,1/60,.5],['photo-2'],rotation=(0,math.pi,0),notes='Only exposed target back PCB appearance; microSD/header/slot areas excluded. No calibrated component heights or routing inferred.');pcb.append('pcb-back-source-'+str(i))
  a.derived.append(dict(id='pcb-unknown-reverse-label',kind='printed-marking',lines=['UNKNOWN','STACKUP / HEIGHTS'],color='#e3e6df',geometry=dict(sizeMm=[12,2],centerMm=[0,-24,8.53],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='No PCB CAD/stackup/components heights available; visible-face photos alone do not establish internal layout fidelity.'));pcb+=['pcb-unknown-reverse-label']
  for name,w,d,h,y,mouth,source in[('usb-a',14.4,12,6.42,25.57,[12.5,5.12],'photo-9'),('hdmi',15.6,11,5.8,-26.07,[14,4.55],'photo-6')]:
   direction=1 if name=='usb-a'else-1;wall=.35
   if name=='usb-a':
    q=box(w,d,h,y=y,z=9.12,r=.5).cut(box(mouth[0],d+1,mouth[1],y=y+direction*.6,z=9.12+(h-mouth[1])/2,r=.3))
    for x in[-4.3,4.3]:
     for xx in[x-1.15,x+1.15]:q=q.cut(box(.3,7.3,.8,x=xx,y=26.0,z=14.8))
     q=q.cut(box(2.6,.3,.8,x=x,y=22.35,z=14.8))
   else:
    outer=[[-7.8,14.92],[-7.8,10.3],[-6.5,9.12],[6.5,9.12],[7.8,10.3],[7.8,14.92]]
    inner=[[-7,14.15],[-7,10.8],[-5.8,9.6],[5.8,9.6],[7,10.8],[7,14.15]]
    q=cq.Workplane('XZ').polyline(outer).close().extrude(d).translate((0,y+d/2,0));q=q.cut(cq.Workplane('XZ').polyline(inner).close().extrude(d+1).translate((0,y+d/2+.5,0)))
   a.add(name+'-visible-shield',q,'component','#b7beb6',['dimension-source-0',source],material=dict(metalness=.85,roughness=.3),notes='Target drawing constrains mouth/envelope; real insertion cavity. Bounded shell/wall/depth estimate, not exact supplier CAD or mating.');pcb.append(name+'-visible-shield')
   if name=='usb-a':
    a.add('usb-a-contact-tongue',box(10.5,9.0,1.1,y=y-1,z=10.1),'component','#d6d9cd',[source],notes='Source-visible tongue estimate. No USB enumeration or cabling.');pcb+=['usb-a-contact-tongue']
    for i,x in enumerate([-3.5,-1.2,1.2,3.5]):key='usb-a-visible-contact-'+str(i);a.add(key,box(.8,6,.12,x=x,y=y+.5,z=11.2),'component','#b9a456',[source],material=dict(metalness=.8,roughness=.3));pcb.append(key)
   else:
    a.add('hdmi-contact-carrier',box(10.6,7.0,.8,y=y+1,z=11.1),'component','#171f19',[source],notes='Only photographed central contact carrier.19-contact microgeometry/local numbering remains unknown.');pcb+=['hdmi-contact-carrier']
  q=box(15.8,15.0,1.2,x=2,y=-7.4,z=7.1).cut(box(16,13.6,.6,x=2.5,y=-7.4,z=7.45))
  for yy in[-2.8,-9.4]:
   for y1 in[yy-.65,yy+.65]:q=q.cut(box(4.0,.25,.6,x=2.1,y=y1,z=7.0))
   q=q.cut(box(.25,1.55,.6,x=.1,y=yy,z=7.0))
  a.add('microSD-visible-cage',q,'component','#b3b9b1',['photo-2','photo-7'],material=dict(metalness=.85,roughness=.3),notes='Source-visible microSD metal cage with open card mouth; slot silhouette/depth estimates. Prepared64MiB card is platform-local only, not guest SDIO/card-detect implementation.');pcb+=['microSD-visible-cage'];a.add('microSD-contact-carrier',box(13.5,12.8,.25,x=1.6,y=-7.4,z=8.1),'component','#1e271f',['photo-2']);pcb+=['microSD-contact-carrier']
  a.add('fpc-visible-body',box(15.2,5.4,1.4,y=-8.05,z=9.12).cut(box(12.6,5.7,.55,y=-8.55,z=9.6)),'component','#dddcc6',['photo-5','dimension-source-0'],notes='24P0.5mm-pitch latch/socket appearance, real shallow slot, hidden contacts and mating unverified. No attached included cable or automatic CSI route.');a.add('fpc-visible-latch',box(12.4,1.1,.6,y=-10.15,z=10.1),'component','#252e27',['photo-5']);pcb+=['fpc-visible-body','fpc-visible-latch']
  for side,x,count in[('left',-8.9,6),('right',8.9,9)]:
   for i in range(count):
    y=15.0-i*2.54;key=f'host-{side}-contact-{i}';a.add(key,box(.64,.64,8.54,x=x,y=y),'component','#b1b8b0',['photo-4','photo-8','dimension-source-0'],material=dict(metalness=.75,roughness=.3),notes='Source-visible host header contact,2.54 pitch. Local row numbering/mating not inferred from electrical table.');pcb.append(key)
   key='host-'+side+'-carrier';a.add(key,box(2.54,count*2.54,2.54,x=x,y=15-(count-1)*1.27,z=6.0),'component','#18211a',['photo-2','photo-4']);pcb.append(key)
  groups=[group('pcb-source-appearance',pcb[:11],[0,0,-8],['photo-2','photo-5','dimension-source-0'],'Target board and source-face appearance; inspection separation only, component heights/routing unknown.'),group('visible-port-bodies',pcb[11:],[0,0,8],['photo-2','photo-5','dimension-source-0'],'Independent bounded visible port bodies; no recolorable shell or routing implementation.')]
 else:
  isnb=s=='A106-V21';gray='#969a93';main=box(24,60,16.7,z=2.5,r=3).cut(box(21.4,57.4,15.5,z=3.7,r=1.7));main=main.cut(box(17.8,4.0,7.7,y=-30,z=9.5)).cut(box(10.4,5,5.7,y=30,z=20.4))
  for x in[-8,8]:main=main.cut(cyl(2.425,18,x=x,y=-6,z=2.3))
  main=main.cut(cyl(1.6,1.7,y=2,z=2.3)).cut(cyl(1.9,2,y=-14,z=2.3))
  for angle in[0,120,240]:
   pts=[]
   for t in np.linspace(angle+7,angle+110,24):pts.append((5.9*math.cos(math.radians(t)),2+5.9*math.sin(math.radians(t))))
   for t in np.linspace(angle+110,angle+7,24):pts.append((5.1*math.cos(math.radians(t)),2+5.1*math.sin(math.radians(t))))
   main=main.cut(cq.Workplane('XY').polyline(pts).close().extrude(1.6).translate((0,0,2.3)))
  for x in[-10.4,10.4]:
   for y in[2,22]:main=main.cut(box(1.8,4.8,2.2,x=x,y=y,z=2.3))
   for y in[-21,20]:main=main.cut(box(1.8,2.5,3.0,x=x,y=y,z=16.4))
  main=glyph(main,a,2.4);a.add('shell-base',main,'shell',gray,['dimension-source-0','photo-'+str(p['back']),'photo-9'if isnb else'photo-4'],notes='Independent target base:24×60,19.2mm lower face,16mm rear bore spacing24mm from lower end,12mm circular slotted feature32mm from end. Wall/back2.5/seam/relief estimates; source-native CAD not claimed.');back=['shell-base']
  cover=box(24,33,9.5,y=13.5,z=19.2,r=3).cut(box(21.4,31.7,8.3,y=13.25,z=19.1,r=1.7));cover=cover.cut(box(10.4,4.8,6.0,y=30,z=20.0))
  for x in[-11.5,11.5]:cover=cover.cut(box(1.4,2.4,2.4,x=x,y=19,z=19.1))
  a.add('shell-top-cover',cover,'shell',gray,['dimension-source-0','photo-'+str(p['front'])],notes='Independently reconstructed raised33mm cover,9.5mm above lower19.2mm body gives28.7mm maximum depth. Hidden wall/seam/fit estimated. Target-source paper/PCB exposure preserved, not borrowed DTU housing.');front=['shell-top-cover']
  crop=[450,237,753,672]if isnb else[298,159,511,474];a.paper('front-paper',p['front'],crop,[21.5,31.0],[0,13.3,28.715],radiusMm=.5);front+=['front-paper'];boardtex=a.crop('visible-pcb-face',p['front'],[460,680,746,989]if isnb else[306,482,502,711],size=[20.4,23.4]);holeLocal=[(605-603)/286*20.4,(834.5-846)/309*23.4]if isnb else[(408-404)/196*20.4,(596.5-580)/229*23.4];holeRadius=1.0 if isnb else .95;a.pcb([20.4,23.4,.8],[0,-16.4,17.8],labelSide='back',labelSize=[14,3],labelOffset=[0,4.5],color='#202c26'if isnb else'#287269',holes=[circle(*holeLocal,holeRadius)],outline=rect(20.4,23.4),notes='Exact target exposed PCB face is photographed. Board extent/thickness/depth and component heights estimated; hidden area remains partial UNKNOWN, not manufacturer PCB layout.')
  holes=[circle(*holeLocal,holeRadius),[[6.4,-11.6],[9.5,-11.6],[9.5,2.7],[6.4,2.7]],[[-9.5,-11.6],[-6.4,-11.6],[-6.4,-.1],[-9.5,-.1]]];a.photo_surface('visible-pcb-face',boardtex,rect(20.4,23.4),[0,-16.4,18.205],[1/20.4,0,.5,0,1/23.4,.5],['photo-'+str(p['front'])],holes=holes,notes='Source-visible exposed PCB face only, clipped at separate nine-contact headers and center hole. Unknown opposite face remains labeled; photo appearances are not component heights or known circuitry.');pcb+=['visible-pcb-face']
  for side,x,count in[('left',-8,4),('right',8,5)]:
   key='atom-'+side+'-carrier';q=box(2.54,count*2.54,2.54,x=x,y=-24+(count-1)*1.27,z=18.2);a.add(key,q,'component','#141b16',['photo-5','photo-9'if isnb else'photo-7'],notes='Photographed9-pin Atom accessory male header carrier,2.54mm pitch bounded from source drawing/photo. Exact mating origin/pin1 unknown.');pcb.append(key)
   for i in range(count):
    key='atom-'+side+'-pin-'+str(i);a.add(key,box(.64,.64,3.6,x=x,y=-24+i*2.54,z=20.74),'component','#acb5a9',['photo-9'if isnb else'photo-5'],material=dict(metalness=.8,roughness=.3),notes='Visible male pin appearance only; no Atom Lite/S3/S3R GPIO mapping, host attachment or connected cable.');pcb.append(key)
  a.grove('grove-port-a',[1.0,30,23.0],rotation=(-math.pi/2,0,0),photo=10 if isnb else 3)
  # Radio socket, kept separate from detached antenna. The module's logical
  # connector description is not used to invent an unseen center contact.
  tip=34.35 if isnb else 35.3;q=axis_cyl(3.1,tip-29.5,(-6.7,29.5,23.3)).cut(axis_cyl(1.8,1,(-6.7,tip-.8,23.3)));a.add('radio-sma-visible-barrel',q,'component','#b29c4f',['photo-'+str(p['front']),'photo-10'if isnb else'photo-3'],material=dict(metalness=.8,roughness=.3),notes='Photographed radio barrel with bounded open mouth; supplier part, SMA/RP-SMA polarity, hidden center contact and mating unverified.');pcb+=['radio-sma-visible-barrel']
  for i in range(5):
   key='radio-sma-visible-ridge-'+str(i);q=axis_cyl(3.24,.24,(-6.7,30.1+i*.7,23.3)).cut(axis_cyl(3.05,.3,(-6.7,30.07+i*.7,23.3)));a.add(key,q,'component','#b29c4f',['photo-'+str(p['front'])],material=dict(metalness=.8,roughness=.3));pcb.append(key)
  q=box(17,5.7,6.2,y=-27.1,z=10.0).cut(box(15.2,6,3.5,y=-27.6,z=11.6));a.add('rs485-onboard-male-header',q,'component','#e9973a',['photo-8'if isnb else'photo-7','official-docs'],notes='Source-visible onboard HT3.96-4P male connector only; loose mating plug not mounted or claimed modeled. Hidden depth, pin1 and physical fit unknown.');pcb+=['rs485-onboard-male-header']
  for i,x in enumerate([-5.94,-1.98,1.98,5.94]):
   key='rs485-visible-contact-'+str(i);a.add(key,axis_cyl(.65,3.9,(x,-29.8,13.1)),'component','#bda54b',['photo-8'if isnb else'photo-7'],material=dict(metalness=.8,roughness=.3));pcb.append(key)
  # Independently drawn source DIN clip: real keyhole and internal open bay.
  clip=cq.Workplane('XY').polyline([[-9,10],[-9,29],[-4.8,34.3],[4.8,34.3],[9,29],[9,10]]).close().extrude(2.5);clip=clip.cut(box(11.5,13,3,y=18,z=-.1,r=1.0)).cut(cyl(3.0,3,y=28,z=-.1)).cut(box(2.6,5.5,3,y=30,z=-.1,r=1.2));a.add('din-upper-clip',clip,'shell',gray,['dimension-source-0','photo-'+str(p['back'])],notes='Target-source DIN/keyhole outline bounded from drawing/photo, with literal open bay and keyhole. Spring/latch/tooling/rail fit unknown; clip depth2.5 estimated.');back+=['din-upper-clip']
  finger=[[-5.0,28.0],[-3.3,28.0],[-3.6,26.5],[-3.4,25.0],[-2.2,23.5],[-2.0,20.0],[-2.8,18.9],[-4.0,19.1],[-4.5,20.6],[-4.6,23.5],[-5.2,25.8]]
  for side,sign in[('left',1),('right',-1)]:
   key='din-visible-spring-finger-'+side;q=cq.Workplane('XY').polyline([[x*sign,y]for x,y in finger]).close().extrude(1.25);a.add(key,q,'shell',gray,['dimension-source-0','photo-'+str(p['back'])],notes='Only source-visible curved fork/finger outline on the back clip. Shape/depth1.25 estimated from linked drawing and target photo; no spring material, hidden mechanism, latch force or actuation claim.');back.append(key)
  for x in[-8,8]:
   key='din-visible-lower-tab-'+str(x);a.add(key,box(1.3,3.5,1.7,x=x,y=-25,z=.1,r=.4),'shell',gray,['dimension-source-0','photo-'+str(p['back'])],notes='Two photographed lower buckle tabs; approximate visible envelope, hidden spring/fixing unknown.');back.append(key)
  q=box(22.5,4.0,2.5,y=-28,z=0,r=1).cut(box(16.2,1.5,3,y=-28,z=-.1,r=.5)).cut(cyl(1.5,3,y=-29.5,z=-.1));a.add('din-lower-latch',q,'shell',gray,['photo-'+str(p['back']),'dimension-source-0'],notes='Bounded source-visible lower rail buckle opening. No independent consumable accessory or mechanical latch simulation.');back+=['din-lower-latch'];head(a,'rear-center-head',0,-14,2.55,p['back'],r=1.3);back+=['rear-center-head']
  # Visible left-side SIM access is real geometry; no fabricated USB-C socket.
  if isnb:
   a.add('sim-visible-slot',box(.4,13,1.7,x=-10.6,y=8,z=17.6),'component','#171e18',['photo-4','photo-5','official-docs'],notes='Source-visible micro-SIM side access interior only. Hidden cage/card not dimensioned, no card insertion or modem behavior.');pcb+=['sim-visible-slot']
  groups=[group('top-cover',front,[0,0,22],['photo-'+str(p['front']),'dimension-source-0'],'Target raised cover and source paper; no bundled Atom controller.'),group('base-and-din',back,[0,0,-14],['photo-'+str(p['back']),'dimension-source-0'],'Target bounded base/DIN appearance, hidden rail fit unknown.'),group('pcb-and-visible-ports',pcb+a.pcbExtras,[0,0,9],['photo-'+str(p['front']),'official-docs'],'Source-visible board face and ports; unknown opposite board retained, local electrical mapping disabled.'),add_antenna(a,108 if isnb else 195,10 if isnb else 8.5,1)]
 e=a.finish(groups);path=a.out/'model.json';m=json.load(open(path));m['modelCompleteness']=dict(status='partial',manufacturerCAD=s=='U108',sourceVisibleAppearance='target photos and linked drawings; PCB photo planes do not prove component heights/routing',unknown='Hidden mechanics/contacts/board revisions/manufacturing fit and all guest functions',unmodeledIncludedResources=['Loose HT3.96-4P mating plug']if s.startswith('A')else[])
 if s!='U108':m['provenance'].update(cadStatus='No exact-SKU CAD/PCB layout located in checked sources. Independent bounded target drawing/photo geometry, not manufacturer CAD or a sibling shell.',sourceLicense='Project-authored estimated geometry; source drawings/photos not relicensed as project MIT.');m['sourceTransform']=None;m['sourceReconstruction']=dict(manufacturerCAD=False,basis='Official linked target drawing and exact-SKU photos',hiddenWallMm=1.2 if s!='U220'else None,manufacturingFit='unknown')
 if s=='U108':m['modelCompleteness']['unmodeledVisibleFeatures']=['Fine knurl tooth profile on metal seat; exact count/profile unknown','Source-photo M5 glyph direction differs from untouched native CAD/drawing'];
 if s=='U220':m['interfaces']=[dict(type='microSD',sourceIds=['official-docs','photo-2'],defaultImageMiB=64,defaultFormat='FAT32',guestTransport='not implemented')]
 if s.startswith('A'):
  m['manufacturerModuleDimensions']=dict(zip(['width','height','depth'],p['officialDimensions']),unit='mm',sourceId='official-docs');m['dimensions']=dict(width=68.0,height=108 if s=='A106-V21'else 195,depth=28.715,unit='mm',scope='inspection-layout',basis='calculated',method='Actual assembled model envelope including detached functional antenna, not manufacturer physical dimensions');m['displayExtentScope']='Module plus separate included functional antenna in chosen detached inspection layout; not manufacturer overall dimensions or a verified attached/mating pose.';m['presentation']['bodySizeMm']=[68,195 if s=='A152-EU868'else 108,28.715];m['modelCompleteness']['includedAntenna']='bounded nominal length/photo silhouette; hinge/profile/radiator/contacts/mating unknown'
 # Explicit per-plan scope metadata never changes geometry or other SKUs.
 if 'scopeCompleteness'in p:m['modelCompleteness'].update(p['scopeCompleteness']);m['completeness']=m['modelCompleteness'];m['omittedComponents']=p['omittedFunctionalComponents']
 write(path,m);e['modelSha256']=hashlib.sha256(path.read_bytes()).hexdigest();return e

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('id',choices=IDS+['all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--write-evidence',action='store_true');args=p.parse_args()
 for id in IDS if args.id=='all'else[args.id]:
  e=build(id,args.output/id)
  if args.write_evidence:write(ROOT/'docs/platform/evidence'/id/'verification.json',e)
  print(id,e['geometrySha256'])
if __name__=='__main__':main()
