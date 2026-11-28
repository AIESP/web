"""Source-specific draft geometry builders, mm. All hidden details are estimates.

Registration is supplied explicitly from each freshly acquired source image.
This module never invents source receipts or treats schematic nets as PCB CAD.
"""
import math
import numpy as np
from shapely.geometry import Point,Polygon,box
def rings(p):return dict(outlineMm=[list(q)for q in list(p.exterior.coords)[:-1]],holesMm=[[list(q)for q in list(h.coords)[:-1]]for h in p.interiors])
def bx(size,c,r=0,cuts=None):return dict(kind='box',sizeMm=list(size),centerMm=list(c),**({'radiusMm':r}if r else{}),**({'cuts':cuts}if cuts else{}))
def cy(r,h,c,rot=None,cuts=None):return dict(kind='cylinder',radiusMm=r,heightMm=h,centerMm=list(c),**({'rotationDegrees':rot}if rot else{}),**({'cuts':cuts}if cuts else{}))
def add(p,name,shape,role='component',color='#222b25',photo=0,metal=False,notes=''):
 p['geometry'].append(dict(name=name,kind='shape',shape=shape,role=role,color=color,material=dict(metalness=.75 if metal else 0,roughness=.4 if metal else .72),basis='image-measurement',sourceIds=['official-docs','photo-'+str(photo)],notes=notes or'Own exactSKU photo/dimension-constrained estimate. Hidden stackup/height/supplier/depth/fit unknown.'))
def imagefile(p,n):return next(s['archiveName']for s in p['provenance']['sources']if s['id']=='photo-'+str(n))
def pcb(p,name,region,c,thick=1,color='#202920',side='back',offset=(0,0),label=(16,3),rotation=None):
 b=region.bounds;p['derivedParts'].append(dict(id=name,kind='pcb-placeholder',color=color,geometry=dict(sizeMm=[2*max(abs(b[0]),abs(b[2])),2*max(abs(b[1]),abs(b[3])),thick],shape='polygon',**rings(region),centerMm=list(c),labelSide=side,labelSizeMm=list(label),labelOffsetMm=list(offset),**({'rotation':rotation}if rotation else{})),basis='unknown-layout',sourceIds=['official-docs','photo-0'],notes='Board outline/height is explicit source-constrained estimate; UNKNOWN indicates missing PCB engineering/stackup, not physical print.'))
def surface(p,name,n,region,uv,c=(0,0,0),side='front',texture=None,rotation=None):
 if region.geom_type=='MultiPolygon':
  for i,q in enumerate(region.geoms):surface(p,name+'-'+str(i),n,q,uv,c,side,texture,rotation)
  return
 p['derivedParts'].append(dict(id=name,kind='photo-surface',texture=texture or imagefile(p,n),geometry=dict(**rings(region),uvFromMm=list(uv),side=side,centerMm=list(c),**({'rotation':rotation}if rotation else{})),basis='image-measurement',sourceIds=['official-docs','photo-'+str(n)],notes='Own original pixels clipped to this surface only; no hidden PCB/layout/height/color or calibrated1:1camera acceptance.'))
def label(p,name,n,quad,size,c,rot):
 file=name+'.webp';p['textureSources'].append(dict(file=file,sourceId='photo-'+str(n),sourceFile=imagefile(p,n),quad=quad,pixels=[max(128,int(size[0]*25)),max(128,int(size[1]*25))]));p['derivedParts'].append(dict(id=name,kind='label',texture=file,geometry=dict(sizeMm=size,centerMm=c,rotation=rot),basis='image-measurement',sourceIds=['photo-'+str(n),'official-docs'],notes='Own physical source paper/marking face, four measured image corners. Position/thickness/backing estimate; source pixels not invented.'))
def frame(p,height,cuts=(),floor=False,radius=3):
 outer=bx([54,54,height],[0,0,height/2],radius)
 inner=bx([50.8,50.8,height+2],[0,0,height/2+(2.3 if floor else 0)],3.4 if radius==5 else 2)
 outer['cuts']=[inner,*cuts]
 add(p,'main-body-shell',outer,'shell','#b8beb4',0)
 for x in[-22,22]:
  for y in[-22,22]:
   cut=cy(1.5,height+1,[x,y,height/2]);body=cy(2.6,height,[x,y,height/2],cuts=[cut]);web=bx([4.4,3.5,height],[24.4 if x>0 else-24.4,22.5 if y>0 else-22.5,height/2],cuts=[cut]);support=dict(kind='compound',children=[body,web])
   if radius==5:
    wx,wy=23.2 if x>0 else-23.2,22.5 if y>0 else-22.5;foot=Point(x,y).buffer(2.6,resolution=32).union(box(wx-1.8,wy-1.75,wx+1.8,wy+1.75));support=dict(kind='polygon',**rings(foot),heightMm=height,centerMm=[0,0,height/2],cuts=[cut])
   add(p,f'mount-boss-{x}-{y}',support,'shell','#b8beb4',0,notes='Source mountingcorner/post withØ3hole; hidden web/thickness estimates keep support physicallyattached toframe, not CAD or mechanicalfit acceptance.')
 for part in p['geometry']:
  if part['role']=='shell':part['sourceIds']=list(dict.fromkeys([*part['sourceIds'],p['dimensions'].get('sourceId','official-docs')]))
 p['sourceCaseDimensionsMm']=[54,54,height]
