#!/usr/bin/env python3
"""Five exact-SKU source-backed visual previews; offline, no guest behavior.

Requires numpy, trimesh, Pillow, cadquery/OCP and DejaVuSansMono-Bold.
Native source pieces receive only the recorded rigid mm transform.
"""
import argparse,importlib.util,math
from pathlib import Path
import cadquery as cq
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('lane2common',Path(__file__).with_name('accessory-model-lane2-common.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
Builder=c.Builder;box=c.box;cylinder=c.cylinder
SPECS={'U133-V11':'kmeter-iso','U193':'puzzle','U188':'rollercan','U189':'timerpwr','U161':'extencoder'}
def group(id,parts,offset,notes):return dict(id=id,parts=parts,offsetMm=offset,sourceIds=['docs','manufacturer-cad'],notes=notes)
def screw(b,name,x,y,z=.3,r=1.8,color='#aab0a4'):
 a=cylinder(r,.35,z,x,y).cut(cq.Workplane('XY').polygon(6,1.6).extrude(.25).translate((x,y,z-.01)))
 return b.add(name,a,'fastener',color,['docs'],material=dict(metalness=.75,roughness=.35),notes='Visible source head estimate; hidden shaft/thread not invented.')
def native_groups(b,count,pcb,rear=None,front=None):
 groups=[group('front-shell',['shell-front']+(front or[]),[0,0,24],'Native upper case and source print stay together; viewing separation, hidden fit unknown.'),group('rear-shell',['shell-back']+(rear or[]),[0,0,-12],'Native rear case, marking and observed head stay together.'),group('board-assembly',pcb,[0,0,9],'Partial UNKNOWN carrier and fitted board-attached sockets/components remain rigid; true layout/stackup unknown.')]
 r=b.plan['interfaceReview'];return b.finish(b.plan['sourceDimensionsMm'],list(r['photos'].items()),groups,[dict(index=i,reason='Alternate native print-layout copy, or loose interconnect not part of default assembled unit')for i in range(count)if i not in b.plan['nativeComponents']])
def kmeter(b):
 n=b.native();rear=[screw(b,'rear-fastener',0,-16)];pcb=[]
 #The exact-target front photograph has continuous printed paper across
 #the lower ends of native Ksocket cutouts. Keep the observed paperbridge,
 #without adding a guessed plastic landing or altering manufacturer CAD.
 f=b.photo(4,'front-paper.webp',[276,253,519,467],mask=c.rounded_mask);front=[b.label('front-paper-bridge',f,[22,19.374],[0,2.287,7.805],source_ids=['photo-4','manufacturer-cad'],notes='Source continuous paper spans lower native Ksocket cutouts. Independent thin paper only; backing plastic/support and source CAD/photo revision difference unresolved. Photo scale/pose bounded estimate, not a manufactured landing.')]
 f=b.photo(7,'rear-paper.webp',[309,126,496,521],mask=c.rounded_mask);b.project('shell-back',f,[-8.1,-10.8,8.1,23.4],.2,'back')
 board=box(10.4,52,1,3.7).cut(cylinder(2.6,1.2,3.6,0,-16));pcb.append(b.add('pcb-main',board,'pcb','#386144',['photo-8','docs'],notes='Partial UNKNOWN carrier; central opening independently visible on exact target naked-board photo8. Not complete outline/layers/layout.'))
 pcb.append(b.annotation('pcb-unknown-layout',[9.5,2.2],[0,0,4.71]));pcb.append(b.annotation('pcb-unknown-rear',[9.5,2.2],[0,0,3.69],[0,math.pi,0]))
 pcb.append(b.grove('grove',[0,-28.015,5.4],[math.pi/2,0,0]))
 #Target K-type socket extends above the8mm shell to drawing9.5mm.
 a=box(16,14,8.1,1.4,21,r=.25)
 for x in [-4.5,4.5]:a=a.cut(box(2.2,9,2.1,5.2,25,x))
 pcb.append(b.add('thermocouple-socket',a,'connector','#d9e0cc',['photo-4','photo-8','dimensions'],notes='PCC-SMP-K coarse source-bounded housing, two open end cavities. Fine latch/key/shield/insertion depths unknown.'))
 for i,x in enumerate([-4.5,4.5]):pcb.append(b.add('thermocouple-contact-'+str(i),box(1.4,.2,1.1,5.7,21,x),'contact','#b7aa67',['photo-8'],material=dict(metalness=.7,roughness=.35)))
 pcb.append(b.add('thermocouple-retaining-strip',box(16,.75,.18,9.32,25.4),'contact','#c6a589',['photo-8'],notes='Visible source metal strip estimate; electrically isolated from Grove host ground per circuit, no pin-pose claim.'))
 f=b.photo(4,'thermocouple-marking.webp',[310,153,476,242],mask=c.rounded_mask);pcb.append(b.label('thermocouple-source-marking',f,[14,7.4],[0,20.5,9.515],notes='Actual target source K/CH+/AL- marking; independent ink surface, estimated housing landing.'))
 return native_groups(b,n,pcb,rear,front)
def puzzle(b):
 n=b.native();pcb=[b.unknown([22.4,22.4,1],[0,0,10.0],offset=[0,0],label_size=[12,2.2])];rear=[]
 front=[b.add('frosted-diffuser-film',box(23.6,23.6,.08,14.97,r=.25),'component','#e8e9df',['photo-1','photo-6','dimensions'],material=dict(opacity=.94,roughness=.8),notes='Actual target photograph has continuous frostedfront over native pixelholder. Film .08mm/opacity are bounded optical appearance estimates, not manufacturerfilm CAD or calibrated light diffusion.')]
 #Two underside mouths, not outward edge Grove mouths. Back photograph4
 #shows both complete cavities and their outward key/roof directions.
 pcb.append(b.grove('grove-in',[0,-7.4,2.5],[0,math.pi,math.pi],'#dddacb',source_ids=['photo-4','dimensions','schematic']))
 pcb.append(b.grove('grove-out',[0,7.4,2.5],[0,math.pi,0],'#dddacb',source_ids=['photo-4','dimensions','schematic']))
 for row in range(8):
  for col in range(8):pcb.append(b.add('unlit-led-'+str(row)+'-'+str(col),box(1.3,1.3,.65,10.5,-10.5+3*row,-10.5+3*col,r=.08),'component','#c8c9b6',['docs','dimensions','schematic'],notes='Static physical WS2812E-1313 estimate below native diffuser; no LEDindex/logical mapping or luminous state.'))
 #Photo4 shows continuous printed paper/arrow across the native central
 #screwopening. Preserve that observed paperbridge, not guessed plastic.
 f=b.photo(4,'rear-center-print.webp',[331,324,467,479],mask=c.rounded_mask);rear.append(b.label('rear-center-paper-bridge',f,[8.2,9.2],[0,0,.195],[0,math.pi,0],source_ids=['photo-4','manufacturer-cad'],notes='Continuous observed source paper over native centralopening; no inferred plastic landing, hidden fastener or manufactured backing.'))
 for x in [-8,8]:
  for y in [-8,8]:rear.append(screw(b,'rear-fastener-'+str(x)+'-'+str(y),x,y,.2,1.2,'#242822'))
 b.checks.append(dict(name='Source population',staticUnlitPackages=64,logicalLEDindices=0,sourceIO2='passive continuation',**{'pass':True}))
 return native_groups(b,n,pcb,rear,front)
def extencoder(b):
 n=b.native();rear=[screw(b,'rear-fastener',0,-4)];pcb=[b.unknown([10.4,28,1],[0,0,4.2],label_size=[9.5,2.2])]
 f=b.photo(6,'rear-paper.webp',[266,191,525,386],mask=c.rounded_mask);b.project('shell-back',f,[-8.1,1,8.1,13.2],.2,'back')
 pcb.append(b.grove('grove',[0,-16.015,5.4],[math.pi/2,0,0]))
 a=box(12.7,7.8,7.4,3.3,12.1,r=.2)
 for x in [-5.08,-2.54,0,2.54,5.08]:a=a.cut(box(1.55,5.4,2.8,5.1,15,x))
 pcb.append(b.add('encoder-five-pin-socket',a,'connector','#3d9966',['photo-3','photo-7','dimensions'],notes='Source green VH2.54-5P fitted socket approximation;5separate open cavities. Local contact1/keyfit unresolved; not a Grove or integrated knob.'))
 for i,x in enumerate([-5.08,-2.54,0,2.54,5.08]):pcb.append(b.add('encoder-contact-'+str(i),box(.65,.2,.65,6.1,12.5,x),'contact','#c2aa68',['photo-7'],material=dict(metalness=.75,roughness=.3)))
 f=b.photo(5,'encoder-pin-marking.webp',[294,163,511,295],mask=c.rounded_mask);pcb.append(b.label('encoder-header-print',f,[12.0,7.3],[0,12.1,10.715],notes='Target G/5V/Z/B/A andI2C source printing on fittedheader; frontview reversal retained, no endpoint-local pin1 certification.'))
 return native_groups(b,n,pcb,rear)
def timerpwr(b):
 #PartialUNKNOWNcarrier stops behind the fittedGrove rearwall. The prior
 #unmeasured35mm rectangle intruded into the openmouth; no fakePCBcutout.
 n=b.native();rear=[screw(b,'rear-fastener',0,-8)];pcb=[b.unknown([10.4,32,1],[0,1,5.1],offset=[0,-7],label_size=[9.5,2.2])]
 def mask(im,a,d):
  d.rectangle((0,0,im.width,im.height),fill=0);d.rectangle((2,2,im.width-3,33),fill=255);d.rectangle((2,200,im.width-3,im.height-3),fill=255)
 f=b.photo(1,'front-paper.webp',[295,166,506,446],mask=mask,mask_note='Only top TimerPWR title and lower button legend; entire example OLED UI and glass excluded.');b.project('shell-front',f,[-8.75,-3.8,8.75,19.4],10.8)
 f=b.photo(8,'rear-paper.webp',[278,190,522,440],mask=c.rounded_mask);rear.append(b.label('rear-paper-bridge',f,[20.2,20.8],[0,6.6,.195],[0,math.pi,0],source_ids=['photo-8','manufacturer-cad'],notes='Source continuous rear paper covers native PCBinspection cutouts; no invented plastic backing/landing. Nativefront/back sourcecutouts retained unchanged.'))
 pcb.append(b.grove('grove-power-output',[0,-20.015,5.3],[math.pi/2,0,0]))
 pcb.append(b.add('blank-oled-glass',box(13.2,10.2,.25,8.1,10,r=.2),'display-glass','#121c28',['dimensions','photo-1'],material=dict(roughness=.23),notes='Unlit physical blue-black OLED glass behind native aperture; no baked UI/framebuffer or 2Dscreenbinding.'))
 #USB-C is a charge-only physical socket. Its opening is not a black cap.
 a=box(9,2.5,3.3,3.0,18.75,4.6,r=.65).cut(box(7.6,3,2.15,3.55,19.5,4.6,r=.55));pcb.append(b.add('usb-charge-shell',a,'connector','#adb1aa',['photo-7','dimensions'],material=dict(metalness=.8,roughness=.3),notes='Coarse drawing9mm/source end socket; USB electrical contacts/hiddendepth unverified, no USBdata role.'))
 pcb.append(b.add('usb-charge-tongue',box(6.0,1.3,.5,4.2,18.7,4.6),'connector','#282c24',['photo-7']))
 a=box(3.5,3.0,3.5,3.0,18.5,-6,r=.15).cut(box(2.5,2.5,2.3,3.55,19.25,-6));pcb.append(b.add('battery-two-pin-socket',a,'connector','#dadbce',['photo-7','dimensions'],notes='1.25mm2P3.7V battery connector, open insertion cavity; not5VUSB output. Pin1/polarity localpose unverified.'))
 for i,x in enumerate([-6.625,-5.375]):pcb.append(b.add('battery-contact-'+str(i),box(.35,.2,.45,4.25,18.1,x),'contact','#b8a46b',['photo-7'],material=dict(metalness=.7,roughness=.35)))
 f=b.photo(7,'usb-charge-marking.webp',[245,319,402,375],mask=c.rounded_mask);front=[b.label('usb-charge-source-print',f,[9,3.2],[4.6,19.953,8.5],[-math.pi/2,0,math.pi],source_ids=['photo-7'],notes='Actual sourceUSB print above charge cavity; sourceendview mirror toworld+Y recorded, .005mm from nativeendplanarface.')]
 f=b.photo(7,'battery-polarity-marking.webp',[435,319,539,375],mask=c.rounded_mask);front.append(b.label('battery-polarity-source-print',f,[6,3.2],[-6,19.953,8.5],[-math.pi/2,0,math.pi],source_ids=['photo-7'],notes='Actual source-/+marking; electricalsource polarity retained, no certifiedlocal3D contact1.'))
 return native_groups(b,n,pcb,rear,front)
def roller(b):
 ms=trimesh.load(b.source/'source.stl').split(only_watertight=False);mat=np.array(b.plan['sourceTransform']['matrixRows']);mapping=[('base-shell',0,'shell','#242823'),('motor-mount-shell',2,'shell','#242823'),('rotor-cover',7,'shell','#242823'),('rotor-light-guide',4,'component','#d5d8cc'),('base-light-window',9,'component','#d5d8cc')]
 for name,i,role,color in mapping:
  m=ms[i].copy();m.apply_transform(mat);b.add(name,m,role,color,['manufacturer-cad'],'manufacturer-cad',sourceComponent=i);v=np.frombuffer(b.chunks[-1],dtype='<f4').reshape(-1,6)[:,:3];error=float(abs(v-m.vertices[m.faces].reshape(-1,3)).max());b.checks.append(dict(name=name+' native fidelity',sourceComponent=i,errorMm=error,toleranceMm=.005,**{'pass':error<=.005}))
 #Motor dimensions are independently given by target779drawing. Preserve
 #the native40mm assemblyheight rather than stretching to currentdocs41.
 motor=cylinder(20.5,14.8,15.2).cut(cylinder(3,15.0,15.1)).cut(cylinder(20.6,.6,20).cut(cylinder(20.15,.8,19.9)));stator=['motor-mount-shell',b.add('motor-outer-body',motor,'component','#20251f',['dimensions-3','docs','photo-7'],notes='D3504 motorØ41/14.8mm housing,17.3includingboss from officialtargetdrawing. Sourcephoto circumferentialjoint z20..20.6/depth.35 estimate; stator/magnets/shaft/wires unknown.')]
 stator.append(b.add('motor-lower-boss',cylinder(8,2.5,12.7).cut(cylinder(3,2.7,12.6)),'component','#353b31',['dimensions-3'],notes='DrawingØ16 boss,2.5mm extension; retainedbehind native mount, no hiddenbearing/stator detail.'))
 topheads=[]
 for x in [-7.071,7.071]:
  for y in [-7.071,7.071]:
   a=cylinder(2.2,.8,38.9,x,y).cut(cq.Workplane('XY').polygon(6,2.8).extrude(.55).translate((x,y,39.25)))
   topheads.append(b.add('rotor-visible-head-'+str(x)+'-'+str(y),a,'fastener','#b6bdb5',['photo-1','manufacturer-cad'],material=dict(metalness=.8,roughness=.3),notes='Four sourceU188photo1 visible recessedheads at exactnativecounterborecenters±7.071; head/depth estimates, hiddenfastenershaft/threadunknown.'))
 main=[b.unknown([12,26,1],[0,0,5.8],offset=[0,7],label_size=[10,2.2])];main.append(b.grove('grove-main',[-20.015,0,5.2],[math.pi/2,-math.pi/2,0],source_ids=['photo-9','schematic','dimensions']))
 #Exactnativephase: component4 occupiesX+ (source0LEDarrow/photo1whitearc).
 #The actualGrovebay isX−. No solid is filtered out to make a cavity pass.
 #Opticalmaterial/path remainsinferred; no emission/buttoninput declared.
 slip=[b.add('slip-pcb-unknown',box(8,12,.7,34.1,0,-12.3),'pcb','#405d49',['docs','schematic-1'],notes='Partial UNKNOWN carrier at true nativeX−Grovebay; actualoutline/stackup and hiddenharness absent.')]
 slip.append(b.annotation('slip-pcb-unknown-label',[8.5,1.5],[-10.1,0,34.81],[0,0,math.pi/2]));slip.append(b.annotation('slip-pcb-unknown-rear',[8.5,1.5],[-10.1,0,34.09],[0,math.pi,math.pi/2]));slip.append(b.grove('grove-slip-ring',[-20.015,0,35.3],[math.pi/2,-math.pi/2,0],source_ids=['photo-7','schematic-1','dimensions']))
 main.append(b.add('blank-oled-glass',box(13,10,.2,.28,r=.2),'display-glass','#111c2b',['photo-4','dimensions'],material=dict(roughness=.22),notes='Unlit internalSPI OLED lens in actual native base aperture; no sourceUI/guestframebuffer.'))
 #Two XT30(2+2) coaxial CAN/power receptacles at the native base mouth.
 for k,z in enumerate([2.9,8.8]):
  a=box(14.4,5.0,5.4,z-2.7,-17.5,r=.3)
  for x in [0.3,5.3]:a=a.cut(cylinder(1.55,4.2,0).rotate((0,0,0),(1,0,0),90).translate((x,-16.0,z)))
  for x in [-5.2,-3.2]:a=a.cut(box(.75,4.2,1.1,z-.55,-18,x))
  main.append(b.add('can-xt30-socket-'+str(k),a,'connector','#1b211b',['photo-7','dimensions'],notes='Source two stacked XT30(2+2)PW-M: separatepower2 andCAN2contacts. Approximate keyedhousing/cavity, localpin1/keying/insertion notcertified.'))
  for i,x in enumerate([.3,5.3]):
   pin=cylinder(.95,.5,0).rotate((0,0,0),(1,0,0),90).translate((x,-16.4,z));main.append(b.add('can-power-contact-'+str(k)+'-'+str(i),pin,'contact','#bba15d',['photo-7'],material=dict(metalness=.8,roughness=.3)))
  for i,x in enumerate([-5.2,-3.2]):main.append(b.add('can-signal-contact-'+str(k)+'-'+str(i),box(.4,.2,.6,z-.3,-16.5,x),'contact','#b6a66a',['photo-7']))
 #Observed five-pinHC1.25debug socket; no functionalbus endpoint added.
 a=box(8.2,2.7,3.2,3.5,18.65,r=.15)
 for x in [-2.5,-1.25,0,1.25,2.5]:a=a.cut(box(.6,2.1,1.3,4.45,19.2,x))
 main.append(b.add('swd-five-pin-socket',a,'connector','#dfdfcd',['photo-8','schematic'],notes='WhiteHC1.25-5P debugVDD/GND/SWCLK/SWDIO/SWO, not thirdGrove/5Vpower. Source axis/localcontact1 unknown.'))
 for i,x in enumerate([-2.5,-1.25,0,1.25,2.5]):main.append(b.add('swd-contact-'+str(i),box(.35,.2,.5,4.8,18.3,x),'contact','#b4a265',['photo-8']))
 rear=[]
 for x in [-10.3,10.3]:
  for y in [-7.25,7.25]:rear.append(screw(b,'base-fastener-'+str(x)+'-'+str(y),x,y,.23,1.6))
 f=b.photo(4,'base-i2c-print.webp',quad=[569,349,569,461,646,452,644,343],pixels=(77,112),mask=c.rounded_mask);rear.append(b.label('base-i2c-marking',f,[6.4,9.4],[-14,0,.195],[0,math.pi,0],source_ids=['photo-4'],notes='Source perspectivequad of physicalI2C marking only; actual nativebase plane z.2, .005mm ink separation. Uncalibrated camera.'))
 f=b.photo(4,'base-can-print.webp',quad=[367,520,365,630,532,634,532,512],pixels=(167,114),mask=c.rounded_mask);rear.append(b.label('base-can-marking',f,[14.0,9.0],[0,-14,.195],[0,math.pi,0],source_ids=['photo-4'],notes='Actualtarget6–16V/CAN physicalmarking, not liveUI. Nativebackplane support/corner fit checked separately.'))
 groups=[group('rotor-cover',['rotor-cover','rotor-light-guide']+topheads,[0,0,34],'Exact native topcover/lightguide referenceangle; sourcevisibleheads estimated, opticalmaterial/path inferred, staticunlit.'),group('slip-board',slip,[-24,0,18],'View-only lateralclearance exposes bothUNKNOWNfaces, topGrove/carrier stayrigid; no mechanicalteardown/hiddenharnessclaim.'),group('main-board',main,[0,0,-26],'Maincarrier/OLED/ordinaryGrove/CAN/debugsockets stay one estimated boardassembly; hiddenwires not modeled.'),group('base-shell',['base-shell','base-light-window']+rear,[0,0,-54],'Native base/sourcewindow/paper/visiblefasteners stay together.')]
 return b.finish(b.plan['sourceDimensionsMm'],list(b.plan['interfaceReview']['photos'].items()),groups,[dict(index=i,reason='Alternate native print-layout copy')for i in range(len(ms))if i not in b.plan['nativeComponents']])
def build(sku,out):
 b=Builder(ROOT,'m5stack-unit-'+SPECS[sku]+'-'+sku.lower(),out);return {'U133-V11':kmeter,'U193':puzzle,'U188':roller,'U189':timerpwr,'U161':extencoder}[sku](b)
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('sku',choices=[*SPECS,'all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--publish',action='store_true');o=p.parse_args()
 for s in SPECS if o.sku=='all'else[o.sku]:
  out=o.output/('m5stack-unit-'+SPECS[s]+'-'+s.lower())
  if not o.publish and(ROOT/'web/platform/assets').resolve()in out.resolve().parents:p.error('Use scratch output or explicit --publish')
  print(build(s,out),flush=True)
