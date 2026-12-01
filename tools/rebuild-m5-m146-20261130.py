#!/usr/bin/env python3
"""Exact-own M146 thinframe/RFresource and supplied functional antenna."""
from pathlib import Path
import argparse,json,math
import cadquery as cq
import cv2,numpy as np,trimesh
from PIL import Image,ImageDraw
from shapely.geometry import box as polygon_box,Point,Polygon,LineString
from accessory_expansion_asset import ROOT,box,cyl,circle,group,write,sha
from generated_accessory_surfaces import GeneratedSurfaceAsset
ID='m5stack-cc1101-module-m146';gray='#646a67';black='#151a17';metal='#a6aaa4';brass='#b8a566'
def rect(x0,y0,x1,y1):return[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]
def poly(points,d,z=0):return cq.Workplane('XY').polyline(points).close().extrude(d).translate((0,0,z))
def axis_cyl(r,d,c,axis='y'):
 q=cyl(r,d)
 if axis=='y':q=q.rotate((0,0,0),(1,0,0),-90)
 if axis=='x':q=q.rotate((0,0,0),(0,1,0),90)
 return q.translate(tuple(c))
def add(a,name,q,role,color,refs,notes,**extra):
 if name.startswith('included-antenna-'):
  # Tessellate before rigidpose: rotating the OCCsphere/cone beforetessellation
  # emitted2degeneratepoletriangles. Preserve validoriginalindices instead.
  vertices,faces=q.val().tessellate(.035,.15);mesh=trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in vertices]),faces=np.array(faces),process=True);before=mesh.vertices.copy();indices=mesh.faces.copy();matrix=np.array([[0,1,0,78],[-1,0,0,132],[0,0,1,0],[0,0,0,1]],dtype=float);mesh.apply_transform(matrix);assert np.array_equal(mesh.faces,indices)and np.max(abs(mesh.vertices-(np.c_[before,np.ones(len(before))]@matrix.T)[:,:3]))<1e-10;q=mesh
 a.add(name,q,role,color,refs,notes=notes,**extra);return name
def surface(a,name,texture,outline,center,uv,refs,holes=None,side='front',rotation=(0,0,0)):
 a.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,rotation=rotation,notes='Finite ownphotographed face on actualsupported carrier; photo registration/depth estimated. Raisedparts/heads excluded individually, no unknownlayout extrapolation.');return name
def regions(a,name,tex,items,center,uv,refs,side='front'):
 result=[]
 for i,item in enumerate(items):
  for j,q in enumerate([item]if item.geom_type=='Polygon'else item.geoms):
   if q.area>.03:result.append(surface(a,f'{name}-{i}-{j}',tex,[list(x)for x in list(q.exterior.coords)[:-1]],center,uv,refs,holes=[[list(x)for x in list(r.coords)[:-1]]for r in q.interiors],side=side))
 return result
def warp(a,name,n,quad,size,flip=False,target=None):
 im=np.array(Image.open(a.source_photo(n)).convert('RGBA'));quad=np.array(quad,dtype='float32');target=np.array(target or[[0,0],[511,0],[511,511],[0,511]],dtype='float32');H=cv2.getPerspectiveTransform(quad,target)
 if flip:H=np.array([[-1,0,511],[0,1,0],[0,0,1]])@H
 out=cv2.warpPerspective(im,H,(512,512),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));Image.fromarray(out).save(a.out/(name+'.webp'),lossless=True);a.textures.append(dict(file=name+'.webp',sourceId='photo-'+str(n),sourceQuadPx=quad.tolist(),homographySourceToTexture=H.tolist(),physicalSizeMm=size,flipHorizontal=flip,method='Own visible face only, linearprojective registration; source controlpoint uncertainty at least1.5px, physicalplacement estimated.'));return name+'.webp'