def board(p,top,offset=(0,16),label=(16,3),region=None):
 region=region or box(-25.4,-25.4,25.4,25.4)
 for x in[-22,22]:
  for y in[-22,22]:region=region.difference(Point(x,y).buffer(1.5,resolution=24))
 pcb(p,'pcb-main',region,[0,0,top-.5],offset=offset,label=label)
 return region
def bus(p,top,pass_through=True):
 pose=p.get('photoCalibration',{}).get('mbusPose',{});assert 'topCenterX'in pose,'Own observed upper datum required; no generic MBus coordinate fallback';top_x=pose['topCenterX']
 add(p,'mbus-top-carrier',bx([5.2,38.1,2.2],[top_x,0,top+1.1],.15),'connector','#202620',0)
 if pose.get('topSourceIds'):p['geometry'][-1]['sourceIds']=pose['topSourceIds']
 if pass_through:
  assert all(k in pose for k in['bottomCenterX','bottomBodyHeightMm','bottomSourceIds']),'Own observed lower datum/height/source required; no21.6 fallback'
  bottom_x=pose['bottomCenterX'];height=pose['bottomBodyHeightMm'];under=top-1;center=under-height/2;assert 0<height<=under,'Estimated socket must fit its own case/PCB envelope'
  wells=[bx([.95,.95,height+.3],[bottom_x+r*1.27,(i-7)*2.54,center-.65])for i in range(15)for r in[-1,1]]
  add(p,'mbus-bottom-socket',bx([5.2,38.1,height],[bottom_x,0,center],.15,wells),'connector','#202620',0,notes='Own backsource visiblewell XY fit; estimated blindbody reaches ownPCB underside. Face differs inZ from sourcehole referenceplane; uncalibrated camera/parallax, no manufacturerPN/pin1/stackfit or cableanchor.');p['geometry'][-1]['sourceIds']=pose['bottomSourceIds']
 for i in range(15):
  for r in[-1,1]:
   x,y=top_x+r*1.27,(i-7)*2.54;add(p,f'mbus-pin-{i}-{r}',bx([.6,.6,4.3],[x,y,top+3.35]),'connector-contact','#b4b6a4',0,True)
   if pose.get('topSourceIds'):p['geometry'][-1]['sourceIds']=pose['topSourceIds']
   if pass_through:
    add(p,f'mbus-socket-contact-{i}-{r}',bx([.35,.35,1.45],[bottom_x+r*1.27,y,under-.725]),'connector-contact','#aaa98d',0,True,notes='Own estimated lower30contact columns share sourcefit bodydatum; hidden contactrear reaches PCBunderside for visual continuity, not electrical/stackfit certification.');p['geometry'][-1]['sourceIds']=pose['bottomSourceIds']
def grove(p,name,c,axis,color,photo,width=11.2):
 # Independent open throat and four contacts; no automatic mating anchor.
 x,y,z=c;rot=[0,0,-90]if axis=='x'else[0,0,0]
 shape=bx([width,8.2,5.2],[0,0,0],.2,[bx([9.4,8.3,3.6],[0,-1.0,0]),bx([4.5,8.3,1.6],[0,-1,-2.3])]);shape['rotationDegrees']=rot;shape['centerMm']=[x,y,z]
 # Cuts are in world coords in the CAD contract; transform them explicitly.
 for cut in shape['cuts']:
  cx,cy_,cz=cut['centerMm'];cut['centerMm']=[x+cy_,y-cx,z+cz]if axis=='x'else[x+cx,y+cy_,z+cz];cut['rotationDegrees']=rot
 add(p,name,shape,'connector',color,photo)
 for i in range(4):
  at=[x+.9,y+(i-1.5)*2,z+.45]if axis=='x'else[x+(i-1.5)*2,y+.9,z+.45];size=[5.8,.45,.45]if axis=='x'else[.45,5.8,.45];add(p,name+'-contact-'+str(i),bx(size,at),'connector-contact','#c5c0a0',photo,True)
