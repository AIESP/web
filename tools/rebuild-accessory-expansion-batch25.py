#!/usr/bin/env python3
"""Five exact-SKU source-locked visual previews. No guest/audio/optical emulation.

Native CAD remains unscaled. Hidden PCB and visible-addition uncertainty is
retained; independently photographed paper bridges do not create fake backing.
"""
import argparse,json,math
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,ROOT,write,box,cyl,circle,group,cq
def screw(a,name,x,y,z,photo,drive='hex'):
 q=cyl(1.7,.4,x,y,z)
 if drive=='hex':q=q.cut(cq.Workplane('XY').polygon(6,1.5).extrude(.25).translate((x,y,z-.01)))
 elif drive=='cross':q=q.cut(box(2.1,.45,.25,x,y,z-.01)).cut(box(.45,2.1,.25,x,y,z-.01))
 a.add(name,q,'fastener','#aeb1aa',['photo-'+str(photo)],material=dict(metalness=.75,roughness=.35),notes='Visible target-SKU head count/drive; hidden shaft/thread/mounting remains unknown.')
IDS=['m5stack-unit-rtc-u126','m5stack-unit-ncir-u028','m5stack-unit-synth-u178','m5stack-unit-buzzer-u132','m5stack-unit-qrcode-u173']
def axis_cyl(r,h,center):return cq.Workplane('XY').circle(r).extrude(h).rotate((0,0,0),(1,0,0),-90).translate(center)
def build(id,out):
 a=Asset(id,out);p=a.plan;s=p['sku'];a.native();front=['shell-front'];back=['shell-back'];pcb=[];extra=[]
 if s=='U126':
  a.paper('front-paper',3,[177,200,342,459],[18,28],[0,7.352724,7.815],radiusMm=.25);front+=['front-paper'];a.paper('back-paper',4,[304,149,493,480],[16.3,28.6],[0,7,.185],(0,math.pi,0),radiusMm=.4);screw(a,'rear-screw-head',0,-12,.05,4);a.grove('grove-host',[0,-24,4.6],photo=3);a.pcb([18,28,.8],[0,6,4.4],color='#607168',labelSize=[14,3],notes='Bounded partial UNKNOWN carrier; chip revision, battery type/placement and full board layout are not visible and are not reconstructed.');back+=['back-paper','rear-screw-head']
 elif s=='U028':
  a.paper('back-paper',3,[278,208,520,390],[16,12],[0,7,.185],(0,math.pi,0),radiusMm=.5);screw(a,'rear-screw-head',0,-4,.05,3,'hex');back+=['back-paper','rear-screw-head'];a.grove('grove-host',[0,-16,4.4],photo=2);a.pcb([18,15,.8],[0,6,4.4],color='#607168',labelSize=[14,3],notes='Partial UNKNOWN MLX90614 board. Package outer geometry uses the linked Melexis xxA drawing; hidden leads, orientation tab/mounting and PCB layout remain unknown.')
  a.add('sensor-base-flange',cyl(4.56,.5,y=8,z=4.5),'component','#9ca3a3',['datasheet-0','photo-2'],material=dict(metalness=.8,roughness=.3),notes='TO39 MLX90614xxA nominal9.12mm flange, hidden placement estimated from native aperture and complete8.6mm product height.')
  q=cyl(4.1,3.6,y=8,z=5.0).cut(cyl(2.8,.3,y=8,z=8.35));a.add('sensor-metal-cap',q,'component','#a9adac',['datasheet-0','photo-2','manufacturer-cad'],material=dict(metalness=.8,roughness=.25),notes='Melexis xxA package nominal8.20mm cap and5.60mm optical opening; exact mounted hidden z/lead geometry unknown.')
  tex=a.crop('sensor-face-source',2,[174,271,261,358],size=[8.2,8.2]);a.photo_surface('sensor-metal-source-face',tex,circle(0,0,4.09),[0,8,8.605],[1/8.2,0,.5,0,1/8.2,.5],['photo-2','datasheet-0'],holes=[circle(0,0,2.8)]);a.add('sensor-optical-window',cyl(2.79,.12,y=8,z=8.45),'component','#242b32',['photo-2','datasheet-0'],material=dict(roughness=.18,metalness=.1),notes='Visible optical window only; no thermal or optical simulation.');a.photo_surface('sensor-window-source-face',tex,circle(0,0,2.78),[0,8,8.575],[1/8.2,0,.5,0,1/8.2,.5],['photo-2'])
  pcb+=['sensor-base-flange','sensor-metal-cap','sensor-metal-source-face','sensor-optical-window','sensor-window-source-face']
 elif s=='U178':
  a.paper('front-paper',2,[365,152,435,455],[6.3,28],[0,8.2,16.015],radiusMm=.65,notes='Exact-SKU continuous narrow SYNTH paper bridges native grille openings, independently shown by front/oblique photos. No filler or assumed hidden adhesive.');front+=['front-paper'];a.paper('back-paper',6,[311,161,492,479],[16.2,28.6],[0,7,.185],(0,math.pi,0),radiusMm=.35);screw(a,'rear-screw-head',0,-12,.05,6);back+=['back-paper','rear-screw-head'];a.grove('grove-host',[0,-24,4.6],color='#16afbb',photo=2);a.pcb([18,28,.8],[0,6,4.4],color='#607168',labelSize=[14,3]);a.add('speaker-visible-dark-recess',box(19.2,30,.3,y=7,z=14.25,r=1),'component','#171c1b',['photo-2'],notes='Only the photographed dark interior behind literal native vents is represented. This bounded visual recess does not claim speaker outline, diaphragm or full hidden package geometry.');pcb+=['speaker-visible-dark-recess']
 elif s=='U132':
  a.paper('front-paper',3,[151,318,344,352],[18,2.9],[0,5.55,7.815],radiusMm=1.0)
  im=Image.open(a.out/'front-paper.webp').convert('RGBA');alpha=Image.new('L',(im.width*4,im.height*4),0);corners=[]
  for x,y,start in[(8,6,0),(-8,6,90),(-8,5.1,180),(8,5.1,270)]:
   corners += [[x+math.cos(math.radians(t)),y+math.sin(math.radians(t))]for t in np.linspace(start,start+90,4)]
  pts=[((x+9)/18*(alpha.width-1),(7-y)/2.9*(alpha.height-1))for x,y in corners];ImageDraw.Draw(alpha).polygon(pts,fill=255);im.putalpha(alpha.resize(im.size,Image.Resampling.LANCZOS));im.save(a.out/'front-paper.webp',lossless=True)
  front+=['front-paper'];a.paper('back-paper',4,[254,236,542,312],[16.2,4.2],[0,7,.185],(0,math.pi,0),radiusMm=.1);screw(a,'rear-screw-head',0,0,.05,4);back+=['back-paper','rear-screw-head'];a.grove('grove-host',[0,-12,3.9],color='#171a18',photo=3)
  raw=[[250,190],[545,190],[597,238],[597,316]]+[[562+80*math.cos(t),388+80*math.sin(t)]for t in np.linspace(math.atan2(-72,35),-2*math.pi-math.atan2(-72,35),24)]+[[597,539],[545,586],[250,586],[200,538],[200,460]]+[[235+80*math.cos(t),388+80*math.sin(t)]for t in np.linspace(math.atan2(72,-35),-math.atan2(72,-35),24)]+[[200,238]]
  raw=[q for i,q in enumerate(raw)if i==0 or np.linalg.norm(np.array(q)-np.array(raw[i-1]))>1e-6]
  poly=[[-(x-398.5)*20/397,(388-y)*20/396]for x,y in raw];hole=circle(0,0,2.78);a.pcb([20,20,.8],[0,0,3.4],outline=poly,holes=[hole],labelSide='front',labelSize=[13,2.2],labelOffset=[0,5.3],color='#08763d',notes='Exact target PCB photo visible face normalized to20×20mm within24mm native case; physical edge traced independently of silkscreen, real central and side apertures preserved. Board thickness/placement and unseen face layout unknown.')
  tex=a.crop('pcb-visible-face',5,[200,190,597,586],size=[20,20]);im=Image.open(a.out/tex).convert('RGBA');alpha=Image.new('L',im.size,255);ImageDraw.Draw(alpha).rectangle([99,242,299,396],fill=0);im.putalpha(alpha);im.save(a.out/tex,lossless=True);a.photo_surface('pcb-source-face',tex,poly,[0,0,2.995],[-1/20,0,.5,0,1/20,.5],['photo-5'],holes=[hole],side='back',notes='Only photographed populated face; original socket photo alpha is removed where independent open 3D socket sits. No guessed chip heights or circuit routes; unseen side stays UNKNOWN.')
  a.add('buzzer-visible-dark-recess',box(13,3,.6,y=9.5,z=6.4),'component','#1c2120',['photo-3'],notes='Source-visible dark recess under5 native grille slits; exact passive sounder hidden shape and mounting unknown. No audio generated.');a.add('socket-rear-shoulder',box(9.8,5.0,1.0,y=-6.4,z=6.3),'component','#171a18',['photo-3','photo-5'],notes='Target-SKU visible black rear socket shoulder spans the remaining front case notch. Photo-estimated9.8×5×1mm rear hood; target PCB photo shows a deeper black housing than the generic socket body, no pin1/mating or hidden standard inferred.');pcb+=['pcb-source-face','buzzer-visible-dark-recess','socket-rear-shoulder']
 elif s=='U173':
  a.paper('front-paper',5,[310,278,489,409],[20,14.0],[0,6.48961,16.015],radiusMm=.5,notes='Continuous exact-SKU QR-CODE paper spans native front fastener recesses; source photo confirms paper bridge, no fake structural backing.');front+=['front-paper'];a.paper('back-paper',6,[317,290,488,517],[18,24],[0,-2.10816,.335],(0,math.pi,0),radiusMm=.2);screw(a,'rear-screw-head',0,-20.9104,.25,6);back+=['back-paper','rear-screw-head'];a.grove('grove-host',[0,-32.9104,4.6],color='#a43d4e',photo=9);tex=a.crop('mode-paper-source',7,[432,430,480,460],size=[4.6,2.8]);a.photo_surface('mode-paper',tex,[[-2.3,-1.4],[2.3,-1.4],[2.3,1.4],[-2.3,1.4]],[-11.75544,-5.5,4.599738],[1/4.6,0,.5,0,1/2.8,.5],['photo-7','manufacturer-cad'],rotation=(math.pi,-math.pi/2+math.pi/180,math.pi/2),notes='Exact-SKU UART/I2C SWITCH paper-only crop. Its small plane follows the native1-degree side-wall draft; footprint/placement photo estimates, no mode inferred.');front+=['mode-paper'];a.pcb([18,14,.8],[0,-10,4.8],color='#607168',labelSize=[14,3],notes='Bounded partial UNKNOWN MCU carrier. Optical-engine block is independently visible but hidden board, interconnect and full assembly remain unknown.')
  # Native refraction seat lies on z-y=-34.7017 in original coordinates.
  q=box(20.1,8.1,.025).rotate((0,0,0),(1,0,0),45).translate((0,27.67258,14.08246));a.add('refraction-visible-face',q,'component','#c5cbcd',['photo-5','photo-7','manufacturer-cad','dimension-source'],material=dict(metalness=.8,roughness=.14),notes='Visible45-degree reflector face inside the native bracket seat; white/mirror appearance is a lighting approximation, no optical rays/scan-angle behavior.');extra.append(group('refraction-assembly',['refraction-bracket','refraction-visible-face'],[0,18,18],['manufacturer-cad','photo-7'],'Native removable bracket and visible reflector stay rigid; hidden fixing/optics unknown.'))
  q=box(21,15,12.2,y=7.63,z=2.8).cut(axis_cyl(2.8,2,(0,14,9.4)));a.add('scan-engine-visible-block',q,'component','#101412',['photo-8','photo-4','datasheet-0'],notes='M14 guide page6 supplies21×15×12.2mm outer package; mounted z/pose is independently estimated from exact source front photo and native case opening. No internal lens geometry, PCB or exact hidden mounting inferred.')
  q=axis_cyl(2.65,.35,(0,15.13,9.4)).cut(axis_cyl(1.75,.5,(0,15.1,9.4)));a.add('scan-lens-ring',q,'component','#161a18',['photo-8'],notes='Photographed central lens ring, dimensions inferred relative24mm case; optical geometry not validated.');a.add('scan-lens-window',axis_cyl(1.72,.06,(0,15.18,9.4)),'component','#252c2e',['photo-8'],material=dict(roughness=.12,metalness=.25),notes='Dark visible front window, not an active camera.');
  for x,name,color,w,h in[(-6.6,'white-fill-window','#f7eb80',3.4,3.4),(6.6,'red-aim-window','#6f7774',4.5,3.6)]:a.add(name,box(w,.1,h,x=x,y=15.13,z=9.4-h/2),'component',color,['photo-8'],notes='Unpowered visible window color and size estimated from exact photo; white illumination/red aiming behavior not implemented.')
  a.add('mode-switch-visual',box(.5,4.5,1.8,x=-11.95,y=-11,z=3.7),'component','#151917',['photo-7'],notes='Visible I2C/UART slider estimate, no active frontend mode selection; exact detent and hidden linkage unknown.');a.add('mode-switch-white-tab',box(.56,1.3,1.6,x=-12.0,y=-12.3,z=3.8),'component','#d7d8d1',['photo-7'],notes='Visible white slider tab, photo-estimated position; no communication mode inferred from appearance.')
  pcb+=['scan-engine-visible-block','scan-lens-ring','scan-lens-window','white-fill-window','red-aim-window','mode-switch-visual','mode-switch-white-tab'];extra.append(group('trigger-cap',['trigger-button'],[-25,0,14],['manufacturer-cad','photo-5'],'Independent native cap; actuation mechanics and button inputs unimplemented.'))
 else:raise AssertionError(s)
 pcb+=['pcb-main']+a.pcbExtras
 groups=[group('front-cover',front,[0,0,25],['manufacturer-cad','photo-'+str(p['front'])],'Native front cover and its printed paper stay rigid; inspection separation only.'),group('back-cover',back,[0,0,-20],['manufacturer-cad','photo-'+str(p['back'])],'Native back cover and source-visible paper/screw stay rigid.'),group('pcb-assembly',pcb,[0,0,8],['official-docs','photo-'+str(p['front'])],'Partial UNKNOWN board, visible engine/sounder/thermometer and socket form one bounded inspection group; hidden exact assembly unknown.')]+extra
 return a.finish(groups)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('id',choices=IDS+['all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--write-evidence',action='store_true');a=p.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  e=build(id,a.output/id)
  if a.write_evidence:write(ROOT/'docs/platform/evidence'/id/'verification.json',e)
  print(id,e['geometrySha256'])
if __name__=='__main__':main()
