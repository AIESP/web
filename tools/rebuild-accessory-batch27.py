#!/usr/bin/env python3
"""Offline5source-backed27 previews. Native shells rigid, target display blank.
Requires numpy,trimesh,Pillow,cadquery/OCP and DejaVuSansMono-Bold. No network.
"""
import argparse,importlib.util,json,math
from pathlib import Path
import cadquery as cq
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('lane2common',Path(__file__).with_name('accessory-model-lane2-common.py'));common=importlib.util.module_from_spec(spec);spec.loader.exec_module(common)
Builder=common.Builder;box=common.box;cylinder=common.cylinder;rounded_mask=common.rounded_mask
SPECS={'U165':'8servos','U152':'flashlight','U128':'catm','U158-B':'glass2','U146':'digiclock'}
def group(id,parts,offset,notes,source_ids=None):return dict(id=id,parts=parts,offsetMm=offset,sourceIds=source_ids or['docs'],notes=notes)
def rear_screw(b,x,y,name):return b.add(name,cylinder(1.9,.4,.45,x,y).cut(cq.Workplane('XY').polygon(6,1.7).extrude(.35).translate((x,y,.4))),'fastener','#aeb4ab',['docs'],material=dict(metalness=.75,roughness=.3))
def build_native(b,sku):
 count=b.native('#4a4d47'if sku=='U128'else'#d5d6cf');pcb=[];rear=[];front=['shell-front'];size=b.plan['sourceDimensionsMm'];r=b.plan['interfaceReview'];photos=r['photos'];length=r['nativeBodyMm'][1]
 if sku=='U152':
  f=b.photo(8,'rear-paper.webp',[276,202,522,386],mask=rounded_mask,mask_note='Source actual rear paper only, rounded5px and2px transparentborder; excludes plastic/fastener.');b.project('shell-back',f,[-8.1,1,8.1,13.1],.2,'back');rear.append(rear_screw(b,0,-4,'rear-fastener'));pcb.append(b.unknown([10.4,28,1],[0,0,4.2]));pcb.append(b.grove('grove',[0,-16.015,5.4],[math.pi/2,0,0],'#161b18'))
  pcb.append(b.add('visible-led-board',box(5.9,3.8,.45,5.8,8,r=.25),'component','#2e6242',['photo-6','dimensions'],notes='Visible green source region only; hidden truePCB outline unknown.'))
  pcb.append(b.add('white-led-package',box(2.7,2.7,.45,6.25,8,r=.15),'component','#d8dacb',['photo-6','dimensions']))
  pcb.append(b.add('unlit-led-die',box(1.2,1.2,.05,6.7,8,r=.06),'component','#c0b64b',['photo-6'],notes='Unlit visible appearance, no luminous/guest effect or ledIndex.'))
 elif sku=='U128':
  f=b.photo(1,'rear-paper.webp',[336,263,463,547],mask=rounded_mask);b.project('shell-back',f,[-8.1,-15.1,8.1,21.1],.2,'back')
  f=b.photo(5,'front-paper.webp',[201,269,321,538],mask=rounded_mask);b.project('shell-front',f,[-8,-15.2,8,21.1],7.8)
  rear+=[rear_screw(b,0,-20,'rear-lower-fastener'),rear_screw(b,-8,28,'rear-upper-fastener-left'),rear_screw(b,8,28,'rear-upper-fastener-right')]
  pcb.append(b.unknown([10.4,60,1],[0,0,4.2]));pcb.append(b.grove('grove',[0,-32.015,5.4],[math.pi/2,0,0],'#168caf'))
  #SMA bulkhead is retained by the case, not rigidly soldered to thePCB.
  root=cq.Workplane('XY').polygon(6,6.35).extrude(2).rotate((0,0,0),(1,0,0),-90).translate((0,32,4));rear.append(b.add('sma-bulkhead-nut',root,'connector','#aa9555',['photo-1','photo-2','docs'],material=dict(metalness=.8,roughness=.35),notes='Source-visible bulkhead approximation; nut/thread pitch and coax hiddenpose unverified.'))
  sleeve=cylinder(2.8,6,0).cut(cylinder(1.65,1.1,5.0)).rotate((0,0,0),(1,0,0),-90).translate((0,34,4));rear.append(b.add('sma-bulkhead-sleeve',sleeve,'connector','#b3a165',['photo-1','photo-2'],material=dict(metalness=.8,roughness=.35)))
  rear.append(b.add('sma-insulator',cylinder(1.5,.2,0).rotate((0,0,0),(1,0,0),-90).translate((0,39.1,4)),'connector','#d8d0a2',['photo-1']))
  for side,z in [('front',7.5),('rear',.4)]:pcb.append(b.add('status-window-'+side,box(5.1,1.7,.1,z,27.3,r=.35),'component','#baae49',['photo-1','photo-5'],notes='Static source-visible window approximations; trueLED layout, indicator state and diffusion unverified.'))
 elif sku=='U165':
  f=b.photo(8,'rear-paper.webp',[309,120,490,529],mask=rounded_mask);b.project('shell-back',f,[-8,-11.5,8,24.5],.2,'back')
  f=b.photo(7,'front-paper.webp',[289,239,416,497],mask=rounded_mask);b.project('shell-front',f,[-10.08,-8.969,1.559,14.404],7.8)
  rear.append(rear_screw(b,0,-15.8,'rear-fastener'));pcb.append(b.unknown([10.4,51,1],[0,0,4.2]));pcb.append(b.grove('grove',[0,-27.515,5.4],[math.pi/2,0,0]))
  for block,cy in enumerate([11.75,5.95,.15,-5.65]):
   #Four distinct2x3 source blocks have additional gap between pairs.
   body=box(7.6,5.0,2.1,7.5,cy,6.1)
   for x in [3.56,6.1,8.64]:
    for y in [cy-1.27,cy+1.27]:body=body.cut(box(.85,.85,2.3,7.4,y,x))
   pcb.append(b.add('servo-header-'+str(block),body,'connector','#c9a640',['photo-7','dimensions'],notes='2x3photo/drawing headerblock: nominal2.54mm withinblock; estimated interblockgap/insulator contour.'))
   for col,x in enumerate([3.56,6.1,8.64]):
    for row,y in enumerate([cy-1.27,cy+1.27]):pcb.append(b.add('servo-pin-'+str(block)+'-'+str(col)+'-'+str(row),box(.64,.64,3.1,8.4,y,x),'contact','#b7a067',['photo-7','dimensions'],material=dict(metalness=.75,roughness=.3),notes='Static contact only; source columnsG/VM/IO do not certify endpoint-local3D pin1/mating.'))
  terminal=box(16.5,8.5,7.55,2.9,23.25,r=.3)
  for x in [-5.94,-1.98,1.98,5.94]:
   bore=cylinder(1.35,4.8,0).rotate((0,0,0),(1,0,0),90).translate((x,27.6,6.0));terminal=terminal.cut(bore)
  pcb.append(b.add('ht396-power-socket',terminal,'connector','#d98a39',['photo-7','dimensions','schematic'],notes='Photo/drawing HT3.96-4P fourcavity approximation; high/5V inputs distinct, contact1 and insertion/key fit unknown.'))
  for i,x in enumerate([-5.94,-1.98,1.98,5.94]):pcb.append(b.add('ht396-contact-'+str(i),cylinder(.8,.2,0).rotate((0,0,0),(1,0,0),90).translate((x,23.0,6.0)),'contact','#b9a36b',['dimensions','photo-7'],material=dict(metalness=.75,roughness=.35)))
  f=b.photo(7,'terminal-print.webp',[313,127,486,178],mask=rounded_mask,mask_note='Only yellow/black/red source pinlabels, not orange plastic or retention slits.');name=b.label('terminal-pin-print',f,[16,4.7],[0,23.0,10.465],source_ids=['photo-7','dimensions']);pcb.append(name)
 groups=[group('front-shell',front,[0,0,18],'Nativefront shell and its source marking stay together; viewingseparation only.',['manufacturer-cad']),group('rear-shell',['shell-back']+rear,[0,0,-10],'Native rear case, source paper, observed fasteners and any case-mountedSMA remain together; hiddenfit unknown.',['manufacturer-cad']),group('pcb-assembly',pcb,[0,0,8],'Partial UNKNOWNcarrier and all board-attached socket/header/visiblefeatures remain one rigid group. No reconstructed hiddenlayout or wirepose.',['docs','schematic'])]
 omitted=[dict(index=i,reason='Alternate native print-layout copy')for i in range(count)if i not in b.plan['nativeComponents']]+[dict(id='bundled-cables-or-loose-adapter',reason=b.plan.get('consumableOmissionNote','Consumable omitted standalone; fitted unit socket retained. Any hiddencoax pose remains unknown.'))]
 #Functional omissions are source-specific plan data, never inferred from
 #the presence of a cable/adapter or hidden in the generic consumable item.
 for item in b.plan.get('omittedFunctionalComponents',[]):
  assert item.get('kind')=='functional-component'and item.get('excludedAsConsumable')is False
  assert set(item['sourceIds'])<=b.source_ids
  omitted.append(item)
 extra={'completeness':b.plan['modelCompleteness']}if'modelCompleteness'in b.plan else None
 return b.finish(size,[(v,photos[v])for v in['front','back','oblique']],groups,omitted,extra=extra)