def dc(p,c,axis,photo):
 x,y,z=c;rot=[0,90,0]if axis=='x'else[90,0,0];cut=cy(2.45,12,c,rot);mouth=cy(3.45,5,c,rot,[cut]);add(p,'dc-jack-mouth',mouth,'connector','#17201a',photo)
 pin=[x+1,y,z]if axis=='x'else[x,y+1,z];add(p,'dc-jack-center',cy(.65,3,pin,rot),'connector-contact','#aaa889',photo,True)
 cen=[x+5,y,z]if axis=='x'else[x,y+5,z];sizes=[9,9,10]if axis=='x'else[9,9,10];add(p,'dc-jack-internal-body',bx(sizes,cen,.2,[cy(2.45,20,c,rot)]),'connector','#18221a',photo)
def terminal(p,count,c,axis,photo):
 x,y,z=c;w=count*3.96+1.6;rot=[0,0,90]if axis=='x'else[0,0,0];shape=bx([w,10,7.2],[x,y,z],.15);shape['rotationDegrees']=rot;size=[10.2,w-1.2,5.0]if axis=='x'else[w-1.2,10.2,5.0];cc=[x-1.7,y,z]if axis=='x'else[x,y-1.7,z];shape['cuts']=[bx(size,cc),bx([10.2,2.2,1]if axis=='x'else[2.2,10.2,1],[cc[0],cc[1],z-3])];add(p,'ht396-fixed-header',shape,'connector','#df8a42',photo)
 for i in range(count):
  at=[x,y+(i-(count-1)/2)*3.96,z]if axis=='x'else[x+(i-(count-1)/2)*3.96,y,z];add(p,'ht396-contact-'+str(i),bx([6,.6,.6]if axis=='x'else[.6,6,.6],at),'connector-contact','#b4b59e',photo,True)
def case_group(p,offset):
 names=[q['name']for q in p['geometry']if q['role']=='shell']+[q['id']for q in p['derivedParts']if q['kind']=='label'and q['id']not in['blower-hub-label','qr-scan-paper','adapter-3pin-switch-print']]
 p['presentation']['inspectionGroups']=[dict(id='case-frame',parts=names,offsetMm=[0,0,-offset],sourceIds=['official-docs','photo-0'],notes='Case and attached own papers move rigidly for inspection only; soldered parts fixed, physical teardown sequence unknown.')]
def rca(p,s):
 cuts=[cy(4.7,10,[-27,y,6.45],[0,90,0])for y in[14,0,-14]]+[bx([11.8,10,5.8],[-8.9,-27,10.3]),cy(3.7,10,[0,-27,9.7],[90,0,0]),cy(3.6,10,[11,-27,10.1],[90,0,0])]
 frame(p,13.2,cuts);region=board(p,14.2,(1,20));bus(p,14.2)
 for part in p['geometry']:
  if part['role']=='shell':part['color']='#222824'
 for i,(y,col)in enumerate(zip([14,0,-14],['#d1b82a','#e1e0cc','#ad2924'])):
  add(p,f'rca-{i}-outer',cy(4.5,9.2,[-27.6,y,6.45],[0,90,0],[cy(3.3,10,[-27.6,y,6.45],[0,90,0])]),'connector','#aca747',5,True)
  add(p,f'rca-{i}-color-insulator',cy(3.25,2,[-30.2,y,6.45],[0,90,0],[cy(1.7,3,[-30.2,y,6.45],[0,90,0])]),'connector',col,5)
  add(p,f'rca-{i}-receiver',cy(1.65,5,[-28.6,y,6.45],[0,90,0],[cy(.8,6,[-28.6,y,6.45],[0,90,0])]),'connector-contact','#b5b28b',5,True)
  add(p,f'rca-{i}-inner-seat',bx([4.5,9,8.4],[-23.35,y,9],.2,[cy(.85,5,[-23.35,y,6.45],[0,90,0])]),'connector','#1c241d',5)
 grove(p,'port-c',[-8.9,-22.9,10.3],'y','#1680ad',3,width=10.7);dc(p,[0,-22.5,9.7],'y',3);add(p,'audio-trs-mouth',cy(3.2,7,[11,-23.5,10.1],[90,0,0],[cy(1.9,9,[11,-23.5,10.1],[90,0,0])]),'connector','#202720',3)
 add(p,'audio-trs-internal-body',bx([7,10,8],[11,-21,9],.2,[cy(1.9,8,[11,-25,10.1],[90,0,0])]),'connector','#19231b',6,notes='Own source rear blackTRS socket envelope. Estimated recessedclosed rear, not a pipe through fullunit/rearvent; hiddencontact/seat/depth unverified.')
 dcbody=next(q for q in p['geometry']if q['name']=='dc-jack-internal-body');dcbody['shape'].update(sizeMm=[9,9,7.3],centerMm=[1.2,-17.5,9.55]);next(q for q in p['geometry']if q['name']=='dc-jack-mouth')['shape']['centerMm']=[0,-24.2,9.7];pin=next(q for q in p['geometry']if q['name']=='dc-jack-center');pin['shape'].update(heightMm=6.5,centerMm=[0,-19.75,9.7])
 add(p,'dc-jack-front-seat',bx([9.4,1,7.3],[1.2,-26.5,9.55],.15,[cy(2.6,3,[0,-26.5,9.7],[90,0,0])]),'connector','#19231b',3,notes='Own modelsize orthographic source shows DCaxis0 and asymmetric rectanglecenter+1.2. Face/hidden depth estimate, no verified plugfit.')
 add(p,'dc-jack-rear-insulator',bx([8.6,1,6.9],[1.2,-16,9.55],.1),'connector','#18221a',6,notes='Estimated finite rear socket insulation supporting centerpin, not a fully open tube through the rear grille. Hiddendepth/contacts/physicalfit unknown.')
 for name,c,size in[('pcm5102-dac',[-9,2,11.8],[9,5,1.4]),('buck-regulator',[2,-7,11.5],[5,5,1.6]),('buck-inductor',[0,-15,11],[7,7,4])]:add(p,name,bx(size,c,.15),'component','#273027',5)
 for name,x in[('capacitor-left',-12),('capacitor-right',12)]:add(p,name,cy(3.4,6,[x,-12,9.5]),'component','#788274',5,True)
 case_group(p,24);return region
