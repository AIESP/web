#!/usr/bin/env python3
"""Five exact-SKU native-component accessory previews, rebuilt offline.

Source-specific visible details are photo estimates; hidden circuits, physical
mating and guest protocols are unknown. Consumable tubes/loose kit parts omitted.
"""
import argparse,json,math
from pathlib import Path
import numpy as np
import cv2
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,ROOT,write,sha,box,cyl,circle,group,cq
IDS=['m5stack-unit-watering-u101','m5stack-unit-light-u021','m5stack-unit-ultrasonic-i2c-u098-b1','m5stack-unit-mini-scales-u177','m5stack-unit-scroll-u186']
def screw(a,name,x,y,z,photo,drive='hex'):
 q=cyl(1.7,.4,x,y,z)
 if drive=='hex':q=q.cut(cq.Workplane('XY').polygon(6,1.5).extrude(.25).translate((x,y,z-.01)))
 elif drive=='cross':q=q.cut(box(2.1,.45,.25,x,y,z-.01)).cut(box(.45,2.1,.25,x,y,z-.01))
 else:q=q.cut(cyl(.75,.25,x,y,z-.01))
 a.add(name,q,'fastener','#aeb1aa',['photo-'+str(photo)],material=dict(metalness=.75,roughness=.35),notes='Visible head count/drive follows this SKU photo; hidden shaft and exact screw standard remain unknown.')
def atlas(a,name,paperFile,size,center,bounds,part,side,minNormalZ,zRange,zPlanes=None,projection='xy',normalRange=None):
 xmin,ymin,xmax,ymax=bounds;w,h=size;x,y=center;W=1024;H=round((ymax-ymin)/(xmax-xmin)*W);im=Image.new('RGBA',(W,H),(0,0,0,0));source=Image.open(a.out/paperFile).convert('RGBA');source=source.resize((round(w/(xmax-xmin)*W),round(h/(ymax-ymin)*H)),Image.Resampling.LANCZOS);im.alpha_composite(source,(round((x-w/2-xmin)/(xmax-xmin)*W),round((ymax-y-h/2)/(ymax-ymin)*H)));im.save(a.out/(name+'.webp'),lossless=True);spec=dict(file=name+'.webp',projection=projection,boundsMm=bounds,side=side,mode='decal',minZMm=zRange[0],maxZMm=zRange[1]);spec['minNormal'if projection=='xz'else'minNormalZ']=minNormalZ;
 if projection=='xz':spec['normalRangeMm']=normalRange
 if zPlanes is not None:spec.update(zPlanesMm=zPlanes,zToleranceMm=.003)
 next(p for p in a.parts if p['name']==part)['texture']=spec;a.textures.append(dict(file=name+'.webp',sourceFile=paperFile,method='Alpha-only source region projected to actual model surface triangles; zero geometric paper offset. CPU review uses an explicitly disclosed0.005mm bias proxy when required.',projection=spec))