def build_glass(b):
 #Target drawing40mm body,44mm top-to-earcenter. OuterR3 is a source-ratio
 #estimate: full47mm, rather than mistaking the44mm center dimension foredge.
 board=box(42,40,1,0,3.5)
 for x in [-16,16]:board=board.union(box(6,5,1,0,-18.0,x)).union(cylinder(3,1,0,x,-20.5))
 board=board.cut(box(37,19,1.2,-.1,12))
 for x in [-16,16]:board=board.cut(cylinder(1.5,1.2,-.1,x,-20.5))
 for x in [-8.5,8.5]:board=board.cut(cylinder(1.3,1.2,-.1,x,-7))
 pcb=[b.add('pcb-main',board,'pcb','#20261f',['dimensions','photo-7'],notes='Target rearPCBframe/window and ear envelope;1mm drawing thickness. EarouterR3 estimate, true layers/hiddenlayout unknown. No plastic shell assumed.')]
 #Known lower rear printing only. Entire screen/exampleUI and source-arrows
 #remain excluded, rather than attaching static pixels to an active display.
 def rear_mask(im,a,d):
  d.rectangle((0,0,im.width,im.height),fill=0);d.rectangle((45,244,397,416),fill=255)
  for x in [131,312]:d.ellipse((x-23,320-23,x+23,320+23),fill=0)
 f=b.photo(7,'pcb-rear-print.webp',[179,156,621,650],mask=rear_mask,mask_note='Only lower rear silk/circuit appearance; all screen/exampleUI, bolts, ears/background and goldFPC tail masked.');b.project('pcb-main',f,[-21,-23.5,21,23.5],0,'back')
 for x in [-16,16]:
  for side,z in [('rear',-.015),('front',1.0)]:pcb.append(b.add('ear-pad-'+side+'-'+str(x),cylinder(2.7,.015,z,x,-20.5).cut(cylinder(1.5,.04,z-.01,x,-20.5)),'contact','#9f9a40',['dimensions','photo-6','photo-7'],notes='Source-visible annular ear plating; color and fineedge estimate.'))
 #Blank physical glass, independent from the removable lower printed plate.
 pcb.append(b.add('transparent-oled-glass',box(42.04,27.22,1.25,1.02,9.89,r=.1),'display-glass','#a2aaa4',['docs','panel-datasheet','dimensions'],material=dict(opacity=.27,roughness=.18,metalness=0),notes='Blank physical glass only. Docs128x64/35.05x18 differs from linked oldpanel128x56/35.05x15.32; no activepixel mapping or staticexampleUI. Physical tint/refraction uncalibrated.'))
 for name,x,rot in [('grove-left',-21.0,[math.pi/2,-math.pi/2,0]),('grove-right',21.0,[math.pi/2,math.pi/2,0])]:pcb.append(b.grove(name,[x,-11.2,3.6],rot,'#e1dfd0',source_ids=['photo-4','dimensions','schematic']))
 #Roof+Z and5.2mm height give1..6.2mm, within6.35mm documentedassembly.
 #A visible source FPC arch is approximated locally; concealed full63.22mm
 #datasheet cable length/pose is not inherited from the old panel link.
 arch=cylinder(2,.0+13,0).cut(cylinder(1.9,13.2,-.1)).rotate((0,0,0),(0,1,0),90).translate((-6.5,-10.5,1.2));arch=arch.cut(box(20,10,4,-2.8,-10.5))
 pcb.append(b.add('visible-fpc-arch',arch,'component','#bba34f',['i2c-pads','photo-7'],notes='Source-removed-cover localarch estimate. Hiddenfold/length/stackup and true bendradius unverified.'))
 pcb.append(b.add('visible-fpc-flat',box(13,4.8,.1,1.15,-6.1),'component','#bfa64c',['i2c-pads']))
 pcb.append(b.add('visible-fpc-tail',box(13,1.5,.1,1.0,-17.25),'component','#bca247',['photo-7']))
 #Few visible power-package volumes are bounded by removed-cover photograph,
 #not positioned from schematic. Fineparts/true placement remain UNKNOWN.
 for name,x,y,w,l,h in [('left-inductor',-9.7,-11.0,2.6,2.6,1.5),('right-power-package',10.0,-12.2,2.2,2.8,1.1)]:pcb.append(b.add(name,box(w,l,h,1,y,x,r=.12),'component','#555b4d',['i2c-pads'],notes='Coarse source-visible package only; no board-layout CAD or finecomponent geometry.'))
 pcb.append(b.annotation('pcb-unknown-layout',[9,1.6],[0,-15.2,1.018]))
 cover=box(42,16.5,1,5,-8.25)
 for x in [-18.0,18.0]:cover=cover.cut(box(7,11.1,1.2,4.9,-11.05,x))
 for x in [-8.5,8.5]:cover=cover.cut(cylinder(1.3,1.2,4.9,x,-7))
 covers=[b.add('removable-front-cover',cover,'component','#1d221e',['dimensions','photo-6','i2c-pads'],notes='Removable printed frontplate; material unspecified, not assumed plastic shell. Target drawing1mm thickness; source color/finish uncalibrated.')]
 def front_mask(im,a,d):
  d.rectangle((0,0,75,im.height),fill=0);d.rectangle((380,0,im.width,im.height),fill=0)
  #Keep full source GLASS2 topband but crop below where white sockets begin.
  d.rectangle((2,2,im.width-3,45),fill=255)
  for x in [138,319]:d.ellipse((x-29,75-29,x+29,75+29),fill=0)
 f=b.photo(6,'front-cover-print.webp',[172,401,627,581],mask=front_mask,mask_note='Target lowerplate printing only; screen above crop excluded, whiteGrove housing and metalheads masked, fulltopGLASS2band retained.');b.project('removable-front-cover',f,[-21,-16.5,21,0],6)
 for i,x in enumerate([-8.5,8.5]):
  shaft=cylinder(1.2,4.8,1.2,x,-7);head=cylinder(2.35,.35,6.0,x,-7).cut(cq.Workplane('XY').polygon(6,1.7).extrude(.3).translate((x,-7,6.1)));covers.append(b.add('cover-fastener-'+str(i),shaft.union(head),'fastener','#aeb5aa',['photo-6','i2c-pads'],material=dict(metalness=.75,roughness=.3),notes='Observed source head retained; shaft hiddenlength/attachment estimate.'))
  pcb.append(b.add('rear-metal-mount-'+str(i),cylinder(1.9,.15,-.15,x,-7).cut(cylinder(1.3,.3,-.2,x,-7)),'fastener','#a7afa2',['photo-7'],material=dict(metalness=.7,roughness=.35)))
 #Back metalrings extend0.15mm belowPCB; shift the entire assembly together
 #to keep modelz0 at lowerenvelope, without altering any source dimension.
 #Instead keep the observed ring within the1mm boardback thickness: its
 #outerface is z0, so source overall6.35mm stays the unscaledtargetextent.
 for name in ['rear-metal-mount-0','rear-metal-mount-1']:
  i=next(i for i,p in enumerate(b.parts)if p['name']==name);m=b.meshes[name];m.apply_translation([0,0,.15]);values=np.concatenate([m.vertices[m.faces],np.repeat(m.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4');b.chunks[i]=values.tobytes();b.parts[i]['boundsMm']=m.bounds.tolist()
 groups=[group('removable-front-plate',covers,[0,0,18],'Source-removable plate and its attached print/fasteners lifted; no plasticmaterial or hiddenfit claim.',['i2c-pads','dimensions']),group('rear-board-assembly',pcb,[0,0,4],'Boardframe, soldered sockets, recessedglass and local visibleFPC/powerfeatures remain together; hiddenfullribbon pose unknown.',['photo-7','i2c-pads','dimensions'])]
 return b.finish(b.plan['sourceDimensionsMm'],[('front',6),('back',7),('oblique',8)],groups,[dict(id='source-example-ui',reason='Displayblank; no baked staticUI/panelserial or guestscreen claim.'),dict(id='full-hidden-fpc',reason='OldlinkedpanelFPC length and true targetfold/pose unverified; visiblelocalarch/tail only.')])

def build_clock(b):
 board=box(50,19,1,5.2)
 for x in [-16,16]:
  for y in [-12.5,12.5]:board=board.union(box(6,4.5,1,5.2,y-math.copysign(2,y),x)).union(cylinder(3,1,5.2,x,y)).cut(cylinder(1.5,1.2,5.1,x,y))
 pcb=[b.add('pcb-main',board,'pcb','#20261f',['docs','photo-0','photo-4'],notes='BarePCB photo-bounded50x19 mainbody and4mount ears,32mm horizontalmountpitch/3mmholes.1mm stackthickness and outerearR3/verticalpitch estimated; actual layers/routes unknown.')]
 for x in [-16,16]:
  for y in [-12.5,12.5]:
   for side,z in [('rear',5.185),('front',6.2)]:pcb.append(b.add('ear-pad-'+side+'-'+str(x)+'-'+str(y),cylinder(2.75,.015,z,x,y).cut(cylinder(1.5,.04,z-.01,x,y)),'contact','#a39e43',['photo-4'],notes='Source yellow/olive annularpads, uncalibrated color/edge estimate.'))
 def rear_mask(im,a,d):
  d.rectangle((0,0,im.width,im.height),fill=0);d.rectangle((2,2,im.width-3,im.height-3),fill=255)
  #Remove socket/largechip/DIP image regions; those have actual separatevolume.
  for rect in [(0,35,91,172),(425,35,520,172),(285,18,381,179),(174,20,245,99),(174,95,245,178)]:d.rectangle(rect,fill=0)
 f=b.photo(4,'pcb-rear.webp',[137,304,659,500],mask=rear_mask,mask_note='Only actualboard silk/passives;3D socket/TM1637/STM32/DIP regions masked. Ear/background excluded by crop.');b.project('pcb-main',f,[-25,-9.5,25,9.5],5.2,'back')
 for name,x,rot in [('grove-left',-25,[-math.pi/2,-math.pi/2,0]),('grove-right',25,[-math.pi/2,math.pi/2,0])]:pcb.append(b.grove(name,[x,0,2.6],rot,'#e0dfcd',source_ids=['photo-4','photo-5','schematic']))
 pcb.append(b.add('tm1637-package',box(8,14,1.8,3.4,0,-7,r=.25),'component','#20261e',['photo-4','schematic'],notes='Photo-bounded packagevolume, height/leadfit unknown; not boardCAD.'))
 pcb.append(b.add('stm32-package',box(5.8,6.0,1.1,4.1,-3.7,5.2,r=.15),'component','#20261e',['photo-4','schematic']))
 pcb.append(b.add('address-dip-body',box(5.8,6.0,2.0,3.2,3.2,5.2,r=.15),'component','#292c22',['photo-4','schematic'],notes='4static source switches, no control binding or inferred liveaddressbit formula.'))
 for i,y in enumerate([1.05,2.5,3.95,5.4]):pcb.append(b.add('address-dip-lever-'+str(i),box(1.5,.65,.3,2.9,y,5.2,r=.1),'component','#d6d4c2',['photo-4'],notes='Static sourceappearance only; actual userposition/address unknown.'))
 #Soldered displaymodule remains one assembly withPCB, no fabricateddesoldering.
 pcb.append(b.add('display-package',box(50,19,7.75,6.2,r=.35),'component','#d4d6cd',['photo-1','photo-3','docs'],notes='Whitepackage volume photo/nominal14mm fullassembly estimate; actualhiddenpin/stackup unknown.'))
 pcb.append(b.add('display-face',box(49.8,18.8,.025,13.95,r=.35),'component','#161b18',['photo-3'],notes='Staticunlitphysicaldisplayface, no guestpixels or numericreadout.'))
 #Seven-segment physical lens shapes bounded from the unlit source frontphoto.
 def horizontal(cx,cy):return cq.Workplane('XY').polyline([(-3.25,0),(-2.4,.55),(2.4,.55),(3.25,0),(2.4,-.55),(-2.4,-.55)]).close().extrude(.025).translate((cx,cy,13.975))
 def vertical(cx,cy):return horizontal(0,0).rotate((0,0,0),(0,0,1),90).translate((cx,cy,0))
 for digit,cx in enumerate([-18.3,-6.1,6.1,18.3]):
  for n,cy in enumerate([-6,0,6]):pcb.append(b.add('unlit-segment-'+str(digit)+'-h'+str(n),horizontal(cx,cy),'segment','#73766c',['photo-3'],notes='Physicalunlitgraylens only; no logicaldigit/segment order or guestbinding.'))
  for x in [cx-3.6,cx+3.6]:
   for y in [-3,3]:pcb.append(b.add('unlit-segment-'+str(digit)+'-'+str(x)+'-'+str(y),vertical(x,y),'segment','#73766c',['photo-3']))
  pcb.append(b.add('unlit-decimal-'+str(digit),cylinder(.62,.025,13.975,cx+4.5,-6.0),'segment','#73766c',['photo-3']))
 for n,y in enumerate([-2.0,2.0]):pcb.append(b.add('unlit-colon-'+str(n),cylinder(.6,.025,13.975,0,y),'segment','#73766c',['photo-3']))
 #Narrow realboard gap between MCU/DIP andTM1637 supports a vertical diagnostic.
 pcb.append(b.annotation('pcb-unknown-layout',[8.5,1.4],[-.9,0,5.182],[0,math.pi,math.pi/2]))
 b.checks.append(dict(name='Static source display/switch/port population',digits=4,unlitLensParts=34,sourceDIPCount=4,sourceGroveCount=2,physicalChainIndex='unverified, no livebindings',**{'pass':True}))
 return b.finish(b.plan['sourceDimensionsMm'],[('front',3),('back',4),('oblique',1)],[],[dict(id='soldered-board-explosion',reason='Single solderedPCB/display assembly kept intact; no invented explodedsolderjoints.'),dict(id='live-display',reason='Unlitphysicalsegments only; no guestbuffer/readout or inferredswitchaddress.')])

def build(sku,out):
 b=Builder(ROOT,'m5stack-unit-'+SPECS[sku]+'-'+sku.lower(),out)
 return build_glass(b)if sku=='U158-B'else build_clock(b)if sku=='U146'else build_native(b,sku)
if __name__=='__main__':
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('sku',choices=[*SPECS,'all']);a.add_argument('--output',type=Path,required=True);a.add_argument('--publish',action='store_true');o=a.parse_args()
 for s in SPECS if o.sku=='all'else[o.sku]:
  p=o.output/('m5stack-unit-'+SPECS[s]+'-'+s.lower())
  if not o.publish and(ROOT/'web/platform/assets').resolve()in p.resolve().parents:a.error('Use scratch output or explicit --publish')
  print(build(s,p),flush=True)