def fan(p,s):
 grille=[bx([5,1.0,3],[-27,float(y),4.1])for y in np.linspace(-19,19,20)];guides=[cy(.85,6,[x,side*27,3.3],[90,0,0])for side in[-1,1]for x in[-14,14]]+[cy(1.7,6,[.8,side*27,4.95],[90,0,0])for side in[-1,1]]+[bx([3.4,6,3.3],[.8,side*27,6.6])for side in[-1,1]];frame(p,6.6,[*grille,*guides],radius=5);p['photoCalibration']['case-outline']=dict(outerRadiusMm=5,outerBasis='official',sourceIds=['reference-1','technical-image-0'],innerRadiusMm=3.4,innerBasis='image-measurement estimate',sideHoleCentersX=[-14,14],sideHoleZ=3.3,sideHoleRadiusMm=.85,sideHoleBasis='image-measurement estimate from own scaled drawing',uGuideCenterX=.8,uGuideRadiusMm=1.7,uGuideBasis='image-measurement estimate, +/-0.4mm; no physicalfastenerfit');r=board(p,7.6,(-8,-20),(18,2.8),box(-25.4,-25.4,25.4,25.4).difference(Point(-9.75,1.25).buffer(9.75,resolution=64)));bus(p,7.6)
 cx,cy_=-9.75,1.25;circle=Point(cx,cy_).buffer(15,resolution=64);outline=box(cx-15,cy_-15,cx,cy_+15).union(circle.intersection(box(cx,cy_-16,cx+16,cy_+16)))
 def layer(name,region,z,h,col,metal=False):add(p,name,dict(kind='polygon',**rings(region),heightMm=h,centerMm=[0,0,z],cuts=[dict(kind='polygon',outlineMm=hole,heightMm=h+.5,centerMm=[0,0,z])for hole in rings(region)['holesMm']]),'component',col,8,metal)
 layer('blower-rear-metal-cover',outline.difference(Point(cx,cy_).buffer(10.5,resolution=64)),2.775,.35,'#aeb7aa',True);layer('blower-front-casing',outline.difference(Point(cx,cy_).buffer(10.5,resolution=64)),6.475,.25,'#1b241c');layer('blower-volute-edge',outline.difference(outline.buffer(-.55)),4.6,3.3,'#202720');add(p,'blower-hub',cy(6.8,2.9,[cx,cy_,5]),'component','#202720',6)
 for i in range(27):
  angle=i*2*math.pi/27;pts=[]
  for radius,a in[(6.85,angle),(10.2,angle+.21),(10.2,angle+.28),(6.85,angle+.07)]:pts.append([cx+radius*math.cos(a),cy_+radius*math.sin(a)])
  add(p,'blower-vane-'+str(i),dict(kind='polygon',outlineMm=pts,heightMm=2.7,centerMm=[0,0,5.1]),'component','#1a231c',6)
 p['photoCalibration']['blower']=dict(axisMm=[cx,cy_],manualSizeMm=[30,30,4],vaneCount=27,grilleSlotCount=20,estimated=True)
 label(p,'fan-side-paper',5,s['sidePaper']['quadPx'],[27.7,4.5],[27.015,6.7,3.3],[math.pi/2,math.pi/2,0]);case_group(p,17);return r