def head(a,name,center,n,crop,axis='z'):
 r,d,hr,pocket=1.65,.7,.60,.27;local=cyl(r,d).cut(poly(circle(0,0,hr,6),pocket+.02,d-pocket));rotation=(0,0,0)
 if axis=='y':local=local.rotate((0,0,0),(1,0,0),-90);rotation=(-math.pi/2,0,0)
 q=local.translate(tuple(center));out=[add(a,name+'-body',q,'fastener',metal,['photo-'+str(n)],'Own visible metal grayhead and shallowhex-like center only.3.3diameter/.7depth/.27pocket estimates; no screwstandard, shaft/thread or manufacturingfit inferred.',material={'metalness':.55,'roughness':.48})];tex=a.crop(name+'-source',n,crop,size=[3.3,3.3]);uv=[1/3.3,0,.5,0,1/3.3,.5]
 def point(dist):return[center[0],center[1]+(dist if axis=='y'else 0),center[2]+(dist if axis=='z'else 0)]
 out.append(surface(a,name+'-cap',tex,circle(0,0,r-.035),point(d+.006),uv,['photo-'+str(n)],holes=[circle(0,0,hr+.04,6)],rotation=rotation));out.append(surface(a,name+'-floor',tex,circle(0,0,hr-.035,6),point(d-pocket+.006),uv,['photo-'+str(n)],rotation=rotation));return out
