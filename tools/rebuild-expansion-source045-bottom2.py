#!/usr/bin/env python3
"""Independent Bottom2 source-stock geometry; exactcurrentPCB/fit remainsunknown."""
import argparse,json,math,hashlib,importlib.util
import numpy as np
from pathlib import Path
from PIL import Image
from shapely.geometry import Polygon,box as sbox
from accessory_expansion_asset import ROOT,Asset,box,cyl,circle,group,write,cq
ID='m5stack-base-m5go-bottom2-a014-c'
class FlatAsset(Asset):
 def add(self,*args,**kwargs):
  m,values=super().add(*args,**kwargs)
  values[:,3:6]=np.repeat(m.face_normals,3,axis=0).astype('<f4');self.buffers[-1]=values.tobytes()
  return m,values
def rounded(w,h,r,x=0,y=0):return sbox(x-w/2+r,y-h/2+r,x+w/2-r,y+h/2-r).buffer(r,quad_segs=24)
def build(out):
 a=FlatAsset(ID,out);p=a.plan;case=[];pcb=[];cell=[];led=[]
 q=box(54,54,6.6,r=4).cut(box(49.8,49.8,5.5,z=1.4,r=2.2))
 # Rear10recesses have boundedfloors. Different4magnetregions remainopaque.
 q=q.cut(box(21.4,21.4,.95,z=-.05,r=1.5)).cut(box(12,8,.95,y=11,z=-.05,r=3.0))
 for x in[-16.3,16.3]:
  for y in[-8.5,0,8.2]:q=q.cut(cyl(2.3,.85,x=x,y=y,z=-.05))
 for x in[-14.5,14.5]:
  for y in[-18.5,18.5]:q=q.cut(cyl(4.82,.25,x=x,y=y,z=-.05))
 for x in[-22,22]:
  for y in[-22,22]:q=q.cut(cyl(1.9,6.8,x=x,y=y,z=-.1))
 for x in[-9,9.5]:q=q.cut(box(10.6,6,5.2,x=x,y=26,z=1.0))
 for x in[-26.3,26.3]:q=q.cut(box(1.4,42,3.4,x=x,z=2.0))
 q=q.cut(cyl(1.45,2.0,y=23,z=-.1)).cut(cyl(2.08,.9,y=23,z=-.05)).cut(box(7.8,1.8,.8,y=-17,z=-.05,r=.8))
 for x in[-3.9,-1.3,1.3,3.9]:q=q.cut(cyl(.9,.85,x=x,y=-21,z=-.05))
 for x in[-7.8,7.8]:q=q.cut(cyl(1.02,.35,x=x,y=-23.5,z=-.05))
 a.add('shell-base',q,'shell','#373c3b',['photo-0','photo-2','photo-4','official-docs'],notes='54x54case reference;6.6mmdepth/walls/recessdepth estimated. Fourcasecornerbores, sixsideblindestimates and centralrecess are separate; rearwhitecentres do not establish complete-productpassthrough.');case+=['shell-base']
 for x in[-4.1,4.1]:
  for y in[-4.1,4.1]:
   name=f'central-blind-tube-{x}-{y}';tube=cyl(3.0,.85,x=x,y=y,z=.1).cut(cyl(2.3,.9,x=x,y=y,z=.05));a.add(name,tube,'shell','#373c3b',['photo-2','photo-4'],notes='Ownrearphoto shows4tuberims/greyfloors; no fullthroughhole or hiddenmechanics claim.');case.append(name)
 for x in[-14.5,14.5]:
  for y in[-18.5,18.5]:
   name=f'magnet-opaque-region-{x}-{y}';a.add(name,cyl(4.8,.25,x=x,y=y,z=.015),'component','#121817',['photo-2','photo-4'],notes='Sourceopaque blackmagnetappearance/cover seatedin owncaseopening; no emptyhole, hiddenmagnetbulk/coating/fielddimensions inferred.');case.append(name)
 for x in[-22,22]:
  for y in[-22,22]:
   name=f'corner-unknown-white-stop-{x}-{y}';a.add(name,cyl(1.9,.15,x=x,y=y,z=1.55),'component','#dddeda',['photo-4'],notes='Rearwhitecentre visualstop estimate. Backdrop versus underlyingPCB/obstruction is unresolved; not verified openpassthrough or physicalmount.');case.append(name)
 a.add('rear-brass-visible-insert',cyl(2.05,1.8,y=23,z=.02).cut(cyl(1.35,1.9,y=23,z=-.05)),'component','#a58b3f',['photo-2','photo-4'],material={'metalness':.8,'roughness':.3},notes='SourceM3insert outerappearance only; hiddenlength/thread/pulloutfit unknown.');case+=['rear-brass-visible-insert']
 for i,x in enumerate([-3.9,-1.3,1.3,3.9]):
  name=f'rear-pogo-contact-{i}';a.add(name,cyl(.85,.9,x=x,y=-21,z=.02),'component','#a58b3f',['photo-4','technical-0'],material={'metalness':.8,'roughness':.3},notes='Fourvisiblepogoappearance in ownopenings; logicalGND/VIN/SDA/SCL doesnot prove source-viewlocalpin1/mirror. No physicalconnectionanchor.');case.append(name)
 for i,x in enumerate([-7.8,7.8]):
  name=f'rear-small-visible-head-{i}';a.add(name,cyl(1.0,.25,x=x,y=-23.5,z=.05),'component','#131b17',['photo-4'],notes='Only2visible smallblackregions/headappearances; shaft/fixingmethod unknown.');case.append(name)
 board=box(49.4,49.4,.8,z=5.8,r=2.7).cut(box(24.5,35,1.1,x=-.3,y=.65,z=5.7,r=.8))
 for x in[-20,20]:
  for y in[-22,22]:board=board.cut(box(8.5,3.8,1.1,x=x,y=y,z=5.7,r=1.8))
 a.add('pcb-main',board,'pcb','#e0e4dc',['photo-0','photo-3'],notes='Ownpublishedwhitefrontboard; outline/window/thickness/Z estimated, not currentLMD4737layout. Unknown oppositeface/stackup retained.');pcb+=['pcb-main']
 texture=a.crop('pcb-front-source',3,[196,196,603,602],size=[49.4,49.4]);region=rounded(49.32,49.32,2.66).difference(rounded(24.6,35.1,.85,-.3,.65)).difference(sbox(14.5,-19.7,23.5,19.7))
 for x in[-20,20]:
  for y in[-22,22]:region=region.difference(rounded(8.58,3.88,1.84,x,y))
 regions=[region]if region.geom_type=='Polygon'else sorted(region.geoms,key=lambda r:-r.area)
 for i,r in enumerate(regions):
  name='pcb-front-source-'+str(i);a.photo_surface(name,texture,[list(v)for v in list(r.exterior.coords)[:-1]],[0,0,6.605],[1/49.4,0,.5,0,1/49.4,.5],['photo-3'],holes=[[list(v)for v in list(h.coords)[:-1]]for h in r.interiors],notes='OwnwhitePCBappearance only; batterywindow/screwslots/MBuscontactfield andcasefringe excluded. OldSPM1423source, not a currentLMD4737PCB claim.');pcb.append(name)
 # Sourceindependent projectbitmapfont is shared; no CN470 geometry/source
 # or electricalfact is inherited by this Bottom2 generator.
 spec=importlib.util.spec_from_file_location('source045_project_bitmap',ROOT/'tools/rebuild-expansion-source045.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);mod.unknown_marker(a)
 glyph=Image.open(a.out/'project-unknown-back.png').convert('RGBA');canvas=Image.new('RGBA',(512,276),(0,0,0,0));canvas.paste(glyph,(0,74));canvas.save(a.out/'project-unknown-back.png',optimize=False);a.textures[-1]['method']='Project5x7bitmap512x128 paddedto512x276 for10x5.4mmplane; glyphpixels unchanged, noinheritedmanufacturerprinting/fontsubstitute.'
 a.derived.append({'id':'pcb-unknown-back-marker','kind':'label','texture':'project-unknown-back.png','geometry':{'sizeMm':[10,5.4],'centerMm':[-18.5,0,5.795],'rotation':[0,math.pi,0]},'basis':'unknown','sourceIds':[],'notes':'ProjectUNKNOWN, supported on unknownreverse whitePCBfield; not manufacturerprinting.'});pcb+=['pcb-unknown-back-marker']
 for x in[-20,20]:
  for y in[-22,22]:
   name=f'front-black-pill-support-{x}-{y}';a.add(name,box(8.3,3.6,.8,x=x,y=y,z=5.8,r=1.7),'component','#151b17',['photo-3'],notes='Visibleblackelongatedsupport aroundhead, distinct fromrearcorneraperture. Hiddenfastener/mounting geometry unknown.');pcb.append(name)
 for x in[-18,17.8]:
  for y in[-22,22]:
   name=f'front-visible-head-{x}-{y}';q=cyl(1.6,.5,x=x,y=y,z=6.6).cut(box(.35,2.0,.17,x=x,y=y,z=6.95)).cut(box(2,.35,.17,x=x,y=y,z=6.95));a.add(name,q,'component','#aeb5b0',['photo-3'],material={'metalness':.8,'roughness':.3},notes='Only4sourcevisibleheads; shaftlengths/torque/installedscrewidentity unknown. IncludesM3x16/x18 is not a per-head assignment.');pcb.append(name)
 a.add('mbus-black-carrier',box(5.0,38.1,2.5,x=18.95,z=6.6),'component','#161c18',['photo-3'],notes='Ownsource15x2carrier; axes estimated17.7/20.2, not globalcenter20.3. Sourceplane parallax and plasticprofile unknown.');pcb+=['mbus-black-carrier']
 for col,x in enumerate([17.7,20.2]):
  for row in range(15):
   name=f'mbus-contact-{col}-{row}';a.add(name,box(.64,.64,8.4,x=x,y=(7-row)*2.54,z=6.6),'component','#aeb6ae',['photo-0','photo-3'],material={'metalness':.8,'roughness':.3},notes='30sourcevisiblemalecontacts; pitch/heights/photoaxes bounded, localpin1/GPIO view/matingfit unknown.');pcb.append(name)
 for name,x,color in[('grove-port-b',-9,'#161c18'),('grove-port-c',9.5,'#258ead')]:a.grove(name,[x,26.7,3.5],rotation=(-math.pi/2,0,0),color=color,photo=3)
 # Only visiblefoil/yellowtape are represented. Partnumber doesnot create
 # hiddenpouchextents/protection/wires or batteryparallelapproval.
 a.add('visible-cell-support',box(23.6,34.4,2.8,x=-.4,y=.8,z=2,r=.5),'component','#a6aaa2',['photo-0','photo-3'],notes='Bounded visiblecellwindowcarrier, not fullpouchshape.500mAh/printed3.7V sourcefacts; hiddenunderboard extents unknown.');cell+=['visible-cell-support']
 for name,crop,size,center in[('visible-cell-foil',[307,253,492,488],[23,28.4],[-.4,3.4,4.805]),('visible-cell-yellow-tape',[307,486,492,531],[23,5.5],[-.4,-13.3,4.807])]:a.paper(name,3,crop,size,center,radiusMm=.2,notes='Only the actuallyphotographed foil/tape face; sourceprintedmodel/voltage/capacity retained, no hiddenpouchgeometry or foilmechanics.');cell.append(name)
 for x in[-26.3,26.3]:
  name='diffuser-rail-'+str(x);a.add(name,box(.9,42,3.2,x=x,z=2.1,r=.2),'component','#c4d4cd',['photo-0','photo-1'],material={'opacity':.55,'roughness':.35},notes='Sourceperimetersoftlight appearance, profile/location estimated. Maintains separatematerial fromcase.');led.append(name)
  for i,y in enumerate([-16,-8,0,8,16]):
   name=f'led-visible-package-{x}-{i}';a.add(name,box(.8,2.8,1.2,x=x,y=y,z=3.1),'component','#d2d7c9',['photo-1','official-docs'],notes='5per-side sourcefeature, estimatedplacement; not physicalchainorder or guestRGBoutput.');led.append(name)
 result=a.finish([group('case-and-rear-features',case+led,[0,0,-16],['photo-2','photo-4'],'Case/backvisiblefeatures withopaque4magnetregions; no realdisassembly/magneticbehavior.'),group('source-stock-pcb-and-ports',pcb+a.pcbExtras,[0,0,18],['photo-0','photo-3'],'Source-stockwhiteboard/contacts/ports remainrigid; oldmicrophonerevision explicit, hiddenstackup unknown.'),group('visible-cell-window',cell,[0,0,5],['photo-0','photo-3'],'Visiblefoil/tapeestimate only; hiddenattachment/wires/wholepouch remainunknown.')])
 path=a.out/'model.json';m=json.loads(path.read_text());m['provenance'].update(cadStatus='No accepted exactA014-C CAD; ownsource-stockphotos/specifications only. M5GO3linked drawing not used for geometry.',sourceLicense='Manufacturer photographs/schematic are evidence, not relicensedprojectMIT; genericprojectUNKNOWN bitmap is projectauthored.')
 m['sourceReconstruction']={'manufacturerCAD':False,'generator':'tools/rebuild-expansion-source045-bottom2.py','generatorSha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),'projectBitmapGeneratorSha256':hashlib.sha256((ROOT/'tools/rebuild-expansion-source045.py').read_bytes()).hexdigest(),'helperSha256':hashlib.sha256((ROOT/'tools/accessory_expansion_asset.py').read_bytes()).hexdigest(),'guestExecution':False,'shading':'Localflat pertriangle normals; no smoothingofplanarcasefloors/caps. Curves remainboundedtessellatedestimates.','sourceRevision':'OldpublishedSPM1423whiteboardappearance; currentLMD4737layout unknown'};m['modelCompleteness']=p['modelCompleteness'];m['completeness']=p['modelCompleteness'];m['presentation']['focusTargets']=[{'id':'unknown','label':'PCB 背面 UNKNOWN','partId':'pcb-unknown-back-marker'},{'id':'cell','label':'可见电池窗口','partId':'visible-cell-foil'},{'id':'mbus','label':'M-Bus 针座','partId':'mbus-black-carrier'}];write(path,m);result['modelSha256']=hashlib.sha256(path.read_bytes()).hexdigest();write(a.out/'verification.json',result);return result
if __name__=='__main__':
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--out',type=Path);args=ap.parse_args();r=build(args.out or ROOT/'web/platform/assets'/ID);print(json.dumps({k:r[k]for k in['id','modelSha256','geometrySha256','status']}))