def lan(p,s):
 frame(p,21.5,[bx([10,26,8],[-27,-6.5,12.5]),cy(3.7,10,[-27,14,13.5],[0,90,0]),bx([18,10,14],[-3,-27,13.5])],True);r=board(p,22.5,(0,15),(16,3));bus(p,22.5,False);terminal(p,6,[-22,-6.5,12.5],'x',3);dc(p,[-22.5,14,13.5],'x',3)
 add(p,'rj45-metal-shell',bx([16.8,17,13.8],[-3,-18.5,13.8],.2,[bx([15.8,18,12.8],[-3,-19.5,13.8])]),'connector','#aeb6a9',2,True);add(p,'rj45-inner-housing',bx([15.6,15,12.5],[-3,-19,13.8],.2,[bx([13.9,16,10],[-3,-20,14])]),'connector','#162119',2)
 for i in range(8):add(p,'rj45-contact-'+str(i),dict(kind='rod',startMm=[-3+(i-3.5)*1.02,-19,9.5],endMm=[-3+(i-3.5)*1.02,-25,11],radiusMm=.15),'connector-contact','#b9b287',2,True)
 for name,c,size in[('w5500',[-3,-2,20.7],[7,7,1.4]),('buck-inductor',[8,8,20],[9,9,5]),('buck-package',[-6,10,21],[6,5,2])]:add(p,name,bx(size,c,.1),'component','#253026',7)
 label(p,'lan-side-paper',6,s['sidePaper']['quadPx'],[6.5,8.8],[-15.7,-27.015,10.5],[math.pi/2,0,0]);case_group(p,29);return r

def lan_adapters(p,registrations):
 groups=[]
 for name,cy_ in[('rs485',16),('rs232',-16)]:
  d=registrations['adapters'][name];prefix='adapter-'+name;outline=Polygon(d['outlineMm']);holes=d['holesMm'];assert len(holes)==9 and d['inputPadCount']==4 and d['sidePadCount']==5
  region=outline
  for x,y in holes:region=region.difference(Point(x,y).buffer(.55,resolution=24))
  beforeg=len(p['geometry']);befored=len(p['derivedParts']);pcb(p,prefix+'-pcb',region,[49,cy_,.5],1,color='#c6a32c',side='back',offset=(-1.5,0),label=(10,2.5));next(q for q in p['derivedParts']if q['id']==prefix+'-pcb')['sourceIds']=['official-docs','photo-5'];file=prefix+'-rectified.webp';w,h=d['sourceRectifiedBoundsMm'][2]-d['sourceRectifiedBoundsMm'][0],d['sourceRectifiedBoundsMm'][3]-d['sourceRectifiedBoundsMm'][1];x0,y0,x1,y1=d['sourceRectifiedBoundsMm'];p['textureSources'].append(dict(file=file,sourceId='photo-5',sourceFile=imagefile(p,5),quad=d['sourceQuadPx'],pixels=[600,800]));uv=[.9998/w,0,.0001-x0*.9998/w,0,.9998/h,.0001-y0*.9998/h];visible=region.buffer(-.02)
  for part in d.get('components',[]):
   x,y=part['centerMm'];ww,hh=part['sizeMm'];height=part.get('heightMm',1.4);add(p,prefix+'-'+part['id'],bx([ww,hh,height],[49+x,cy_+y,1+height/2],.08),'component','#253025',5);visible=visible.difference(box(x-ww/2-.1,y-hh/2-.1,x+ww/2+.1,y+hh/2+.1));surface(p,prefix+'-'+part['id']+'-source-face',5,box(x-ww/2+.08,y-hh/2+.08,x+ww/2-.08,y+hh/2-.08),uv,[49,cy_,1+height+.012],texture=file)
  surface(p,prefix+'-known-front',5,visible,uv,[49,cy_,1.012],texture=file)
  for i,(x,y)in enumerate(holes):add(p,prefix+'-pad-'+str(i),cy(.95,.06,[49+x,cy_+y,1.03],cuts=[cy(.55,.3,[49+x,cy_+y,1.03])]),'pcb-pad','#b7bca8',5,True)
  members=[q['name']for q in p['geometry'][beforeg:]]+[q['id']for q in p['derivedParts'][befored:]];groups.append(dict(id=prefix,parts=members,displayCenterMm=[49,cy_],actualInputPadCount=4,actualOutputPadCount=5,sourceIds=['photo-5'],scope='separate-uninstalled-inspection-layout',notes='Own board image/pad pitch, separate physical inspection pose. Hidden PCB engineering/actualmating unverified.'))
 return groups
