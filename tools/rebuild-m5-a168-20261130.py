#!/usr/bin/env python3
"""Independent A168 Bottom3 and included Charging3 own-source reconstruction."""
from pathlib import Path
import argparse,json,hashlib,math
import cadquery as cq
import cv2,numpy as np,trimesh
from shapely.geometry import box as polygon_box,Point
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,ROOT,box,cyl,circle,group,write,sha
ID='m5stack-faces-bottom3-a168';gray='#bfc3c1';metal='#a5aaa5';black='#171b19'
class OwnAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  # Keep flat walls/bores sharp. The generic averaged mesh vertexnormal would
  # bend an entire rear plane at its90-degree holewalls in actualThree too.
  if isinstance(q,trimesh.Trimesh):mesh=q
  else:
   vertices,faces=q.val().tessellate(.035,.15);mesh=trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in vertices]),faces=np.array(faces),process=True)
  incident=[[]for _ in mesh.vertices];angles=trimesh.triangles.angles(mesh.triangles)
  for f,face in enumerate(mesh.faces):
   for corner,v in enumerate(face):incident[v].append((f,angles[f,corner]))
  normals=np.empty((len(mesh.faces),3,3));threshold=math.cos(math.radians(30))
  for f,face in enumerate(mesh.faces):
   for corner,v in enumerate(face):
    items=incident[v];ids=np.array([item[0]for item in items]);weight=np.array([item[1]for item in items]);keep=mesh.face_normals[ids]@mesh.face_normals[f]>=threshold;normal=(mesh.face_normals[ids[keep]]*weight[keep,None]).sum(axis=0);normals[f,corner]=normal/np.linalg.norm(normal)
  values=np.concatenate([mesh.vertices[mesh.faces],normals],axis=2).reshape(-1,6).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=mesh.bounds.tolist(),**extra));self.offset+=values.nbytes;return mesh,values
def rect(x0,y0,x1,y1):return[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]
def poly(points,d,z=0):return cq.Workplane('XY').polyline(points).close().extrude(d).translate((0,0,z))
def axis_cyl(r,d,c,axis='y'):
 q=cyl(r,d)
 if axis=='y':q=q.rotate((0,0,0),(1,0,0),-90)
 if axis=='x':q=q.rotate((0,0,0),(0,1,0),90)
 return q.translate(c)
def ring_holes(shape,centers,r,d,z):
 for x,y in centers:shape=shape.cut(cyl(r,d,x=x,y=y,z=z))
 return shape
def usb_profile(w,h,d,x,y,z):return box(w,h,d,r=h/2-.02).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def unknown_texture(path):
 glyph={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001']};im=Image.new('RGBA',(424,90),(0,0,0,0));draw=ImageDraw.Draw(im)
 for n,ch in enumerate('UNKNOWN'):
  for y,row in enumerate(glyph[ch]):
   for x,v in enumerate(row):
    if v=='1':draw.rectangle([4+n*60+x*10,10+y*10,13+n*60+x*10,19+y*10],fill='white')
 im.save(path)
def add(a,name,q,role,color,refs,notes,**extra):a.add(name,q,role,color,refs,notes=notes,**extra);return name
def photo(a,name,texture,outline,center,uv,refs,holes=None,side='front'):
 a.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,notes='Finite own-source face on this exact carrier. Connectors/heads/background clipped independently; registration height is estimated. No unknown layout/height extrapolated.');return name
def source_head(a,name,center,photoId,crop,back=False):
 # Only the visible same-SKU hex-like shallow head, no screw standard/shaft.
 x,y,z=center;r=1.65;depth=.7;pocket=.28;refs=['photo-'+str(photoId)];hexagon=circle(0,0,.70,6)
 body=cyl(r,depth,x=x,y=y,z=z-depth if back else z)
 if back:body=body.cut(poly(hexagon,pocket+.05,z-depth-.05).translate((x,y,0)));face=z-depth-.005;floor=z-depth+pocket-.005
 else:body=body.cut(poly(hexagon,pocket+.05,z+depth-pocket).translate((x,y,0)));face=z+depth+.005;floor=z+depth-pocket+.005
 add(a,name+'-body',body,'fastener',metal,refs,'Own source-visible head diameter3.3±.5/depth.7±.4mm and shallow hex-like recess only. Head base meets its board/case support; standard, hidden shaft/thread and manufacturing fit unknown.',material={'metalness':.55,'roughness':.48})
 texture=a.crop(name+'-source',photoId,crop,size=[r*2,r*2]);uv=[1/(r*2),0,.5,0,1/(r*2),.5];photo(a,name+'-cap',texture,circle(0,0,r-.035),[x,y,face],uv,refs,holes=[circle(0,0,.74,6)],side='back'if back else'front');photo(a,name+'-floor',texture,circle(0,0,.68,6),[x,y,floor],uv,refs,side='back'if back else'front');return[name+'-body',name+'-cap',name+'-floor']
