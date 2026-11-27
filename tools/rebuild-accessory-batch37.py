#!/usr/bin/env python3
"""Offline source-backed U182/U198/U055-B/U067/A100 bounded visual models.

Native meshes receive only the recorded rigid transform. Three HAT cases use
exact-target 2D drawing outlines or separately declared photo estimates, never
claim manufacturer 3D CAD or mechanical fit. No guest controls or cable anchors.
"""
import argparse,importlib.util,math,json
from pathlib import Path
import cadquery as cq
import numpy as np
import trimesh
from shapely.geometry import Polygon
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('lane2common',Path(__file__).with_name('accessory-model-lane2-common.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
Builder=c.Builder;box=c.box;cylinder=c.cylinder
SPECS={'U182':('unit','roller485'),'U198':('unit','step16'),'U055-B':('hat','speaker2'),'U067':('hat','rs485'),'A100':('hat','cback-driver')}
def ident(s):return 'm5stack-'+SPECS[s][0]+'-'+SPECS[s][1]+'-'+s.lower()
def group(id,parts,offset,notes):return dict(id=id,parts=parts,offsetMm=offset,sourceIds=['docs','dimensions'],notes=notes)
def screw(b,name,x,y,z=.2,r=1.8):
 a=cylinder(r,.35,z,x,y).cut(cq.Workplane('XY').polygon(6,1.6).extrude(.25).translate((x,y,z-.01)))
 return b.add(name,a,'fastener','#a7afa7',['docs'],material=dict(metalness=.75,roughness=.35),notes='Only exact-target visible head approximated; hidden shaft/thread unknown.')
def finish(b,groups,omitted=None):return b.finish(b.plan['sourceDimensionsMm'],list(b.plan['interfaceReview']['photos'].items()),groups,omitted or[],extra=dict(completeness=b.plan['modelCompleteness'],**({'includedMechanicalAssemblyResources':b.plan['includedMechanicalAssemblyResources']}if'includedMechanicalAssemblyResources'in b.plan else{})))
def terminal(b,name,center,rotation=None,source='dimensions',color='#e78527'):
 #Local socket mouth +Y, four 3.96mm circular cavities and recessed contacts.
 a=box(16.8,6.2,6.2,-3.1,r=.15)
 for x in [-5.94,-1.98,1.98,5.94]:a=a.cut(cylinder(1.45,4.5).rotate((0,0,0),(1,0,0),-90).translate((x,-.5,0)))
 m=c.mesh(a)
 if rotation:m.apply_transform(trimesh.transformations.euler_matrix(*rotation))
 m.apply_translation(center);parts=[b.add(name,m,'connector',color,[source],notes='Target HT3.96-4P approximation: four independent open cavities, pitch3.96mm; housing/depth/key and localpin1 unverified.')]
 for i,x in enumerate([-5.94,-1.98,1.98,5.94]):
  m=c.mesh(cylinder(.65,.4).rotate((0,0,0),(1,0,0),-90).translate((x,-.35,0)))
  if rotation:m.apply_transform(trimesh.transformations.euler_matrix(*rotation))
  m.apply_translation(center);parts.append(b.add(name+'-contact-'+str(i),m,'contact','#bca264',[source],material=dict(metalness=.8,roughness=.3)))
 return parts
def roller(b):
 ms=trimesh.load(b.source/'source.stl').split(only_watertight=False);mat=np.array(b.plan['sourceTransform']['matrixRows'])
 for name,i,role,color in [('base-shell',0,'shell','#838782'),('motor-mount-shell',2,'shell','#838782'),('rotor-cover',7,'shell','#838782'),('rotor-light-guide',4,'component','#d5d8cc'),('base-light-window',9,'component','#d5d8cc')]:
  m=ms[i].copy();m.apply_transform(mat);b.add(name,m,role,color,['manufacturer-cad'],'manufacturer-cad',sourceComponent=i);v=np.frombuffer(b.chunks[-1],dtype='<f4').reshape(-1,6)[:,:3];error=float(abs(v-m.vertices[m.faces].reshape(-1,3)).max());b.checks.append(dict(name=name+' native fidelity',sourceComponent=i,errorMm=error,toleranceMm=.005,**{'pass':error<=.005}))
 motor=cylinder(20.5,14.8,15.2).cut(cylinder(3,15,15.1)).cut(cylinder(20.6,.6,20).cut(cylinder(20.15,.8,19.9)))
 b.add('motor-outer-body',motor,'component','#20251f',['dimensions-3','photo-7'],notes='Target motorD3504 Ø41/14.8mm body,17.3includingboss. Circumferentialjoint estimatedfromphoto; stator/magnets/shaft/wires unknown.')
 b.add('motor-lower-boss',cylinder(8,2.5,12.7).cut(cylinder(3,2.7,12.6)),'component','#353b31',['dimensions-3'],notes='Targetdrawing Ø16/2.5mm boss; hidden bearing/stator not reconstructed.')
 topheads=[]
 for x in [-7.071,7.071]:
  for y in [-7.071,7.071]:
   a=cylinder(2.2,.8,38.9,x,y).cut(cq.Workplane('XY').polygon(6,2.8).extrude(.55).translate((x,y,39.25)))
   topheads.append(b.add('rotor-visible-head-'+str(x)+'-'+str(y),a,'fastener','#b6bdb5',['photo-9','manufacturer-cad'],material=dict(metalness=.8,roughness=.3),notes='Four sourcevisible recessedmetalheads at nativecounterborecenters±7.071; head/profile/depth estimated, hiddenfastenershaft/threadunknown.'))
 main=[b.unknown([12,26,1],[0,0,5.8],offset=[0,7],label_size=[10,2.2]),b.grove('grove-main',[-20.015,0,5.2],[math.pi/2,-math.pi/2,0],source_ids=['photo-8','schematic','dimensions'])]
 main+=terminal(b,'pwr485-terminal',[0,-17.3,5.5],[0,0,math.pi],source='photo-7')
 main.append(b.add('blank-oled-glass',box(13,10,.2,.28,r=.2),'display-glass','#111c2b',['photo-10','dimensions'],material=dict(roughness=.22),notes='Unlit physicalOLED glass, no sourceUI/guestframebuffer.'))
 a=box(8.2,2.7,3.2,3.5,18.65,r=.15)
 for x in [-2.5,-1.25,0,1.25,2.5]:a=a.cut(box(.6,2.1,1.3,4.45,19.2,x))
 main.append(b.add('swd-five-pin-socket',a,'connector','#dfdfcd',['photo-8','schematic'],notes='Observed5P SWDdebugsocket, notthirdGrove; exactpinpose unverified.'))
 for i,x in enumerate([-2.5,-1.25,0,1.25,2.5]):main.append(b.add('swd-contact-'+str(i),box(.35,.2,.5,4.8,18.3,x),'contact','#b4a265',['photo-8']))
 #Nativecomponent4 matches the source topLEDwindow/lightguide atX+.
 #The actual native Grovebay is X−. Photos show other rotorangles, not a
 #license to overlap this exact solid lightguide with a fictitious X+ Grove.
 slip=[b.add('slip-pcb-unknown',box(8,12,.7,34.1,0,-12.3),'pcb','#405d49',['docs','schematic-1'],notes='Partial UNKNOWN carrier at nativeX−Grovebay, trueoutline/stackup and fullharnessroute unknown.'),b.annotation('slip-pcb-unknown-label',[8.5,1.5],[-10.1,0,34.81],[0,0,math.pi/2]),b.annotation('slip-pcb-unknown-rear',[8.5,1.5],[-10.1,0,34.09],[0,math.pi,math.pi/2]),b.grove('grove-slip-ring',[-20.015,0,35.3],[math.pi/2,-math.pi/2,0],source_ids=['photo-8','schematic-1','dimensions'])]
 rear=[screw(b,'base-fastener-'+str(x)+'-'+str(y),x,y,.23,1.6)for x in [-10.3,10.3]for y in [-7.25,7.25]]
 f=b.photo(10,'base-i2c-print.webp',[540,344,627,461],mask=c.rounded_mask);rear.append(b.label('base-i2c-marking',f,[6.0,8.2],[-14,0,.195],[0,math.pi,0],source_ids=['photo-10'],notes='Unchanged target rear I2C print on nativebackplane; uncalibrated source pixels/scale.'))
 f=b.photo(10,'base-pwr485-print.webp',[302,515,497,625],mask=c.rounded_mask);rear.append(b.label('base-pwr485-marking',f,[13.7,7.7],[0,-14,.195],[0,math.pi,0],source_ids=['photo-10'],notes='Target G/6–16V/A/B/PWR485 sourceprint; electricalorder not certifiedlocal3D pin1.'))
 return finish(b,[group('rotor-cover',['rotor-cover','rotor-light-guide']+topheads,[0,0,34],'Nativeangle/scale unchanged; nativeobservedLEDwindow and recessedheads together, noemission/inputbinding; view-only separation.'),group('slip-board',slip,[-24,0,18],'View-only lateralclearance exposes bothUNKNOWNfaces; carrier/Grove stayrigid, no claimedmechanicaldisassembly orharnessroute.'),group('main-board',main,[0,0,-26],'Estimated boardassembly rigid; no inferred hidden wires.'),group('base-shell',['base-shell','base-light-window']+rear,[0,0,-54],'Nativebase and observed print/heads together.')],[dict(index=i,reason='Alternate native print-layout duplicate')for i in range(len(ms))if i not in b.plan['nativeComponents']])
def step16(b):
 ms=trimesh.load(b.source/'source.stl').split(only_watertight=False);mat=np.array(b.plan['sourceTransform']['matrixRows'])
 for name,i,role,color in [('shell-back',7,'shell','#e2e2da'),('shell-front',0,'shell','#e2e2da'),('step-knob',4,'component','#e5e5dc'),('edge-insert',2,'component','#cbd1be')]:
  m=ms[i].copy();m.apply_transform(mat);b.add(name,m,role,color,['manufacturer-cad'],'manufacturer-cad',sourceComponent=i);v=np.frombuffer(b.chunks[-1],dtype='<f4').reshape(-1,6)[:,:3];error=float(abs(v-m.vertices[m.faces].reshape(-1,3)).max());b.checks.append(dict(name=name+' native fidelity',errorMm=error,toleranceMm=.005,**{'pass':error<=.005}))
 board=box(20,16,1,3.7,7).union(box(10.4,15,1,3.7,-8.5));pcb=[b.add('pcb-main',board,'pcb','#405d49',['docs'],notes='Partial Tcarrier avoids actual shellbores, trueoutline/layers/layout unknown; no invented PCBholes.'),b.annotation('pcb-unknown-front',[9.5,2.1],[0,0,4.71]),b.annotation('pcb-unknown-rear',[9.5,2.1],[0,0,3.69],[0,math.pi,0]),b.grove('grove',[0,-16.015,5.3],[math.pi/2,0,0])]
 #Actual upper-left aperture; blank backing and physical unlit lenses only.
 pcb.append(b.add('unlit-segment-backing',box(7.3,10.3,.35,5.1,7,-6.3,r=.25),'component','#252c24',['photo-0','dimensions'],notes='Source single7segment display behind nativeaperture; boundedphysicalpackage, no baked numeral/UI.'))
 for i,(x,y,w,l)in enumerate([(-6.3,10.7,3.3,.55),(-6.3,7,3.3,.55),(-6.3,3.3,3.3,.55),(-8.2,8.85,.55,2.7),(-4.4,8.85,.55,2.7),(-8.2,5.15,.55,2.7),(-4.4,5.15,.55,2.7)]):pcb.append(b.add('unlit-segment-'+str(i),box(w,l,.12,5.45,y,x,r=.12),'component','#7d8175',['photo-0'],notes='Static unlitlens arrangement estimatedfromsource, no segmentstatebinding.'))
 f=b.photo(4,'rear-paper.webp',[392,348,800,650],mask=c.rounded_mask);rear=[b.label('rear-source-paper-bridge',f,[19.8,14.3],[0,8.15,.195],[0,math.pi,0],source_ids=['photo-4','manufacturer-cad'],notes='Source continuous printedpaper spans nativeupperinspectionopening. Independent paperplane only; no invented plasticlanding or hiddenbacking. SourceCAD/photo revisiondifference unresolved.'),screw(b,'rear-fastener',0,-4,.2,1.8)]
 return finish(b,[group('knob',['step-knob'],[0,0,38],'Native fixed16positionknob, no encoderId/input.'),group('front-shell',['shell-front','edge-insert'],[0,0,24],'Exact nativefront and source edgeinsert; material/function ofguide estimated.'),group('board-assembly',pcb,[0,0,8],'Partial carrier/sockets/unlitdisplay rigid.'),group('rear-shell',['shell-back']+rear,[0,0,-12],'Native back with physicalpaper andhead.')],[dict(index=i,reason='Duplicate print-layout copy')for i in range(len(ms))if i not in b.plan['nativeComponents']])
def profile_solid(points,h,z=0):
 clean=[]
 for p in points:
  if not clean or math.dist(p,clean[-1])>1e-5:clean.append(tuple(p))
 if math.dist(clean[0],clean[-1])<=1e-5:clean.pop()
 return cq.Workplane('XY').polyline(clean).close().extrude(h).translate((0,0,z))
def hat_case(b):
 p=b.plan['drawingProfile'];points=p['outlineMm'];poly=Polygon(points);inside=poly.buffer(-1.0,join_style=2);assert inside.is_valid and inside.geom_type=='Polygon'
 outer=profile_solid(points,6.85);back=outer.cut(profile_solid(list(inside.exterior.coords)[:-1],6.0,1.0));front=profile_solid(points,6.85,6.85).cut(profile_solid(list(inside.exterior.coords)[:-1],6.0,6.7))
 cy=p['headerCentralNotchYmm'];notch=box(21,4,4.1,-.01,cy-.5);back=back.cut(notch)
 return back,front,cy
def hat_pins(b,cy,tip):
 ps=[b.add('hat-header-insulator',box(20.32,2,2.7,.6,cy+.8),'connector','#252a25',['dimensions','docs'],notes='Source8Pright-angleheader, body and bentlength estimates; physicalpin1 unverified.')]
 turn=cy+2.3
 for i in range(8):
  x=(i-3.5)*2.54;a=box(.64,turn-tip,.64,1.48,(turn+tip)/2,x).union(box(.64,.64,3.9,1.5,turn,x));ps.append(b.add('hat-pin-'+str(i),a,'contact','#b6b9b2',['dimensions','schematic'],material=dict(metalness=.8,roughness=.3),notes='2.54mmpitch/.64square and fulltarget tipdatum; bend/hiddenjointestimated, no localnet certification.'))
 return ps
def hats(b,speaker):
 back,front,cy=hat_case(b);p=b.plan['drawingProfile'];tip=p['maleTipYmm'];pcb=hat_pins(b,cy,tip);rear=[];frontparts=['shell-front'];fast_y=.637 if speaker else-4.36
 #Casing holes/post positions estimated independently from target photos.
 for x in [-8.5,8.5]:back=back.cut(cylinder(.95,1.2,-.1,x,fast_y));front=front.union(cylinder(2.4,8.4,4.3,x,fast_y));rear.append(screw(b,'rear-fastener-'+str(x),x,fast_y,.0,1.9))
 if speaker:
  for d in b.plan['grilleMeasurement']['vectorCircles']:
   x,y=d['centerMm'];front=front.cut(cylinder(d['radiusMm'],1.3,12.6,x,y))
  backing=box(19,14,.3,12.2,.637)
  for x in [-8.5,8.5]:backing=backing.cut(cylinder(2.5,.5,12.1,x,.637))
  frontparts.append(b.add('acoustic-backing',backing,'component','#242b25',['photo-5','dimensions'],notes='Only observed darkacousticbacking appearance below grille; capsule/internalwires unknown. Whiteholefloors nearheads retained by estimatedcaseposts.'))
  board=box(20,4,1,4.4,cy+2.6).union(box(10.4,12,1,4.4,cy+10.1));color='#a42e35'
  f=b.photo(7,'rear-spk2-print.webp',[284,260,502,449],mask=c.rounded_mask);rear.append(b.label('rear-spk2-source-print',f,[12.4,10.7],[0,1.1,-.005],[0,math.pi,0],source_ids=['photo-7'],notes='Actual SPK2/MAX98357 print, separatepaper; crop omitsheads/pins/case.'))
 else:
  #Terminal occupies actual top bay; front cut exposes its open end.
  top=p['derivedHeightMm']/2;front=front.cut(box(17.2,5,7,5.3,top-1.2));back=back.cut(box(17.2,5,3,5.2,top-1.2));pcb+=terminal(b,'rs485-terminal',[0,top-3.1,8.5],source='photo-4')
  board=box(20,4,1,4.4,cy+2.6).union(box(10.4,21,1,4.4,0)).union(box(20,5,1,4.4,top-4.1));color='#405d49'
  f=b.photo(2,'front-rs485-print.webp',[99,304,319,495],mask=c.rounded_mask);frontparts.append(b.label('front-rs485-source-print',f,[20.0,17.4],[0,-4.2,13.705],source_ids=['photo-2'],notes='SourceRS485/AOZ1282CI/DC12→5V print, no coin orterminalface included.'))
  f=b.photo(2,'terminal-net-print.webp',[109,268,316,310],mask=c.rounded_mask);frontparts.append(b.label('terminal-source-net-print',f,[19.8,4],[0,6.6,13.705],source_ids=['photo-2'],notes='SourceB/A/12V/G print, physicalpin1 notcertified.'))
  f=b.photo(1,'rear-logo.webp',[321,312,481,442],mask=c.rounded_mask);rear.append(b.label('rear-source-logo',f,[11.8,9.6],[0,1.8,-.005],[0,math.pi,0],source_ids=['photo-1'],notes='SourceM5logo only; no fakeprintedwhite rectangle orfasteners.'))
 pcb+=[b.add('pcb-main',board,'pcb',color,['docs','photo-0']if speaker else['docs'],notes='Partial carrier, sourceSPK2visiblePCBred; trueoutline/stackup/hiddenlayout UNKNOWN. No inferredpostholes.'),b.annotation('pcb-unknown-front',[9.5,2.1],[0,2,5.41]),b.annotation('pcb-unknown-rear',[9.5,2.1],[0,2,4.39],[0,math.pi,0])]
 b.add('shell-back',back,'shell','#dedfd7',['dimensions'],'drawing-profile-reconstruction',notes='Exact-target source2Douterprofile, independently measured fulltip/bodydatums. Walls/split/posts are boundedestimates, no manufacturer3DCAD.')
 b.add('shell-front',front,'shell','#dedfd7',['dimensions'],'drawing-profile-reconstruction',notes='Exacttarget2Doutline; depth13.7fromdrawing, hollowwall/splitestimated. Grilleholes sourced individually forSPK2.')
 return finish(b,[group('front-shell',frontparts,[0,0,23],'Front case/sourcepaper/acousticappearance stayrigid.'),group('board-assembly',pcb,[0,0,8],'Partial carrier/right-angle8P and fittedterminal remainoneassembly, hiddenjoints unknown.'),group('rear-shell',['shell-back']+rear,[0,0,-12],'Backcase/observedheads/print together.')])
def cback(b):
 #Photo0 separates the loose LEGO connector from the bare Lhook. Photo3
 #shows the optional piece fitted without a Stick host, all small bores empty.
 #The earlier single3mm sheet wrongly merged both and lost the raised bar.
 frame=box(23.74,33.8,3,12.2,7.66,r=2.4).cut(box(21.2,27,4,11.9,6))
 frame=frame.union(box(23.74,4,3,12.2,-10.5,r=.8)).union(box(6,9,3,12.2,-15,r=1.2))
 frame=frame.cut(cylinder(1.25,4,12,0,-17.8))
 for x in [-8,8]:frame=frame.cut(cylinder(2.45,4,12,x,-11.44))
 hook=box(23.74,8,21,0,20.56,r=2.0).cut(box(20.74,7,18,1.5,19.56)).cut(box(20.74,3,15,1.5,16.56))
 frame=frame.union(hook);b.add('cback-frame',frame,'shell','#787c77',['dimensions','photo-0','photo-1','photo-3'],'drawing-photo-reconstruction',notes='Own bare Lhook/short lowerlip/central receiver estimate fromphoto0, separate from included LEGO connector. Hidden joining interface, receiver length and wall depth uncertain ±0.8mm, not manufacturer3DCAD/fit. Optional Stick host and its mounting screws are not installed in this selected no-host state.')
 lego=box(23.74,12.45,1.1,15.2,-14.675,r=1.4)
 lego=lego.union(box(23.74,7.4,2.6,16.3,-11.44,r=3.4))
 for x in [-8,8]:
  lego=lego.union(cylinder(3.7,3.2,16.3,x,-11.44)).union(cylinder(2.51,1.1,15.2,x,-22.05))
  lego=lego.cut(cylinder(2.45,5,15,x,-11.44)).cut(cylinder(2.85,.85,18.75,x,-11.44))
  lego=lego.cut(cylinder(1.25,2,15,x,-22.05)).cut(cylinder(1.8,.35,16.02,x,-22.05))
 lego=lego.cut(cylinder(1.25,2,15,0,-17.8))
 b.add('included-lego-compatible-connector',lego,'shell','#787c77',['dimensions','photo-0','photo-1','photo-3'],'drawing-photo-reconstruction',notes='Included detachable mechanical LEGO-compatible connector shown fitted inphoto3, separately inphoto0. Actual16mm transverse/10.6mm longitudinal hole pitch andØ4.9 bores from targetPDF; raised crossbar/two annular bosses/central step/lower ring ears are own visible photo estimates. Depth/hidden joining surfaces ±0.8mm and mating not verified. Necessary assembly resource, no standalone SKU; no mounting screws added from host-installed context.')
 pcb=[b.add('pcb-main',box(20.6,24.8,1,14,6),'pcb','#20231f',['photo-1','schematic'],notes='Sourcevisible blackpartialPCB patch and boundedflat thickness; trueoutline/layers/frontlayout unknown.')]
 def mask(im,a,d):
  d.rectangle((0,0,im.width,94),fill=0);d.rectangle((180,190,im.width,im.height),fill=0)
 f=b.photo(1,'pcb-rear-source.webp',[444,352,754,675],mask=mask,mask_note='8metalhatlegs at top94px and entire separateMCUpackage/tallleadregion bottomright masked; sourcePCBsilk/passives only, not projectedonto shell.');b.project('pcb-main',f,[-10.2,-5.45,10.2,16.6],14,'back')
 pcb.append(b.annotation('pcb-unknown-front',[10,2],[0,-4.8,15.015]))
 pcb.append(b.add('visible-mcu-package',box(4.4,6.5,1.2,12.8,-1.2,-6),'component','#242823',['photo-1','schematic'],notes='Observedbackface MCUpackage, boundedvisiblepackage/leads only; not inferredhiddenlayout.'))
 for side in [-1,1]:
  for i in range(10):pcb.append(b.add('mcu-lead-'+str(side)+'-'+str(i),box(.75,.25,.2,13.1,-4.125+i*.65,-6+side*2.45),'contact','#aaada4',['photo-1'],material=dict(metalness=.65,roughness=.4)))
 pcb += [b.grove('port-a',[11.87,10.2,17.6],[math.pi/2,math.pi/2,0],source_ids=['photo-3','schematic']),b.grove('port-b',[11.87,-.5,17.6],[math.pi/2,math.pi/2,0],'#252925',source_ids=['photo-3','schematic'])]
 for n,cy in enumerate([12.2,1.5]):
  a=box(4.8,8,5.8,15,cy,.7).union(box(9.5,8,.6,15,cy,-5.35)).union(box(9.5,8,.5,17.5,cy,-5.35))
  for dy in [-3.7,3.7,-1.27,1.27]:a=a.union(box(9.5,.5,5.8,15,cy+dy,-5.35))
  pcb.append(b.add('servo-header-'+str(n),a,'connector','#252925',['photo-3','dimensions'],notes='Side-facing2x3 maleheader, openupperroof pertargetfrontphoto; 2Zx3Y, axis−X, not6verticalpins. Dimensions/pin1 unknown estimate.'))
  for row in range(3):
   for z in [16.2,19.0]:pcb.append(b.add('servo-pin-'+str(n)+'-'+str(row)+'-'+str(z),box(9,.64,.64,z-.32,cy+(row-1)*2.54,-5.8),'contact','#b9bcb2',['photo-3','dimensions'],material=dict(metalness=.8,roughness=.3)))
 pcb.append(b.add('hat-header-insulator',box(20.32,2.4,2.5,4.1,17),'connector','#242823',['photo-1','dimensions'],notes='Rearrecessed 8Prightangleheader, no localpin1 certification.'))
 for i in range(8):
  x=(i-3.5)*2.54;a=box(.64,6.5,.64,4.68,14.25,x).union(box(.64,.64,9.7,5,17.5,x));pcb.append(b.add('hat-pin-'+str(i),a,'contact','#b4b7ae',['photo-1','dimensions'],material=dict(metalness=.8,roughness=.3)))
 f=b.photo(1,'rear-cback-print.webp',[439,319,758,382],mask=c.rounded_mask);rear=[b.label('rear-cback-source-print',f,[20.5,4.05],[0,20.0,-.005],[0,math.pi,0],source_ids=['photo-1'],notes='Actual CBACKDRIVERlabel onsource hookrearplane; separatepaper, no createdplasticlanding.')]
 f=b.photo(3,'servo-battery-warning.webp',[303,175,493,235],mask=c.rounded_mask);rear.append(b.label('servo-battery-source-warning',f,[20.2,6.4],[0,20.4,21.005],source_ids=['photo-3'],notes='Actual physicalSERVO.V=BATTERYwarning, not UI.'))
 f=b.photo(3,'port-source-print.webp',[386,250,431,438],mask=c.rounded_mask);pcb.append(b.label('port-physical-source-print',f,[4.2,15.0],[.8,5.8,20.805],source_ids=['photo-3'],notes='ActualsourceG/V/servo1..4 andPortA/B paperstrip over observed headerbacks; independentpaper maybridge the gap betweenblocks, no invented plasticlanding. Approximatephysicalscale; schematic/electricalorder separate.'))
 return finish(b,[group('board-assembly',pcb,[0,0,17],'Exposed blackpartialPCB, HATlegs/Grove/servoheaders and visibleMCU stay rigid; hiddenlayout not claimed.'),group('case-frame',['cback-frame']+rear,[0,0,-12],'Bare Lhook/receiver and hook markings; viewingseparation only, hidden joint estimated.'),group('included-mechanical-connector',['included-lego-compatible-connector'],[0,-16,5],'Included optional LEGO connector, selected sourcephoto3 fitted viewing state. Separateinspection group, estimatedjoiningplane not mechanicalteardown/fit. LooseM2 screws are not installed without the optionalStick host.')])
def build(sku,out):
 b=Builder(ROOT,ident(sku),out);return roller(b)if sku=='U182'else step16(b)if sku=='U198'else hats(b,sku=='U055-B')if sku in['U055-B','U067']else cback(b)
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('sku',choices=[*SPECS,'all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--publish',action='store_true');o=p.parse_args()
 for s in SPECS if o.sku=='all'else[o.sku]:
  out=o.output/ident(s)
  if not o.publish and(ROOT/'web/platform/assets').resolve()in out.resolve().parents:p.error('Use scratch output or explicit --publish')
  print(build(s,out),flush=True)