def qr(p,s):
 cuts=[bx([10,11.7,5.6],[-27,y,10.4])for y in[14.3,0,-14.3]]+[bx([21,10,11],[0,27,7]),cy(3.8,10,[-1,-27,6.6],[90,0,0])]+[cy(1.3,6,[x,side*27,6.6],[90,0,0])for side in[-1,1]for x in[-16,16]];frame(p,13.2,cuts,radius=5);p['photoCalibration']['case-outline']=dict(outerRadiusMm=5,outerBasis='official',sourceIds=['reference-1','technical-image-0'],innerRadiusMm=3.4,innerBasis='image-measurement estimate',sideHoleCentersX=[-16,16],sideHoleZ=6.6,sideHoleCenterBasis='official32mm spacing/6.6mm axis',sideHoleRadiusMm=1.3,sideHoleRadiusBasis='image-measurement estimate +/-0.2mm, not an officialdiameter/acceptedfastenerfit');r=board(p,14.2,(-1,-10),(13,2.8));bus(p,14.2)
 for part in p['geometry']:
  if part['role']=='shell':part['color']='#222824'
 for name,y,col in[('port-c',14.3,'#067aad'),('port-b',0,'#1d2520'),('port-a',-14.3,'#b6302b')]:grove(p,name,[-22.9,y,10.4],'x',col,3)
 dc(p,[-1,-22.5,6.6],'y',8)
 add(p,'qr-engine-body',bx([21.5,16,10],[0,19,7.3],.4,[bx([19.7,15,8],[0,17,6.5])]),'component','#1d251e',5);add(p,'engine-front-faceplate',bx([20.5,.9,10.5],[0,26.55,7],.2,[cy(3.25,3,[0,26.55,9.3],[90,0,0]),bx([5.4,3,4.5],[7,26.55,9.3]),bx([4,3,3.6],[-7,26.55,9.3])]),'component','#19221b',5)
 for name,x,w,col,h in[('scan-secondary-window',7,5.2,'#151f17',4.3),('scan-illumination-window',-7,3.8,'#e7e3b3',3.4)]:add(p,name,bx([w,.9,h],[x,26.55,9.3],.25),'optical-window',col,5)
 add(p,'scan-lens-metal-ring',cy(3.15,1.2,[0,26.3,9.3],[90,0,0],[cy(1.8,2,[0,26.3,9.3],[90,0,0])]),'component','#8b9385',5,True);add(p,'scan-lens-recess',cy(1.8,.4,[0,26.2,9.3],[90,0,0]),'component','#0c140f',5);add(p,'scan-lens-glass',cy(.7,.1,[0,26.45,9.3],[90,0,0]),'optical-window','#173029',5)
 pcb(p,'pcb-engine',box(-10.2,10.5,10.2,25.2),[0,0,2.7],.8,side='back',offset=(0,13.4),label=(14,2.2));add(p,'engine-processor-package',bx([9.4,9.3,1],[0,17,1.8],.1),'component','#252d25',9)
 for i,((ya,za),(yb,zb))in enumerate(zip(s['fpc']['segmentsYZ'],s['fpc']['segmentsYZ'][1:])):
  length=math.hypot(yb-ya,zb-za);q=bx([6.8,length,.16],[0,(ya+yb)/2,(za+zb)/2]);q['rotationDegrees']=[math.degrees(math.atan2(zb-za,yb-ya)),0,0];add(p,'engine-fpc-ribbon-'+str(i),q,'internal-cable','#d3d6c0',6)
 for name,y,z in[('engine-fpc-seat',10,2),('host-fpc-seat',1.5,12.1)]:add(p,name,bx([8,2.5,1.3],[0,y,z],.1),'connector','#c8d0c3',6)
 label(p,'qr-port-strip-paper',3,s['portStrip']['quadApproxPx'],[40,4.8],[-27.015,0,5.2],[math.pi/2,-math.pi/2,0]);label(p,'qr-dc-paper',8,s['dc']['paperQuadApproxPx'],[7.8,10.6],[8.6,-27.015,7.4],[math.pi/2,0,0]);label(p,'qr-scan-paper',5,s['scanPaper']['quadApproxPx'],[19.7,4.6],[0,27.015,4.3],[math.pi/2,math.pi,0]);p['textureSources'][-1].update(includePolygon=s['scanPaper']['quadApproxPx'],excludePolygons=[[[607+54*math.cos(t*math.pi/128),620+54*math.sin(t*math.pi/128)]for t in range(256)]]);case_group(p,23);return r