def build(output):
 a=OwnAsset(ID,output);P=a.plan['measuredPlan'];base=[];board=[];charge=[];dock=[];refs=['dimensions-bottom3','photo-1','photo-4','photo-5','photo-6'];w,h=53.95,108.03;bores=[(x,y)for x in[-22,22]for y in[49.015,5.015,-4.985,-48.985]]
 # Bottom3 is a108mm open tray with its own annotated8mmcase, not a54module.
 shell=box(w,h,8,r=5.06).cut(box(w-2.6,h-2.6,7.1,z=1.2,r=3.76));shell=ring_holes(shell,bores,1.5,9,-.5)
 for x,y in bores:
  boss=cyl(3.4,5.9,x=x,y=y,z=1.2).cut(cyl(1.5,9,x=x,y=y,z=-.1));shell=shell.union(boss)
  shell=shell.cut(cyl(3,1.5,x=x,y=y,z=-.1))
 # Two true top-wall apertures align with their independently placed sockets.
 for x in[-8.6,8.6]:shell=shell.cut(box(11.2,6.0,8.5,x=x,y=53.3,z=-.1))
 shell=shell.cut(box(6.2,3.6,3.4,y=-53.6,z=4.7))
 # Rear keyholes are visible openings through the estimated thin tray floor.
 for y in[37.8,-16.2]:shell=shell.cut(cyl(2.7,1.6,y=y,z=-.1)).cut(box(2.6,5.2,1.6,y=y+2.1,z=-.1,r=1.1))
 shell=shell.cut(box(3.4,6.4,1.6,x=9.7,y=37.9,z=-.1,r=.5))
 base.append(add(a,'bottom3-tray',shell,'shell',gray,refs,'Own53.95x108.03,8case/12.5whole,R5.06,8Phi3/Phi6 rear counterbores and44/10/44grid.1.3wall/1.2floor/bossheight/keyhole depths estimated; originalCAD absent. Grove apertures are open; no hidden battery/magnet volume invented.'))
 for x in[-18.4,18.4]:
  for y in[41.6,-42.8]:base.append(add(a,f'bottom3-rear-dark-region-{x}-{y}',cyl(3.8,.12,x=x,y=y,z=-.12),'component','#171a18',['photo-6','dimensions-bottom3'],'Upperpair visible black in ownphoto6; lowerpair outlines shown in ownrear drawing and hidden by dock in photo6. Lowerfinish/diameter/depth are bounded sameSKU estimates, not directly photographed. Magnet bulk/material/attachment and field unknown; no empty throughhole.'))
 base.append(add(a,'battery-switch-slider',box(1.9,2.7,.65,x=9.7,y=37.9,z=.05,r=.2),'component',black,['photo-6'],'Visible battery switch slider recessed inside its own rear opening; current state/hidden mechanism and electric behavior not simulated.'))
 for i in range(4):base.append(add(a,f'bottom3-rear-charge-pad-{i}',cyl(.65,.1,x=-3.75+i*2.5,y=-47.2,z=-.1),'component','#b2a57c',['dimensions-bottom3','photo-5'],'One of4rear docking contactfaces shown by own drawing; diameter/placement/.10mm face thickness and metalfinish are estimates, not photographed rearfinish or hidden spring/shaft. Frontphoto shows corresponding contactstrip, no continuity/extraelectrical interface inferred. Localpin1/routing/current unknown.',material={'metalness':.6,'roughness':.45}))
 # One visible top board only; its opposite face stays explicitly UNKNOWN.
 pcb=box(49.6,49.6,.8,y=27.2,z=7.1,r=3.1)
 pcb=ring_holes(pcb,[(x,y)for x in[-22,22]for y in[49.015,5.015]],1.53,1.2,6.9)
 board.append(add(a,'faces-main-pcb-carrier',pcb,'pcb','#202724',refs,'Own source-bounded frontboard carrier49.6x49.6/.8thickness/Z estimated. Corner openings shown independently; hidden outline/layers/routing/backside/heights unknown, not boardCAD.'))
 main=a.crop('main-pcb-visible',5,[560,255,1040,740],size=[49.6,49.6]);uv=[1/49.6,0,.5,0,1/49.6,.5]
 for i,region in enumerate([rect(-15.3,-17.5,15.3,18.8),rect(-23.4,-16.2,-15.3,17.6)]):board.append(photo(a,'main-pcb-own-'+str(i),main,region,[0,27.2,7.915],uv,['photo-5']))
 lowerPrint=polygon_box(-21.7,-21.7,21.7,21.7).buffer(3.0,quad_segs=32).intersection(polygon_box(-24.4,-24.4,24.4,-17.5))
 for x,radius in [(-22,1.6),(22,1.6),(-18.2,1.8),(18.2,1.8)]:lowerPrint=lowerPrint.difference(Point(x,5.015-27.2).buffer(radius,quad_segs=32))
 for i,region in enumerate([lowerPrint]if lowerPrint.geom_type=='Polygon'else lowerPrint.geoms):board.append(photo(a,'main-pcb-own-lower-print-'+str(i),main,[list(x)for x in list(region.exterior.coords)[:-1]],[0,27.2,7.915],uv,['photo-5'],holes=[[list(x)for x in list(r.coords)[:-1]]for r in region.interiors]))
 unknown_texture(a.out/'project-unknown.png');a.derived.append(dict(id='main-pcb-unknown-back',kind='label',texture='project-unknown.png',geometry=dict(sizeMm=[25,5.3],centerMm=[0,27.2,7.095],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='Project UNKNOWN disclosure directly on the supported true reverse of the estimated visible carrier, not manufacturer printing. Deterministic project bitmap, no OSfont. HiddenPCB layout/layers/components remain unknown.'));board.append('main-pcb-unknown-back')
 # Thirty male contacts follow the actual single2x15bank on the right.
 mainbody=box(5.08,38.1,2.0,x=18.47,y=26.18,z=7.9);board.append(add(a,'mbus-2x15-male-body',mainbody,'component',black,['photo-5','photo-9','dimensions-bottom3'],'One2x15bank,2.54pitch/sourcecount; x17.2/19.74 and z7.9body/12.5tip are bounded own-photo/drawing allocations. Localpin1, mating orientation/depth and tolerances unknown.'))
 for col,x in enumerate([17.2,19.74]):
  for i in range(15):board.append(add(a,f'mbus-contact-{col}-{i}',box(.6,.6,2.6,x=x,y=8.4+i*2.54,z=9.9),'component',metal,['photo-5','photo-9'],'Visible square male tip, not a hostconnection or inferred numbered pin.',material={'metalness':.7,'roughness':.35}))
 for i,(x,color)in enumerate([(-8.6,'#171b19'),(8.6,'#0ca7c8')]):
  name=a.grove('port-b-gpio'if i==0 else'port-c-uart',[x,54.015,5.6],rotation=[-math.pi/2,0,0],color=color,photo=5);board.append(name);part=a.derived[-1];assert part['id']==name;part['housingVariant']='open-roof';part['sourceIds']+=['photo-6','dimensions-bottom3'];part['notes']='Ownphoto6 rear U-profile and frontphoto9 two distinct4contact Grove sockets. Openroof is on world-Z side; owncase end slots expose it. Hiddendepth/fit/localpin1 remain unknown; no enabled electrical or cable approval.'
 board.append(add(a,'rgb-io-selector',box(2.6,4.0,1.1,x=8.1,y=39.1,z=7.9,r=.2),'component',black,['photo-5'],'Visible two-position RGB host-IO switch envelope and slider; actual contact mechanism and guest switching not implemented.'))
 for x in[-18.2,18.2]:
  for y in[49.015,5.015]:board+=source_head(a,f'main-visible-head-{x}-{y}',[x,y,7.9],5,[605,271,638,306])
 # Lower visible charger board is a bounded separate region, no hiddenboardfill.
 lower=box(49.6,17.36,.8,y=-6.25,z=3.0,r=1.2)
 for x in[-22,22]:lower=lower.cut(cyl(3.55,1.2,x=x,y=-4.985,z=2.8))
 charge.append(add(a,'visible-charger-pcb-carrier',lower,'pcb','#252b28',['photo-5','photo-4'],'Finite exposed lowercharger-board carrier with ownsource visible side notches around the2casebosses; not genericPCB holes inferred only from casegrid or hiddenboard beneath pouch. .8thickness/Z/3.55notchradius estimated; schematic gives nets notPCBshape.'))
 lowertex=a.crop('charger-pcb-visible',5,[560,737,1040,905],size=[49.6,17.36]);uv=[1/49.6,0,.5,0,1/17.36,.5]
 carrier=polygon_box(-23.6,-7.48,23.6,7.48).buffer(1.1,quad_segs=32)
 for x in[-22,22]:carrier=carrier.difference(Point(x,1.265).buffer(3.63,quad_segs=32))
 for i,bounds in enumerate([[-23.3,-7.9,23.3,-4.1],[-23.3,-4.1,-15.4,6.5],[15.4,-4.1,23.3,6.5]]):
  clipped=carrier.intersection(polygon_box(*bounds))
  for n,region in enumerate([clipped]if clipped.geom_type=='Polygon'else clipped.geoms):charge.append(photo(a,f'charger-pcb-own-{i}-{n}',lowertex,[list(x)for x in list(region.exterior.coords)[:-1]],[0,-6.25,3.815],uv,['photo-5'],holes=[[list(x)for x in list(r.coords)[:-1]]for r in region.interiors]))
 charge.append(add(a,'faces-2x11-male-body',box(27.94,5.08,2,y=-5.2,z=3.8),'component',black,['photo-5','dimensions-bottom3'],'One2x11Facespanel male bank,22 contacts total,2.54pitch. Depth/height are own bounded estimates; no localpin1/mating or live panel connection.'))
 for i in range(11):
  for row,y in enumerate([-6.47,-3.93]):charge.append(add(a,f'faces-contact-{row}-{i}',box(.6,.6,2.6,x=-12.7+i*2.54,y=y,z=5.8),'component',metal,['photo-5'],'Visible square male contact only; physical numbering unverified.',material={'metalness':.7,'roughness':.35}))
 charge.append(add(a,'visible-fpc-link',box(16.6,1.5,1.3,y=1.1,z=4.1),'component','#b9bbb3',['photo-5'],'Own source-visible FPCconnector envelope only; internal contact count, flexroute/backside/fit unverified.'))
 # Source visible pouch appearance on an explicitly estimated envelope.
 charge.append(add(a,'pouch-unknown-envelope',box(37.4,30,6.9,x=3,y=-29,z=1.2,r=.55),'component','#a7aba6',['photo-5','dimensions-bottom3'],'Visible pouch bounds from ownphoto only. Floor-supported6.9mm envelope is an uncalibrated UNKNOWN proxy allocation, not actual cell thickness/hidden profile/protection/wires or manufacturer503040 dimensional certification.'))
 battery=a.crop('visible-pouch-foil',5,[650,901,1009,1190],size=[37.4,30]);charge.append(photo(a,'visible-pouch-own-face',battery,rect(-18.55,-14.8,18.55,14.8),[3,-29,8.115],[1/37.4,0,.5,0,1/30,.5],['photo-5']))
 # Only visibleRGBpackage strips, their chain order/hidden routes are unknown.
 for x in[-25.0,25.0]:
  for i in range(5):charge.append(add(a,f'visible-side-rgb-{x}-{i}',box(1.0,2.1,1.2,x=x,y=8.5+i*8.2,z=4.7),'component','#f1eee2',['photo-0','photo-1'],'Five source-declared SK6812 per side. Envelope placement estimated from own side strip; individual die/chainorder/optics and guestlight behavior unknown.'))
 # Included Charging3 has its own85.37mm Lprofile, not a cloned Bottom3case.
 dx,dy=80,-11.33;dw,dh=54.07,85.37;dockBase=box(dw,dh,9,x=dx,y=dy,r=4.95);rearHoles=[(dx+x,dy+y)for x in[-21,21]for y in[-27.5,27.5]];dockBase=ring_holes(dockBase,rearHoles,1.25,10,-.5)
 for x,y in rearHoles:dockBase=dockBase.cut(cyl(2.75,.8,x=x,y=y,z=-.1))
 # Front and back drawing show the aligned32mm-pitch mounting apertures.
 for x in[-16,16]:dockBase=dockBase.cut(cyl(2.1,10,x=dx+x,y=-24.685,z=-.1)).cut(cyl(4,1.1,x=dx+x,y=-24.685,z=8.0))
 for y in[10.0,-31.0]:dockBase=dockBase.cut(cyl(2.7,1.3,x=dx,y=y,z=-.1)).cut(box(3.4,5.5,1.3,x=dx,y=y+2.3,z=-.1,r=1.3))
 dock.append(add(a,'charging3-rear-body',dockBase,'shell',gray,['dimensions-charging3','photo-3','photo-6','photo-8'],'Own54.07x85.37x9body,R4.95,42x55reargrid/Phi2.5,Phi5.5recess;32pitchfrontPhi4.2/Phi8 apertures. Recess/keyhole depth/hiddenribs and exact matingfit estimated; electrical dock internals remain unknown.'))
 lip=box(dw,9.0,25.6,x=dx,y=-49.515,r=1.6).cut(box(5.27,10,11.0,x=dx,y=-49.515,z=15.1,r=.4));lip=lip.cut(usb_profile(9,3.6,4.2,dx,-54.5,11.5))
 # The actual own dimension-sheet M5 outlines, not a substitute system font.
 drawing=np.array(Image.open(a.src/'reference-charging3-dimension.png').convert('L'));glyphs=[]
 for crop in [[2280,470,2500,738],[2730,470,2915,738]]:
  x0,y0,x1,y1=crop;mask=np.where(drawing[y0:y1,x0:x1]<100,255,0).astype('uint8');contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);contour=max(contours,key=cv2.contourArea);points=cv2.approxPolyDP(contour,.35,True)[:,0,:];mapped=[[dx+(float(x+x0)-2601.5)*54.07/961,(862-float(y+y0))*25.6/453]for x,y in points];lip=lip.cut(cq.Workplane('XZ').polyline(mapped).close().extrude(.25).translate((0,-53.82,0)));glyphs.append(dict(sourceCropXYXY=crop,sourcePointsPx=[[int(x+x0),int(y+y0)]for x,y in points],mappedXZMm=mapped))
 write(a.out/'charging3-own-m5-trace.json',dict(sourceId='dimensions-charging3',sourceSha256=sha(a.src/'reference-charging3-dimension.png'),threshold=100,method='Own frontlip drawing external glyph contours only; largest RETR_EXTERNAL/DP.35px, literal calibrated page frontview54.07x25.6 allocation. Recessdepth.195mm estimated, no font/related-SKU tracing.',glyphs=glyphs));dock.append(add(a,'charging3-bottom-lip',lip,'shell',gray,['dimensions-charging3','photo-3','photo-7','photo-8'],'OwnLdock maximum25.6mm,5.27centerfork at top15.1. Actual own drawing M5 glyphs recessed.195mm estimated; USB-C aperture open9x3.6mm envelope/depth estimated, no validated USBmating.'))
 source=np.array(Image.open(a.source_photo(3)).convert('RGBA'));quad=np.array([[336,542],[745,367],[1018,691],[590,881]],dtype='float32');target=np.array([[0,0],[511,0],[511,511],[0,511]],dtype='float32');H=cv2.getPerspectiveTransform(quad,target);paper=Image.fromarray(cv2.warpPerspective(source,H,(512,512),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)));alpha=Image.new('L',(512,512),0);ImageDraw.Draw(alpha).rounded_rectangle([0,0,511,511],radius=14,fill=255);paper.putalpha(alpha);paper.save(a.out/'charging3-own-paper.webp',lossless=True);a.textures.append(dict(file='charging3-own-paper.webp',sourceId='photo-3',sourceQuadPx=quad.tolist(),homographySourceToTexture=H.tolist(),physicalSizeMm=[49,49],centerMm=[dx,4.9,9.015],method='Own whitepaper only, linearprojective registration; approximate49±1.5mm size/position, sourcegreyplastic/background excluded; alphaedge14px.'));a.derived.append(dict(id='charging3-own-paper',kind='label',texture='charging3-own-paper.webp',geometry=dict(sizeMm=[49,49],centerMm=[dx,4.9,9.015]),basis='image-measurement',sourceIds=['photo-3','dimensions-charging3'],notes='Finite actual own M5STACKwhitepaper on supported49mm central plate; clear of two mounting apertures and lip. Size/placement±1.5mm estimated; source gray shell is not stretched assticker.'));dock.append('charging3-own-paper')
 # A recessed USB-C sleeve with an actual openmouth and bounded tongue.
 sleeve=usb_profile(8.7,3.3,2.8,dx,-54,11.5).cut(usb_profile(7.5,2.1,3.0,dx,-54.1,11.5));dock.append(add(a,'charging3-usbc-sleeve',sleeve,'component','#777e79',['photo-7'],'Own source-visible oval open sleeve only; USBpin count/CC/data routing unknown. No data or electrical connection anchor.',material={'metalness':.5,'roughness':.45}));dock.append(add(a,'charging3-usbc-tongue',box(5.2,1.6,.55,x=dx,y=-52.6,z=11.225,r=.2),'component','#292e2c',['photo-7'],'Recessed dark tongue envelope; no fabricated USBcontact numbering.'))
 # Four distinct pogo contacts, not one metal/bar pad. No connection enabled.
 for i in range(4):dock.append(add(a,f'charging3-pogo-{i}',cyl(.65,1.2,x=dx-3.75+i*2.5,y=-39.5,z=9),'component','#b5a16b',['photo-3','dimensions-charging3'],'One of4ownvisible pogo tips. Positions/diameter/height estimates; spring/body/contact numbering/routing/current unknown.',material={'metalness':.65,'roughness':.4}))
 for x in[-20.2,20.2]:
  for y in[24.0,-47.9]:dock.append(add(a,f'charging3-rear-dark-region-{x}-{y}',cyl(3.9,.15,x=dx+x,y=y,z=-.15),'component','#161a18',['photo-6'],'Own visible opaque rear pad only; hidden magnet bulk/material and fields unknown.'))
 for x,y in rearHoles:dock+=source_head(a,f'dock-visible-head-{x}-{y}',[x,y,.7],6,[578,651,612,685],back=True)
 groups=[group('bottom3-tray-inspection',base,[-60,0,-12],refs,'Temporary source-case viewing offset, not physical disassembly/fit.'),group('main-board-inspection',board,[0,0,22],['photo-5'],'Own upperboard/sourceheads/ports move together; hiddenstackup unknown.'),group('charger-inspection',charge,[0,0,10],['photo-5'],'Own visible lowerboard/pouch resources stay together; hidden battery/wires unknown.'),group('charging3-inspection',dock,[18,0,0],['photo-3','dimensions-charging3'],'Included functionaldock retained in all views; detached layout is not charging/mating execution.')]
 a.anchors.extend([dict(id='mbus-visual-bank',type='M-Bus-2x15',centerMm=[18.47,26.18,12.5],allowConnections=False,sourceIds=['photo-5','dimensions-bottom3'],pinOrderStatus='Unknown localpin1/matingfit; sourcehostnet tables separate'),dict(id='faces-visual-bank',type='Faces-2x11',centerMm=[0,-5.2,8.4],allowConnections=False,sourceIds=['photo-5'],pinOrderStatus='Unknown localpin1/matingfit'),dict(id='charging3-visual-pogo',type='charging-pogo-4',centerMm=[dx,-39.5,10.2],allowConnections=False,sourceIds=['photo-3'],pinOrderStatus='Unknown localpin1/mating/current')])
 a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['completeness']=a.plan['modelCompleteness'];m['presentation']['focusTargets']=[dict(id='pcb-unknown',label='PCB UNKNOWN',partId='main-pcb-unknown-back')];m['presentation']['includedResources']=[dict(id='charging3',parts=dock,nominalDimensionsMm=[54.07,85.37,25.6],pose='detached visualization only')];m['provenance']['cadStatus']='No accepted exactA168 manufacturerCAD; independent own Bottom3 and Charging3 drawings/photographs. RelatedA014-D/K005 are not substituted.';m['provenance']['sourceLicense']='Official photographs/drawings have no independently verified redistribution license; not relicensed as projectMIT. No externalCAD geometry used.';m['provenance']['generator']=dict(file='tools/rebuild-m5-a168-20261130.py',sha256=sha(__file__),planFile='model-plan.json',planSha256=sha(a.src/'model-plan.json'),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(ROOT/'tools/accessory_expansion_asset.py'));write(path,m);return dict(id=ID,modelSha256=sha(path),geometrySha256=sha(a.out/'geometry.bin'),nativeManufacturerFacets=0,partial=True,behavior=False)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir()),'Use empty output';print(json.dumps(build(a.output)))