def build(id,out):
 a=Asset(id,out);p=a.plan;sku=p['sku'];a.native();front=[];back=[];pcb=[]
 if sku=='U021':
  a.add('photoresistor-disc',cyl(2.55,.55,y=10,z=7.45),'component','#c4b9a5',['photo-3','manufacturer-cad'],notes='Visible LDR disc fits target native5.2mm opening. Hidden leads and exact package thickness are estimates.')
  tex=a.crop('ldr-face',3,[190,273,241,324],size=[5.1,5.1]);a.photo_surface('ldr-source-face',tex,circle(0,0,2.50),[0,10,8.005],[1/5.1,0,.5,0,1/5.1,.5],['photo-3'])
  body=box(6.65,6.85,3.0,y=2.25,z=4.8).cut(cyl(1.55,4,y=2.25,z=4.7));a.add('trim-pot-body',body,'component','#1672bd',['photo-3','manufacturer-cad'],notes='Visible blue10k trimmer envelope; source native aperture constrains7mm top face, hidden depth estimated.')
  tex=a.crop('trim-pot-face',3,[181,342,249,411],size=[6.65,6.85]);a.photo_surface('trim-pot-source-face',tex,[[-3.325,-3.425],[3.325,-3.425],[3.325,3.425],[-3.325,3.425]],[0,2.25,7.805],[1/6.65,0,.5,0,1/6.85,.5],['photo-3'],holes=[circle(0,0,1.55)])
  head=cyl(1.45,.25,y=2.25,z=7.8).cut(box(2.3,.4,.2,y=2.25,z=7.9)).cut(box(.4,2.3,.2,y=2.25,z=7.9));a.add('trim-pot-screw',head,'component','#6e7474',['photo-3'],material=dict(metalness=.6,roughness=.45),notes='Visible adjustment recess, not an active frontend potentiometer control.')
  a.paper('back-paper',4,[274,194,528,384],[16,12],[0,7,.185],(0,math.pi,0),radiusMm=.6);screw(a,'rear-screw-head',0,-4,.05,4,'cross');a.grove('grove-host',[0,-16,4.0],color='#191e1b',photo=3);a.pcb([18,15,.8],[0,6,4.4],labelSize=[14,3],notes='Partial UNKNOWN board region only, behind the two visible components; exact hidden board/layout/solder leads not available.')
  front=['shell-front'];back=['shell-back','back-paper','rear-screw-head'];pcb=['pcb-main','photoresistor-disc','ldr-source-face','trim-pot-body','trim-pot-source-face','trim-pot-screw']+a.pcbExtras
 elif sku=='U186':
  a.paper('back-paper',8,[257,196,545,401],[19.6,13.6],[0,7,.185],(0,math.pi,0),radiusMm=.7);screw(a,'rear-screw-head',0,-4,.05,8);a.grove('grove-host',[0,-16,4.9],photo=2);a.pcb([18,13,.8],[0,7.5,4.6],labelSize=[14,3],notes='Partial UNKNOWN board region below the source-native encoder wheel. No guessed IC positions, RGB location, solder routing or actuator linkage.')
  front=['shell-front'];back=['shell-back','back-paper','rear-screw-head'];pcb=['pcb-main','scroll-wheel','source-part-5','source-part-9']+a.pcbExtras
 elif sku=='U177':
  a.paper('platform-paper',3,[342,339,456,545],[9.6,17.6],[0,-4,17.815],radiusMm=.5)
  nuts=[]
  for y in [-16,8]:
   for x in [-8,8]:
    name='platform-nut-'+str(len(nuts));q=cq.Workplane('XY').polygon(6,6).extrude(2.25).cut(cyl(1.5,2.5,z=-.1)).translate((x,y,14.25));a.add(name,q,'fastener','#b1b5ac',['official-docs','photo-3','manufacturer-cad'],material=dict(metalness=.75,roughness=.35),notes='Four supplied M3 nuts are independently visible through this SKU top counterbores. Nominal hex6×2.25mm and native14.25..16.5mm retaining pocket constrain placement; thread detail is not modeled.');nuts.append(name)
  for i,x in enumerate([-8,8]):screw(a,'mount-screw-head-'+str(i),x,-16,11.0,4,'round-unknown')
  file=a.crop('back-paper-source',2,[277,208,523,540],size=[21,28.2]);im=Image.open(a.out/file).convert('RGBA');alpha=Image.new('L',im.size,0);ImageDraw.Draw(alpha).polygon([(78,0),(168,0),(168,54),(182,64),(210,64),(230,70),(246,90),(246,309),(236,326),(216,332),(27,332),(9,323),(0,305),(0,90),(16,70),(36,64),(64,64),(78,54)],fill=255);im.putalpha(alpha);im.save(a.out/file,lossless=True);a.derived.append(dict(id='back-paper',kind='label',texture=file,geometry=dict(sizeMm=[21,28.2],centerMm=[0,3,.185],rotation=[0,math.pi,0]),basis='image-measurement',sourceIds=['photo-2','manufacturer-cad'],notes='Exact-SKU continuous T-shaped back paper crosses the source-native frame window, confirmed in its independent underside photo. Retain real source shape and openings; hidden backing/adhesive unknown, no invented plastic filler.'))
  a.paper('platform-arrow',4,[330,295,474,363],[9.8,4.65],[0,-19.815,14.5],(math.pi/2,0,0),radiusMm=.15,notes='Small arrow-only crop on the visible front platform edge; hidden adhesion and exact outline are image estimates.')
  atlas(a,'platform-arrow-atlas','platform-arrow.webp',[9.8,4.65],[0,14.5],[-12,8,12,18],'weighing-platform','front',.6,[8,18],projection='xz',normalRange=[-20.1,-19.2]);a.derived[:]=[q for q in a.derived if q['id']!='platform-arrow']
  a.grove('grove-host',[0,-20,5.0],photo=4);a.pcb([17,13,.8],[0,-12,4.5],labelSize=[13,2.7],notes='Partial UNKNOWN electronics carrier within the front cavity; source printed back diagram is not a PCB photograph.')
  a.add('rear-control-visual',box(4,1.6,1.0,y=19,z=9.0),'component','#171d19',['photo-2','photo-5'],notes='Visible small rear control envelope only; hidden button/LED mechanism and actuation are not modeled.')
  front=['weighing-platform','platform-paper']+nuts;back=['shell-back','back-paper'];pcb=['pcb-main','inner-carrier','port-frame','rear-control-visual','mount-screw-head-0','mount-screw-head-1']+a.pcbExtras
 elif sku=='U098-B1':
  a.paper('back-paper',4,[312,136,483,516],[16.0,36.0],[0,7,.185],(0,math.pi,0),radiusMm=.3);screw(a,'rear-screw-head',0,-16,.05,4);a.grove('grove-host',[0,-28,5.1],photo=3)
  # This exact gallery's real PCB photo supplies the outline and one face only.
  raw=np.asarray(Image.open(a.source_photo(5)).convert('RGB'));c=np.array([[313,120],[481,120],[497,135],[497,516],[480,516],[466,520],[455,530],[447,540],[442,555],[447,570],[455,582],[466,590],[480,594],[497,594],[497,642],[483,659],[313,659],[297,643],[297,594],[314,594],[326,590],[338,582],[346,570],[352,555],[346,540],[338,530],[326,520],[314,516],[297,516],[297,135]],dtype=float);xmin,ymin,xmax,ymax=297,120,497,660;mx,my=397,390;outline=[[-(float(x)-mx)/(xmax-xmin)*19.3,(my-float(y))/(ymax-ymin)*52]for x,y in c];outline=list(reversed(outline))if cv2.contourArea(np.array(outline,dtype=np.float32),oriented=True)<0 else outline
  roi=raw[520:590,360:435];white=(roi.min(2)>220).astype('uint8')*255;cc,_=cv2.findContours(white,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);hole=cv2.approxPolyDP(max(cc,key=cv2.contourArea),.8,True)[:,0,:]+[360,520];holes=[[[-(float(x)-mx)/(xmax-xmin)*19.3,(my-float(y))/(ymax-ymin)*52]for x,y in hole]]
  a.pcb([19.3,52,.8],[0,0,4.0],outline=outline,holes=holes,labelSide='front',labelSize=[12,2.5],labelOffset=[0,20],color='#607168',notes='Physical edge manually traced from exact listing PCB photo UNIT-SONIC2 V1.0, distinguishing edge-touching white silkscreen from board cutouts, normalized to an estimated19.3×52mm internal envelope; hidden thickness/revision/selected I/O-IIC strap unknown. Unknown opposite face remains labeled, not invented chips.')
  tex=a.crop('pcb-source-face',5,[int(xmin),int(ymin),int(xmax),int(ymax)],size=[19.3,52]);a.photo_surface('pcb-known-back-face',tex,outline,[0,0,3.595],[-1/19.3,0,.5,0,1/52,.5],['photo-5'],holes=holes,side='back',notes='Actual gallery PCB component-side photo rendered as a flat known face; component heights and solder selection remain unknown. Opposite face retains UNKNOWN.');pcb=['pcb-main','pcb-known-back-face']+a.pcbExtras
  for i,y in enumerate([-3.85,18.15]):
   rim=cyl(8.0,8.0,y=y,z=7.2).cut(cyl(7.2,8.2,y=y,z=7.1));a.add('probe-metal-can-'+str(i),rim,'component','#a3acae',['official-docs','photo-3'],material=dict(metalness=.8,roughness=.35),notes='16mm target probe shell, independently hollow; lip/recess/thickness are photo estimates, not transducer CAD.')
   a.add('probe-dark-recess-'+str(i),cyl(7.15,.2,y=y,z=10.0),'component','#171d1f',['photo-3']);a.add('probe-diaphragm-'+str(i),cyl(5.7,.2,y=y,z=12.4),'component','#7e8a88',['photo-3'],material=dict(metalness=.55,roughness=.45),notes='Visible recessed diaphragm envelope; exact acoustic element/concavity unknown.')
   from shapely.geometry import Polygon,box as SBox
   grid=[];rows=np.arange(-6,6.01,.55)
   for xx in rows:
    for yy in rows:
     pts=[[float(xx+dx),float(yy+dy)]for dx,dy in[[-.18,-.18],[.18,-.18],[.18,.18],[-.18,.18]]]
     if all(x*x+z*z<6.05**2 for x,z in pts):grid.append(pts)
   grille=[];disc=Polygon(circle(0,0,6.15,96))
   for k in range(0,len(rows),2):
    low=-6.15 if k==0 else float((rows[k-1]+rows[k])/2);high=6.15 if k+2>=len(rows)else float((rows[k+1]+rows[k+2])/2);section=disc.intersection(SBox(-10,low,10,high));outlineSection=[list(q)for q in list(section.exterior.coords)[:-1]];holesSection=[q for q in grid if low<sum(p[1]for p in q)/4<high];assert len(holesSection)<=64;name='probe-open-grille-'+str(i)+'-'+str(k//2);grille.append(name);a.derived.append(dict(id=name,kind='plate',color='#455052',material=dict(metalness=.75,roughness=.45),geometry=dict(outlineMm=outlineSection,holesMm=holesSection,depthMm=.08,centerMm=[0,y,14.0],rotation=[0,0,math.radians(p['probeGrilleReview'][i]['modelGridAngleDegrees'])]),basis='image-measurement',sourceIds=['photo-3'],notes='Real perforated mesh geometry, partitioned only between hole rows to stay within the loader64-hole limit without adding solid radial ribs. Grid0.55mm pitch/0.36mm holes approximate the source photo; no acoustic or manufacturing acceptance.'))
   pcb +=['probe-metal-can-'+str(i),'probe-dark-recess-'+str(i),'probe-diaphragm-'+str(i)]+grille
  front=['shell-front'];back=['shell-back','back-paper','rear-screw-head']
 elif sku=='U101':
  # Visible blade only plus a short concealed carrier region; no second PCB.
  outline=[[-10,45.4],[10,45.4],[10,-25.4],[0,-45.4],[-10,-25.4]]
  a.pcb([20,90.8,1.6],[0,-51,2.4],outline=outline,labelSide='both',labelSize=[14,2.5],labelOffset=[0,40.4],color='#111713',notes='Photo-visible black capacitive blade with a short partial region under its carrier, not a full hidden board outline. Thickness/hidden traces are unknown; UNKNOWN remains on the concealed carrier end in inspection.');pcb=['pcb-main']
  # Pump axis follows native Y. All added parts are target-photo estimates.
  # Use original XY model coordinates for cylindrical-axis construction.
  def axis_cyl(r,y0,length,z=19.75,x=0):return cq.Workplane('XZ').center(x,z).circle(r).extrude(-length).translate((0,y0,0)).rotate((0,0,0),(0,0,1),180).translate((0,84.4,0))
  a.add('pump-motor',axis_cyl(11.3,19,42),'component','#a8b0af',['photo-3','photo-6','official-docs'],material=dict(metalness=.65,roughness=.4),notes='Target-photo metal motor envelope; hidden internal motor/wiring is not modeled.')
  rear=axis_cyl(10.8,14,5);a.add('pump-rear-cap',rear,'component','#252c2a',['photo-3','photo-6']);chamber=axis_cyl(12.3,61,22).cut(box(60,180,9,x=0,y=30,z=-1));a.add('pump-front-chamber',chamber,'component','#dadbd3',['photo-3','photo-6'],notes='Visible white pump chamber, bottom flat approximated; no internal impeller or fluid simulation.')
  for i,z in enumerate([15.3,25.2]):
   q=axis_cyl(2.2,83,7,z).cut(axis_cyl(1.45,82.9,7.2,z));a.add('pump-open-port-'+str(i),q,'component','#e0e2d8',['photo-6'],notes='Two independent hollow visible barbs; no solid plug over openings. Bore, depth and inlet/outlet local mapping unverified.')
  for i,y in enumerate([54,71]):
   outer=cq.Workplane('XZ').moveTo(-13.25,-.015).lineTo(13.25,-.015).lineTo(13.25,19.75).threePointArc((0,33),(-13.25,19.75)).close();inner=cq.Workplane('XZ').moveTo(-12.35,.8).lineTo(12.35,.8).lineTo(12.35,19.75).threePointArc((0,32.1),(-12.35,19.75)).close();band=outer.extrude(-2.2).cut(inner.extrude(-2.4)).translate((0,y,0)).rotate((0,0,0),(0,0,1),180).translate((0,84.4,0));a.add('pump-retaining-band-'+str(i),band,'component','#171c1a',['photo-3','photo-4','photo-6'],notes='Two visible pump retaining bands; concealed tension/locking tail and exact contact path remain estimates, not additional assembly consumables.');pcb.append('pump-retaining-band-'+str(i))
  for i,x in enumerate([-8.1,8.1]):
   q=cq.Workplane('XZ').center(x,24.0).circle(1.2).extrude(-.35).translate((0,83,0));cut=cq.Workplane('XZ').center(x,24.0).rect(1.6,.35).extrude(-.2).translate((0,83.2,0)).union(cq.Workplane('XZ').center(x,24.0).rect(.35,1.6).extrude(-.2).translate((0,83.2,0)));q=q.cut(cut).rotate((0,0,0),(0,0,1),180).translate((0,84.4,0));name='pump-chamber-screw-'+str(i);a.add(name,q,'fastener','#afb7b3',['photo-6'],material=dict(metalness=.75,roughness=.35),notes='Two visible front chamber screw heads; exact standard/thread and hidden fasteners unknown.');pcb.append(name)
  for i,x in enumerate([-3.4,3.4]):
   q=box(.8,1.4,3.0,x,16,29.9).rotate((0,0,0),(0,0,1),180).translate((0,84.4,0));name='pump-terminal-tip-'+str(i);a.add(name,q,'contact','#a7aeaa',['photo-6'],material=dict(metalness=.8,roughness=.35),notes='Two visible rear motor terminal tips only; hidden wires, lug bending and supply routing are unverified.');pcb.append(name)
  for i,x in enumerate([-6.5,6.5]):screw(a,'rear-case-screw-'+str(i),x,-3.6,.05,5,'cross')
  screw(a,'rear-case-screw-2',0,84.4,.05,5,'cross');a.paper('back-paper',5,[360,515,427,592],[16,20],[0,64.3,.185],(math.pi,0,0),radiusMm=1.5)
  a.grove('grove-host',[0,96.4,4.6],(-math.pi/2,0,0),color='#191e1b',photo=3)
  file=a.crop('pump-label-source',3,[354,208,436,258],size=[22.6,15]);atlas(a,'pump-label-atlas',file,[22.6,15],[0,45.4],[-11.3,23.4,11.3,65.4],'pump-motor','front',.2,[20,33])
  pcb +=['pump-motor','pump-rear-cap','pump-front-chamber','pump-open-port-0','pump-open-port-1']+a.pcbExtras
  front=['shell-front'];back=['shell-back','back-paper','rear-case-screw-0','rear-case-screw-1','rear-case-screw-2']
 else:raise AssertionError(sku)
 groups=[group('front-cover',front,[0,0,25],['manufacturer-cad','photo-0'],'Source-visible case/control group; inspection separation only, hidden removal sequence unverified.'),group('back-cover',back,[0,0,-20],['manufacturer-cad','photo-'+str(p['back'])],'Case and its original paper/visible screws remain rigid.'),group('pcb-assembly',pcb,[0,0,8],['official-docs','photo-0'],'Partial unknown board and visible terminals/components remain grouped; not an exact hidden PCB/mounting reproduction.')]
 return a.finish(groups)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('id',choices=IDS+['all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--write-evidence',action='store_true');a=p.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  e=build(id,a.output/id)
  if a.write_evidence:write(ROOT/'docs/platform/evidence'/id/'verification.json',e)
  print(id,e['geometrySha256'])
if __name__=='__main__':main()