def dmx(p,s):
 import importlib.util
 from pathlib import Path
 spec=importlib.util.spec_from_file_location('xlr_source',Path(__file__).with_name('source_xlr.py'));mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
 cuts=[cy(11.4,8,[side*27,4.8,14.7],[0,90,0])for side in[-1,1]]+[bx([18,8,8],[0,-27,22]),bx([10.4,8,3.8],[0,-27,16.6]),bx([8,10.5,12],[-27,-12.3,20])];frame(p,26,cuts,True);r=board(p,27,(-3,12),(17,3));bus(p,27,False);mod.source_xlr5_recovered(p)
 q=bx([6,10.2,.5],[28,-9.8,14.2],1.5);q['rotationDegrees']=[90,0,90];add(p,'xlr5-female-push-latch',q,'connector','#b3b9ae',3,True)
 # Embossed metal face uses original cropped pixels on actual metal support.
 p['textureSources'].append(dict(file='xlr5-female-push-source.webp',sourceId='photo-3',sourceFile=imagefile(p,3),cropXYXY=[247,376,311,480],radiusPx=16));p['derivedParts'].append(dict(id='xlr5-female-push-source',kind='label',texture='xlr5-female-push-source.webp',geometry=dict(sizeMm=[5.6,9.7],centerMm=[28.265,-9.8,14.2],rotation=[math.pi/2,math.pi/2,0]),basis='image-measurement',sourceIds=['photo-3'],notes='Original embossed metal PUSH face, not paper or invented typography; estimated plate geometry.'))
 terminal(p,4,[0,-22,22],'y',2)
 # Own source2 HT3.96 front has four upper scallops, not a closed flat cap.
 header=next(q for q in p['geometry']if q['name']=='ht396-fixed-header');header['shape']['sizeMm']=[17.6,10,7.2]
 xs=list(np.linspace(-7.8,7.8,161));profile=[[-7.8,-2.5],[7.8,-2.5]]+[[float(x),2.5+.4*math.cos(2*math.pi*x/3.96)]for x in reversed(xs)]
 header['shape']['cuts'][0]=dict(kind='polygon',outlineMm=profile,heightMm=10.2,centerMm=[0,-23.7,22],rotationDegrees=[90,0,0]);header['notes']='Own source2 fourcontact HT3.96 roundedtop mouth profile. Finite hidden depth/body dimensions estimated; no suppliedmate/plug insertion acceptance.'
 for part in p['geometry']:
  if part['name'].startswith('ht396-contact-'):part['shape']['centerMm'][1]=-23.5
 dc(p,[-22.5,-12.3,19.6],'x',4)
 next(q for q in p['geometry']if q['name']=='dc-jack-internal-body')['shape'].update(sizeMm=[13,9,11.5],centerMm=[-19.5,-12.3,20.25])
 add(p,'dc-jack-front-seat',bx([1,9,11.5],[-26.5,-12.3,20.25],.15,[cy(2.6,4,[-26.5,-12.3,19.6],[0,90,0])]),'connector','#18221a',4)
 pcb(p,'pcb-installed-5pin',box(-24,-10.3,24,10.3),[0,17.3,14.7],1.2,side='front',label=(17,3),rotation=[math.pi/2,0,0])
 for paper in s['casePapers']:label(p,'dmx-'+paper['name']+'-paper',paper['photo'],paper['quadPx'],paper['size'],paper['center'],paper['rotation'])
 # Do not bake metal PUSH leaf pixels into white familypaper underneath it.
 p['textureSources'][-1].update(includePolygon=[[198,304],[305,304],[305,558],[198,558]],excludePolygons=[[[247,376],[311,376],[311,480],[247,480]]]);case_group(p,35)
 return r