def unknown(path):
 g={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001']};im=Image.new('RGBA',(424,90),(0,0,0,0));d=ImageDraw.Draw(im)
 for n,ch in enumerate('UNKNOWN'):
  for y,row in enumerate(g[ch]):
   for x,v in enumerate(row):
    if v=='1':d.rectangle([4+n*60+x*10,10+y*10,13+n*60+x*10,19+y*10],fill='white')
 im.save(path)
def coax_mesh(edge):
 # Independent generated-only tube about the actual ownestimated CQ spline.
 # Finite128arclength intervals/16angular sectors avoid a41kfacet tinycable.
 count,sectors=128,16;centers=np.array([[p.x,p.y,p.z]for p in[edge.positionAt(i/count)for i in range(count+1)]]);tangents=np.empty_like(centers);tangents[0]=centers[1]-centers[0];tangents[-1]=centers[-1]-centers[-2];tangents[1:-1]=centers[2:]-centers[:-2];tangents/=np.linalg.norm(tangents,axis=1)[:,None];vertices=[];previous=None
 for c,t in zip(centers,tangents):
  n=np.cross(t,[0,0,1])if previous is None else previous-t*np.dot(previous,t);n/=np.linalg.norm(n);b=np.cross(t,n);previous=n
  for j in range(sectors):angle=2*math.pi*j/sectors;vertices.append(c+.4*(n*math.cos(angle)+b*math.sin(angle)))
 faces=[]
 for i in range(count):
  for j in range(sectors):a=i*sectors+j;b=i*sectors+(j+1)%sectors;c=(i+1)*sectors+j;d=(i+1)*sectors+(j+1)%sectors;faces.extend([[a,b,c],[b,d,c]])
 vertices.extend([centers[0],centers[-1]]);first,last=len(vertices)-2,len(vertices)-1
 for j in range(sectors):faces.extend([[first,(j+1)%sectors,j],[last,count*sectors+j,count*sectors+(j+1)%sectors]])
 errors=[]
 for i in range(count):p=edge.positionAt((i+.5)/count);errors.append(float(np.linalg.norm(np.array([p.x,p.y,p.z])-(centers[i]+centers[i+1])/2)))
 assert max(errors)<.035;mesh=trimesh.Trimesh(vertices=np.array(vertices),faces=np.array(faces),process=True);assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>0;return mesh,dict(arclengthIntervals=count,angularSectors=sectors,radiusMm=.4,triangles=len(faces),maxActualCqSplineMidpointChordErrorMm=max(errors),angularRadialSagittaMm=.4*(1-math.cos(math.pi/sectors)),method='Generatedonly sourceestimatedcable; actualCQarclength positions/paralleltransport circularframes. No manufacturerCAD nor physicalRFfit claim.')
def build(output):
 a=GeneratedSurfaceAsset(ID,output);frame=[];board=[];rear=[];antenna=[];refs=['dimensions','photo-4','photo-7','photo-8','photo-10','photo-11','photo-12'];holes=[(x,y)for x in[-22,22]for y in[-22,22]]
 case=box(54,54,6.6,r=5).cut(box(51,51,7.2,z=-.3,r=3.5))
 for x,y in holes:case=case.union(cyl(3.2,6.6,x=x,y=y)).cut(cyl(1.5,7.2,x=x,y=y,z=-.3))
 case=case.cut(axis_cyl(2.7,4,[7,24.5,3.3]))
 for x in[1,13]:case=case.cut(axis_cyl(1.3,4,[x,24.5,3.3]))
 for y in[16,4]:case=case.cut(axis_cyl(.75,4,[-28,y,3.9],'x'))
 case=case.cut(axis_cyl(2.4,4,[-28,10,4.2],'x')).cut(box(4,4.8,4.3,x=-26.5,y=10,z=4.2))
 case=case.cut(box(4,7,1.0,x=26.5,y=-15,z=-.1,r=.4))
 frame.append(add(a,'m146-open-frame',case,'shell',gray,refs,'Own54square/R5/6.6 openrearframe. Outer44pitchbores are photoestimatedPhi3, not annotated on sharedsheet. SMAcenterX7(20fromright),2faceboresPhi2.6/12pitch. Side2smallholes/Uslot and lowerlabelside notch from ownphoto12/10; exactdepth/wall1.5/bossdiameters estimated, no generic13.2shell.'))
 # Four grayplastic rear ears with their own blackcentral impression, not inventedblack screwheads.
 earTexture=a.crop('rear-ear-own-black-center',8,[360,325,372,337],size=[1.1,1.1])
 for x in[-18,18]:
  for y in[-22,22]:
   ear=cyl(2.1,.8,x=x,y=y,z=5.8).union(box(4.2,3.5,.8,x=x,y=y+(1.75 if y>0 else-1.75),z=5.8)).cut(cyl(.62,.32,x=x,y=y,z=5.78));name=f'rear-ear-{x}-{y}';frame.append(add(a,name,ear,'shell',gray,['photo-8','photo-3','dimensions'],'Owngrayplastic ear with smallblackcentral pocket. .8seat/.62radius/.3pocket are boundedestimates, not blackmetalhead/insert/thread classification. Ear top6.6 supports assumedPCBbottom, hiddenmounting unknown.'));frame.append(surface(a,name+'-black-floor',earTexture,circle(0,0,.52),[x,y,6.085],[1/1.1,0,.5,0,1/1.1,.5],['photo-8'],side='back'))
 pcb=box(50.4,50.4,1.0,z=6.6,r=2.7)
 for x,y in holes:pcb=pcb.cut(cyl(1.52,1.4,x=x,y=y,z=6.4))
 board.append(add(a,'m146-main-pcb-carrier',pcb,'pcb','#202622',['photo-7','photo-8','dimensions'],'Ownvisible boardcarrier50.4square,1.0estimatedthickness from6.6seat to source7.6boardtop. Actualstackup/outline/layers/backhiddenlayout unknown; sharedsheet rectangles are ignored for RF/PCB placement.'))
 edge=256-22*512/50.4;target=[[edge,edge],[511-edge,edge],[511-edge,511-edge],[edge,511-edge]];front=warp(a,'front-pcb-own',7,[[318,321],[885,320],[887,889],[317,888]],[50.4,50.4],target=target);back=warp(a,'rear-pcb-own',8,[[320,334],[869,332],[878,889],[323,890]],[50.4,50.4],True,target)
 uv=[1/50.4,0,.5,0,1/50.4,.5];board+=regions(a,'front-pcb-own',front,[polygon_box(-24.1,-18.7,14.4,18.7),polygon_box(-14.8,18.7,14.0,24.1),polygon_box(-14.8,-24.1,14.0,-18.7)],[0,0,7.615],uv,['photo-7'])
 board.append(add(a,'mbus-male-body',box(5.08,38.1,2.0,x=18.97,y=-.22,z=7.6),'component',black,['photo-7','photo-10','dimensions'],'Oneown2x15male bank,2.54nominalpitch;13.1actualdrawingtip,XY andbodydepth estimated, localpin1/fit unknown.'))
 for col,x in enumerate([17.7,20.24]):
  for n in range(15):board.append(add(a,f'mbus-male-{col}-{n}',box(.6,.6,3.5,x=x,y=-18+n*2.54,z=9.6),'component',metal,['photo-7','photo-10'],'Onevisiblemale tip only, no inferredphysical signalnumber.',material={'metalness':.7,'roughness':.35}))
 socket=box(5.08,38.1,6.1,x=18.97,y=-.22,z=.5)
 for col,x in enumerate([17.7,20.24]):
  for n in range(15):socket=socket.cut(box(1.15,1.15,4.8,x=x,y=-18+n*2.54,z=.3))
 rear.append(add(a,'mbus-female-body',socket,'component',black,['photo-8','photo-3'],'Ownopposite30female openwells; estimatedbody.5..6.6/recess4.6. Fullspring/contactprofile/localpin1 unknown.'))
 for col,x in enumerate([17.7,20.24]):
  for n in range(15):rear.append(add(a,f'mbus-female-{col}-{n}',box(.75,.75,.15,x=x,y=-18+n*2.54,z=4.95),'component',metal,['photo-8'],'Individualrecessedcontactface endsatactualgeneratedwellfloor5.1, not floating or approvedmating.',material={'metalness':.6,'roughness':.4}))
 cablePoints=[[7,22,3.3],[7,20,5.6],[3.5,19.0,6.15],[-2,19.0,6.15],[-7,18.5,6.15],[-9,16.5,6.15],[-8.5,13.0,6.15],[-6.5,9.0,5.5],[-4.2,6.8,4.6]]
 top=polygon_box(-23.7,9.7,14.5,23.8).difference(LineString([p[:2]for p in cablePoints]).buffer(.70,quad_segs=16))
 for x in[-18,18]:
  for y in[-22,22]:top=top.difference(Point(x,y).buffer(2.25,quad_segs=24))
 backregions=[top.difference(polygon_box(5.8,20.8,8.2,24.4)),polygon_box(-23.8,-23.8,-7.2,-6.3),polygon_box(10.2,-18.5,14.4,17.4),polygon_box(-5.8,-23.7,8.8,-13.4)]
 for i,item in enumerate(backregions):
  for x in[-22,22]:
   for y in[-22,22]:item=item.difference(Point(x,y).buffer(1.65,quad_segs=24))
  for x in[-18,18]:
   for y in[-22,22]:item=item.difference(Point(x,y).buffer(2.3,quad_segs=24))
  backregions[i]=item
 board+=regions(a,'rear-pcb-own',back,backregions,[0,0,6.585],uv,['photo-8'],side='back')
 # Exactsource module/shield own carriers, separate heights and source registration.
 rfcenter=[1.6,-2.0];rear.append(add(a,'rfmodule-visible-pcb-carrier',box(14.3,20.0,.8,x=rfcenter[0],y=rfcenter[1],z=5.8),'pcb','#268664',['photo-8','photo-6'],'OwnvisiblegreenRFmodulecarrier only,14.3x20/.8height estimates; hiddenactualcastellations/routes/CC1101components unknown. Top6.6supportedmainPCB, sourcephotoface not PCB CAD.'))
 rftex=warp(a,'rfmodule-own-visible',8,[[491,507],[672,506],[672,762],[491,762]],[14.3,20.0],True);shieldOutline=[[-6.05,-9.1],[6.05,-9.1],[6.05,9.1],[-2.0,9.1],[-2.0,5.4],[-6.05,5.4]];ring=polygon_box(-7.10,-9.95,7.10,9.95).difference(Polygon(shieldOutline).buffer(.08,quad_segs=12)).difference(polygon_box(-7.15,4.3,-3.0,10));rear+=regions(a,'rfmodule-green-own',rftex,[ring],[*rfcenter,5.785],[1/14.3,0,.5,0,1/20,.5],['photo-8'],side='back')
 rear.append(add(a,'rf-visible-shield-envelope',poly(shieldOutline,1.2,4.6).translate((*rfcenter,0)),'component','#9caca1',['photo-8','photo-6'],'OwnnotchedLshield visible envelope only, sourceestimated12.1x18.2/1.2deep, actualsourceEBYTEink retained; hiddenchip/bends/wall/grounding unknown.',material={'metalness':.4,'roughness':.5}));shieldTex=warp(a,'rf-shield-own-face',8,[[505,520],[657,520],[657,750],[505,750]],[12.1,18.2],True);inset=Polygon(shieldOutline).buffer(-.05,join_style=2);rear+=regions(a,'rf-shield-own',shieldTex,[inset],[*rfcenter,4.585],[1/12.1,0,.5,0,1/18.2,.5],['photo-8'],side='back')
 rear.append(add(a,'ufl-visible-plug-envelope',box(3.1,3.4,1.9,x=-4.0,y=6.2,z=3.9,r=.15),'component','#bbc3b9',['photo-8','photo-6'],'Ownvisible coaxplug envelope touchesRFcarrier, exactUFLspring/contacts/localRFmapping unknown. Coax endpoint enters actualbody; no cableenabled.',material={'metalness':.45,'roughness':.45}))
 edge=cq.Edge.makeSpline([cq.Vector(*p)for p in cablePoints]);coax,coaxReceipt=coax_mesh(edge);write(a.out/'coax-generated-tessellation.json',dict(sourceIds=['photo-8','photo-6'],centerlineControlPointsMm=cablePoints,**coaxReceipt));rear.append(add(a,'visible-own-coax-sheath',coax,'component',black,['photo-8','photo-6'],'Ownsourcevisibleblackcenterline in XY;Z bends/diameter.8 estimated to meetSMArear and visibleplug without floating. Conductor/impedance/hiddenRFroute remainunknown.'))
 # Two actualDIPbanks:4CSN +6GDO2/GDO0, ten ownwhitesliders, no gueststate.
 for bank,(cx,count)in enumerate([(-10.4,4),(-19.1,6)]):
  width=count*1.27+1.5;name=f'dip-bank-{bank}';rear.append(add(a,name,box(width,6.1,2.3,x=cx,y=-1.3,z=4.3,r=.15),'component',black,['photo-8'],'Own4CSN/6GDO bank, packagewidth/pitch/depth estimates; no inferred electricalswitchstate.'))
  for n in range(count):rear.append(add(a,f'dip-slider-{bank}-{n}',box(.8,1.7,.45,x=cx+(n-(count-1)/2)*1.27,y=-1.3,z=3.85,r=.12),'component','#d4d9ce',['photo-8'],'Actualownwhite slider, lowerfacevisible-Z and upper4.3touchesbody. Sourcehostselections separatelystored; guesttoggle notimplemented.'))
 # OwnSMA flange/brassbody: source dimension20fromright/12pitch/1.8, no threadfit.
 flangeOutline=[[-6.4,-3.1],[6.4,-3.1],[8.4,-1.1],[8.4,1.1],[6.4,3.1],[-6.4,3.1],[-8.4,1.1],[-8.4,-1.1]];flange=poly(flangeOutline,1.8).rotate((0,0,0),(1,0,0),-90).translate((7,27,3.3));flange=flange.cut(axis_cyl(2.65,2.2,[7,26.8,3.3]))
 for x in[1,13]:flange=flange.cut(axis_cyl(1.3,2.2,[x,26.8,3.3]))
 rear.append(add(a,'sma-own-flange',flange,'component',brass,['dimensions','photo-11'],'Own16.8flange/12holepitch/Phi2.6/1.8depth,6.2height/chamferestimates. Genuine3holes, no hiddenfastener shafts or SMAthread calibration.',material={'metalness':.65,'roughness':.4}))
 barrel=axis_cyl(2.65,14.6,[7,22,3.3]).cut(axis_cyl(2.2,15,[7,21.8,3.3]))
 for y in[31.5,32.3,33.1,33.9,34.7]:barrel=barrel.union(axis_cyl(3.05,.34,[7,y,3.3]).cut(axis_cyl(2.2,.54,[7,y-.1,3.3])))
 rear.append(add(a,'sma-open-outer-body',barrel,'component',brass,['dimensions','photo-8','photo-11'],'Own5.3rearshaft and63.6moduleoverall fixY36.6tip. Fiveannularsurfaceimpressions approximatevisiblethreadappearance; not helical/SMApitch/fit certification. Fullhollowmouth, innerrearRFpath unknown.',material={'metalness':.7,'roughness':.35}))
 dielectric=axis_cyl(2.2,7.6,[7,28.8,3.3]).cut(axis_cyl(.70,7.8,[7,28.7,3.3]));rear.append(add(a,'sma-visible-dielectric-annulus',dielectric,'component','#d3d0b5',['photo-11'],'Ownvisiblepaledielectricannulus andcentralhole; frontsetback.2 andhiddenlength estimates. Outer2.2radius touchesmetalinnerwall, centerbore notcapped.'))
 contact=axis_cyl(.70,3.4,[7,33,3.3]).cut(axis_cyl(.43,3.6,[7,32.9,3.3]));rear.append(add(a,'sma-visible-female-contact-ring',contact,'component',brass,['photo-11'],'Sourcevisiblefemale centralbore, outertube.70/inner.43estimated, supportedradially bydielectric. Sourcedoesnotcertifypinmapping/thread/impedance or physicalmating.',material={'metalness':.7,'roughness':.35}));rear.append(add(a,'sma-rear-visible-boot',axis_cyl(1.1,3.2,[7,21,3.3]),'component',black,['photo-8','photo-6'],'Ownvisibleblackrear boot envelope, exacthiddenconnector/conductor unknown; visiblecoaxendpoint isinsideit.'))
 for x in[1,13]:rear+=head(a,f'sma-visible-head-{x}',[x,28.8,3.3],11,[375,576,425,626],axis='y')
 for x in[-18,18]:
  for y in[-22,22]:board+=head(a,f'front-visible-head-{x}-{y}',[x,y,7.6],7,[344,297,390,343])
 frame.append(a.paper('cc1101-side-paper',10,[386,566,827,640],[28.0,4.7],[27.015,5.3,3.2],rotation=[math.pi/2,math.pi/2,0],radiusMm=.1,notes='Ownwhite CC1101MODULE paper only,28x4.7/centerY5.3estimated from ownphoto10; no grayplastic/portbackground stretched aslabel.'))
 unknown(a.out/'project-unknown.png');a.derived.append(dict(id='main-pcb-unknown-under-rf',kind='label',texture='project-unknown.png',geometry=dict(sizeMm=[10,2.2],centerMm=[1.6,-2.0,6.585],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='ProjectUNKNOWN on supportedactual mainboard underRFmodule, not photographedRFshield/backlayout. Expandedoffset separatesRFgroup to reveal unknown; no knownphoto overwritten.'));board.append('main-pcb-unknown-under-rf')
 # Included functionalantenna, detached sourcefoldedpose, not dimensionsCAD or installedfit.
 rod=cq.Workplane('XY').newObject([cq.Solid.makeCone(4.0,3.2,102.8,cq.Vector(73,-43,4),cq.Vector(0,1,0))]).union(cq.Workplane('XY').sphere(3.2).translate((73,59.8,4)));antenna.append(add(a,'included-antenna-rubber-rod',rod,'component','#212623',['photo-0','official-docs','storefront'],'Included110x8nominalrubberantenna allocated110Yextent includinghingebase, bodytapers4..3.2radius/roundedtip estimated. Nominaldoclength doesnotcalibrate actualfoldedassembly/hinge/innercoil; no radiationsimulation.'))
 antenna.append(add(a,'included-antenna-fold-hinge',cyl(4,7.8,x=73,y=-43,z=.1),'component',black,['photo-0'],'Ownvisiblefoldedrightanglehinge approximation; exactstop/range/internalpinunknown. Thisdetachedpose isnotRFmating or actualfoldedfit.'))
 coupling=axis_cyl(4.0,15.5,[56,-43,4],'x').cut(axis_cyl(2.9,4.2,[55.8,-43,4],'x'))
 for n in range(24):
  t=n*2*math.pi/24;coupling=coupling.cut(axis_cyl(.14,6.0,[56,-43+4.02*math.cos(t),4+4.02*math.sin(t)],'x'))
 antenna.append(add(a,'included-antenna-open-coupler',coupling,'component',black,['photo-0'],'Ownblackopenfrontknurledcoupler; depth15.5/r4/24shallowaxialgroove impressions estimated, exactcount/thread/profileunknown. InnercenterRFcontact not resolved andnotinvented. Coupler intersectsownhingesupport.'));rim=axis_cyl(2.9,.45,[56,-43,4],'x').cut(axis_cyl(2.6,.65,[55.9,-43,4],'x'));antenna.append(add(a,'included-antenna-visible-mouth-rim',rim,'component',metal,['photo-0'],'Ownvisiblemetalannulus atopenantenna connector;2.9/2.6radiiestimated. Centerspring/pin/internalthread unresolved, no SMApolarity/matingapproval.',material={'metalness':.65,'roughness':.4}))
 groups=[group('frame-inspection',frame,[-35,0,-6],refs,'Temporarycase inspectionoffset only; no physicaldisassembly claim.'),group('main-board-inspection',board,[0,0,24],['photo-7','photo-8'],'Ownprimaryboard/grayheads kepttogether; actualunknown underside exposed.'),group('rf-components-inspection',rear,[0,0,-12],['photo-8','photo-6','photo-11'],'RFboard/shield/coax/SMA/DIP/female kept together; hiddenPCB/internalRF unknown.'),group('included-antenna-inspection',antenna,[15,0,0],['photo-0'],'Functionalincludedantenna remainsvisible/detached; no installedRFpath.')]
 a.anchors.extend([dict(id='mbus-visual',type='M-Bus-2x15',centerMm=[18.97,-.22,13.1],allowConnections=False,sourceIds=['photo-7','photo-10','dimensions'],pinOrderStatus='LogicalMBus hosttables separate; local3Dpin1/mating/currentunknown'),dict(id='sma-visual',type='SMA-RF',centerMm=[7,36.6,3.3],allowConnections=False,sourceIds=['photo-11','dimensions'],pinOrderStatus='Visiblefemale bore, actualRFcontact/thread/mating/impedance unknown'),dict(id='included-antenna-visual',type='SMA-RF',centerMm=[35,76,4],allowConnections=False,sourceIds=['photo-0'],pinOrderStatus='Ownopenmouth only, centercontact/polarity/internalthread unresolved')]);a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['completeness']=a.plan['modelCompleteness'];m['presentation']['focusTargets']=[dict(id='pcb-unknown',label='PCB UNKNOWN',partId='main-pcb-unknown-under-rf')];m['presentation']['includedResources']=[dict(id='functional-sma-antenna',parts=antenna,nominalDimensionsMm=[110,8],pose='detached folded visual estimate, rigidglobalrotation puts longaxis+X aboveprimary; not actualfit',layoutRigidTransform=dict(scale=1,matrixRows=[[0,1,0,78],[-1,0,0,132],[0,0,1,0],[0,0,0,1]]))];m['provenance']['cadStatus']='No accepted exactM146 manufacturerCAD. OwnlinkedsharedM135/M146sheet usedforannotatedbody/portdimensions only, boardrectanglesignored. IndependentexactownCC1101photos for PCB/RF/antenna.';m['provenance']['sourceLicense']='Officialphotos/drawings have no independentlyverified redistributionlicense, not relicensedasMIT. No externalCADgeometryused.';m['provenance']['generator']=dict(file='tools/rebuild-m5-m146-20261130.py',sha256=sha(__file__),planFile='model-plan.json',planSha256=sha(a.src/'model-plan.json'),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(ROOT/'tools/accessory_expansion_asset.py'),generatedNormalsHelperFile='tools/generated_accessory_surfaces.py',generatedNormalsHelperSha256=sha(ROOT/'tools/generated_accessory_surfaces.py'));write(path,m);return dict(id=ID,modelSha256=sha(path),generatedParts=len(a.parts),derivedParts=len(a.derived),nativeManufacturerFacets=0,partial=True,behavior=False)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Useemptyoutput';print(json.dumps(build(args.output)))