def dmx_adapter(p,s):
 d=s['adapter3pin'];beforeg=len(p['geometry']);befored=len(p['derivedParts']);ox,oy,oz=65,45,4
 def pos(c):return[c[0],c[1]+oy,c[2]+oz]
 outline=box(-27,-11.5,27,11.5)
 for bounds in[[-28,10.3,-18,12],[18,10.3,28,12],[-28,-12,-14,-10.5],[14,-12,28,-10.5]]:outline=outline.difference(box(*bounds))
 def px(q):return[(q[0]-143)/508*54-27,11.5-(q[1]-306)/210*23]
 for q in d['clearOpenPadsPx']:
  x,y=px(q);outline=outline.difference(Point(x,y).buffer(.65,resolution=24))
 pcb(p,'adapter-3pin-pcb',outline,pos([ox,-13.5,13]),1.2,side='back',label=(13,3),rotation=[math.pi/2,0,0]);file='dmx-3pin-board-rectified.webp';p['textureSources'].append(dict(file=file,sourceId='photo-6',sourceFile=imagefile(p,6),quad=d['sourceBoardQuadPx'],pixels=[1080,460]));uv=[.9998/54,0,.5,0,.9998/23,.5];visible=outline.difference(box(-4.5,-4.5,4.5,4.5)).difference(box(-12,-.5,-6,12))
 add(p,'adapter-3pin-header-carrier',bx([7.6,2.5,5.1],pos([ox,-17,13]),.1),'connector','#202820',6)
 for i in range(3):
  for j in[-1,1]:add(p,f'adapter-3pin-header-pin-{i}-{j}',bx([.6,8,.6],pos([ox+(i-1)*2.54,-17,13+j*1.27])),'connector-contact','#b8bba7',6,True)
 add(p,'adapter-3pin-termination-switch',bx([5,4,11.5],pos([ox-9,-16.2,18.7]),.1),'switch','#c82f27',6)
 p['textureSources'].append(dict(file='adapter-3pin-switch-print.webp',sourceId='photo-6',sourceFile=imagefile(p,6),cropXYXY=[286,304,337,414]));p['derivedParts'].append(dict(id='adapter-3pin-switch-print',kind='label',texture='adapter-3pin-switch-print.webp',geometry=dict(sizeMm=[4.75,11.2],centerMm=pos([ox-9,-18.212,18.7]),rotation=[math.pi/2,0,0]),basis='image-measurement',sourceIds=['photo-6'],notes='Original ON1 red source switch face on its own single switch body, not livecontrol.'))
 for i,q in enumerate(d['clearOpenPadsPx']):
  x,y=px(q);at=pos([ox+x,-14.13,13+y]);add(p,'adapter-3pin-open-pad-'+str(i),cy(1.15,.06,at,[90,0,0],[cy(.65,.3,at,[90,0,0])]),'pcb-pad','#bec3af',6,True);visible=visible.difference(Point(x,y).buffer(1.16,resolution=24))
 for part in d['componentsPx']:
  name=part['name'];x,y=px(part['center']);w,h=part['size'];add(p,'adapter-3pin-'+name,bx([w,1.4,h],pos([ox+x,-14.9,13+y]),.08),'component','#2a3328',6);visible=visible.difference(box(x-w/2-.1,y-h/2-.1,x+w/2+.1,y+h/2+.1));surface(p,'adapter-3pin-'+name+'-known-face',6,box(x-w/2+.08,y-h/2+.08,x+w/2-.08,y+h/2-.08),uv,pos([ox,-15.612,13]),texture=file,rotation=[math.pi/2,0,0])
 surface(p,'adapter-3pin-known-front',6,visible,uv,pos([ox,-14.112,13]),texture=file,rotation=[math.pi/2,0,0])
 for side in[-1,1]:
  cx=ox+side*27;name='adapter-3pin-'+('male'if side==-1 else'female');at=pos([cx-side*9,0,13]);add(p,name+'-body',cy(11.9,20,at,[0,90,0],[cy(9.7,15,pos([cx-side*3.5,0,13]),[0,90,0])]),'connector','#1c241c',7 if side==-1 else 8)
  add(p,name+'-flange',cy(12.65,2,pos([cx,0,13]),[0,90,0],[cy(9.7,3,pos([cx,0,13]),[0,90,0])]),'connector','#202820',7 if side==-1 else 8)
  points=[[-3.4,-1.8],[3.4,-1.8],[0,3.4]]
  if side==1:add(p,name+'-insert',cy(9.4,3,pos([cx-2.5,0,13]),[0,90,0],[cy(1.5,5,pos([cx-2.5,y,13+z]),[0,90,0])for y,z in points]),'connector','#374032',8)
  for i,(y,z)in enumerate(points):
   shape=cy(.9,5,pos([cx+5,y,13+z]),[0,90,0])if side==-1 else cy(1.45,4,pos([cx-5,y,13+z]),[0,90,0],[cy(1,5,pos([cx-5,y,13+z]),[0,90,0])]);add(p,name+'-contact-'+str(i),shape,'connector-contact','#b6ab56',7 if side==-1 else 8,True)
  if side==1:add(p,name+'-push-latch',bx([2,6,4],pos([cx+1,0,-1.5]),.4),'connector','#b2b9a7',8,True)
 members=[q['name']for q in p['geometry'][beforeg:]]+[q['id']for q in p['derivedParts'][befored:]];p['presentation']['inspectionGroups'].append(dict(id='adapter-3pin',parts=members,offsetMm=[0,0,8],sourceIds=['photo-6','photo-7','photo-8'],notes='Complete detached functional resource; not installed5pin/3pin hybrid or accepted connector insertion.'));return dict(id='adapter-3pin',parts=members,displayCenterMm=[65,45],connectorPinCounts=[3,3],estimatedBoardDimensionsMm=[54,23,1.2],estimateUncertaintyMm=3,scope='uninstalled-inspection-layout',sourceIds=['photo-6','photo-7','photo-8'])
