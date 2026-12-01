#!/usr/bin/env python3
"""Own M119 source-bounded case, visible carrier, ports and functional kit resources."""
import argparse,json,math,pathlib
import cadquery as cq,numpy as np,trimesh
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-iot-base-catm-m119'
class ModuleAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**kw):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);removed=int((m.area_faces<=1e-12).sum());m.update_faces(m.area_faces>1e-12);m.remove_unreferenced_vertices();m.merge_vertices();m.fix_normals();assert m.is_watertight and m.volume>0,(name,m.is_watertight,m.volume)
  adjacent=m.vertex_faces[m.faces.reshape(-1)];ok=adjacent>=0;idx=np.maximum(adjacent,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);candidate=fn[idx];ok&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));normals=(candidate*(m.area_faces[idx]*ok)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];assert np.isfinite(normals).all();normals[abs(normals)<1e-12]=0
  values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');actual=values[:,:3];bounds=np.stack([actual.min(axis=0),actual.max(axis=0)]).astype(float).tolist();self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,sourceIds=sourceIds,basis=basis,byteOffset=self.offset,vertexCount=len(values),boundsMm=bounds,**kw));self.offset+=values.nbytes;self.checks.append(dict(part=name,generatedZeroAreaTrianglesRemoved=removed,watertight=True,positiveVolumeMm3=float(m.volume),finiteUnitNormals=True,**{'pass':True}));return m,values
 def photo(self,name,texture,outline,center,uv,refs,holes=None,side='front',notes='Own source PCB face; photo registration estimate, hidden layout not inferred.'):
  self.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,notes=notes);self.derived[-1]['role']='pcb-surface';return name

def compound(items):return cq.Workplane('XY').newObject([cq.Compound.makeCompound([x.val()for x in items])])
def rect(w,h):return[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]
def rounded(w,h,r):
 return[[sx*(w/2-r)+r*math.cos(t),sy*(h/2-r)+r*math.sin(t)]for sx,sy,t0 in[(1,1,0),(-1,1,math.pi/2),(-1,-1,math.pi),(1,-1,math.pi*1.5)]for t in np.linspace(t0,t0+math.pi/2,9)]
def xbore(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def ybore(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def tube(points,r,n=12):
 pts=np.array(points,float);t=np.gradient(pts,axis=0);t/=np.linalg.norm(t,axis=1)[:,None];ref=np.array([0,0,1.]);v=np.cross(t,ref);bad=np.linalg.norm(v,axis=1)<.01;v[bad]=np.cross(t[bad],[0,1,0]);v/=np.linalg.norm(v,axis=1)[:,None];w=np.cross(t,v);rings=pts[:,None,:]+r*(np.cos(np.arange(n)*2*np.pi/n)[None,:,None]*v[:,None,:]+np.sin(np.arange(n)*2*np.pi/n)[None,:,None]*w[:,None,:]);vertices=rings.reshape(-1,3).tolist()+[pts[0].tolist(),pts[-1].tolist()];faces=[]
 for j in range(len(pts)-1):
  for k in range(n):a=j*n+k;b=j*n+(k+1)%n;c=(j+1)*n+(k+1)%n;d=(j+1)*n+k;faces.extend([[a,b,c],[a,c,d]])
 for k in range(n):faces.extend([[len(vertices)-2,(k+1)%n,k],[len(vertices)-1,(len(pts)-1)*n+k,(len(pts)-1)*n+(k+1)%n]])
 m=trimesh.Trimesh(vertices=vertices,faces=faces,process=True);m.fix_normals();return m

def build(output):
 a=ModuleAsset(ID,output);shell=[];main=[];fixed=[];resources=[];ref=['official-docs','dimensions','photo-1','photo-4','photo-5'];gray='#8e938e'
 case=box(54,54,15,r=5).cut(box(50.6,50.6,14.5,z=1.55,r=3.4))
 # Every bottom opening is actualfinitegeometry, not a photograph of gray plastic.
 for x in[-22,22]:
  for y in[-22,22]:case=case.cut(cyl(1.6,16,x,y,-.1)).cut(cyl(2.7,.7,x,y,-.1))
 for x in[-16,16]:
  for y in[-16,16]:case=case.cut(cyl(4.15,.32,x,y,-.1))
 case=case.cut(box(40,20,.25,z=-.1)).cut(cyl(1.45,2.0,z=-.1))
 for mid in[0,90,180,270]:
  ts=np.linspace(math.radians(mid-37),math.radians(mid+37),33);poly=[[5.9*math.cos(t),5.9*math.sin(t)]for t in ts]+[[4.9*math.cos(t),4.9*math.sin(t)]for t in ts[::-1]];q=cq.Workplane('XY').polyline(poly).close().extrude(2.0).translate((0,0,-.1));case=case.cut(q)
 for y in[-17,17]:
  key=cyl(3.1,2.0,0,y-2.4,-.1).union(cyl(1.3,2.0,0,y+2.6,-.1)).union(box(2.6,5.1,2.0,y=y+.1,z=-.1));case=case.cut(key)
 for x in[-16,16]:case=case.cut(cyl(1.5,2.0,x,0,-.1))
 for y in[-22.5,22.5]:
  for x in[-10,10]:case=case.cut(box(3.4,1.2,.42,x=x,y=y,z=-.1,r=.15))
 for x in[-24,24]:
  for y in[-10,10]:case=case.cut(box(1.2,3.4,.42,x=x,y=y,z=-.1,r=.15))
 for y in[-13,0,13]:case=case.cut(box(4,10.6,9.5,x=-26,y=y,z=3,r=.4))
 case=case.cut(box(32.4,4.2,11.8,x=-.7,y=-26,z=2.9,r=.6))
 case=case.cut(ybore(3.6,5,9.5,24.5,8.1)).cut(ybore(3.1,5,-8.8,24.5,8.1))
 # Visible upper rim notch by printed SIM arrow; unseen actual cardcarrier is left UNKNOWN.
 case=case.cut(box(1.8,12.2,.55,x=26.5,y=1,z=14.5,r=.2))
 a.add('case-own-gray-bottom-four-arcs-keyholes',case,'shell',gray,ref,notes='Own54²R5/15highcase. Actual4arcventcuts,2sameorientedkeyholes,4cornerholes,4shallowroundrecesses,8edgeinsets/centerrect. Hiddeninternalposts/latches not inferred; nominal80×54×33scopeunknown.');shell.append('case-own-gray-bottom-four-arcs-keyholes')
 for i,x in enumerate([-16,16]):
  n='bottom-own-gold-insert-'+str(i);a.add(n,cyl(2.05,.62,x,0,.08).cut(cyl(1.5,.9,x,0,0)),'contact','#ad9340',['photo-4','dimensions'],notes='Two ownvisibleannularmetalinsertfaces only; exactthreadprofile/depth unknown.');fixed.append(n)
 # Explicit NONPHYSICAL unknown internal-space layer, not a fabricated board/component.
 unknown=[];edges=[]
 for x in[-15,15]:
  for y in[-12,12]:edges.append(box(.35,.35,5,x=x,y=y,z=4))
 for x in[-15,15]:
  for z in[4,9]:edges.append(box(.35,24,.35,x=x,z=z))
 for y in[-12,12]:
  for z in[4,9]:edges.append(box(30,.35,.35,y=y,z=z))
 n='internal-unknown-nonphysical-space-cage';a.add(n,compound(edges),'unknown-spatial-placeholder','#4c8f8b',['official-docs','photo-1'],basis='unknown',notes='NONPHYSICAL illustrativeUNKNOWNspace, notactualPCB/part. Cage30×24×5/locationchosenonlyfortextlegibility, no measuredthickness/count/coordinates or emptyinteriorclaim.');unknown.append(n)
 tex='internal-unknown-generated-tag.webp';im=Image.new('RGBA',(720,180),(16,43,43,255));d=ImageDraw.Draw(im)
 glyphs={'A':['01110','10001','10001','11111','10001','10001','10001'],'B':['11110','10001','10001','11110','10001','10001','11110'],'C':['01111','10000','10000','10000','10000','10000','01111'],'D':['11110','10001','10001','10001','10001','10001','11110'],'E':['11111','10000','10000','11110','10000','10000','11111'],'H':['10001','10001','10001','11111','10001','10001','10001'],'I':['11111','00100','00100','00100','00100','00100','11111'],'K':['10001','10010','10100','11000','10100','10010','10001'],'L':['10000','10000','10000','10000','10000','10000','11111'],'N':['10001','11001','11001','10101','10011','10011','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'P':['11110','10001','10001','11110','10000','10000','10000'],'R':['11110','10001','10001','11110','10100','10010','10001'],'S':['01111','10000','10000','01110','00001','00001','11110'],'T':['11111','00100','00100','00100','00100','00100','00100'],'U':['10001','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001'],'Y':['10001','10001','01010','00100','00100','00100','00100'],'/':['00001','00001','00010','00100','01000','10000','10000'],' ':['00000']*7}
 def text(line,y,scale):
  x=(720-(len(line)*6-1)*scale)//2
  for char in line:
   for yy,row in enumerate(glyphs[char]):
    for xx,v in enumerate(row):
     if v=='1':d.rectangle((x+xx*scale,y+yy*scale,x+(xx+1)*scale-1,y+(yy+1)*scale-1),fill=(240,250,245,255))
   x+=6*scale
 text('UNKNOWN',7,12);text('BOARD COUNT/LAYOUT',104,4);text('NONPHYSICAL SPACE',144,4);im.save(a.out/tex,lossless=True);a.textures.append(dict(file=tex,sourceId='official-docs',method='ExplicitgeneratedUNKNOWNUItag usingown5x7bitmapglyphs, nofontfiles and NOTmanufacturerprinting/PCBtexture.',alpha='UniformopaqueUIpanel'))
 n='internal-unknown-nonphysical-space-tag';a.derived.append(dict(id=n,kind='label',texture=tex,geometry=dict(sizeMm=[29,7.25],centerMm=[0,0,9.05],rotation=[0,0,0]),basis='unknown',sourceIds=['official-docs','photo-1'],notes='NonphysicalUNKNOWNlabel forillustrativespaceonly, notsourcephotoprinting orfictitiousPCBdimensions.'));unknown.append(n)
 # One observed sourcewhitecarrier; actual hidden PCBcount is explicitlyunknown.
 holes=[circle(x,y,1.6)for x in[-22,22]for y in[-22,22]]
 a.pcb([50.6,50.6,.9],[0,0,15.1],outline=rounded(50.6,50.6,2.8),holes=holes,labelSide='back',labelSize=[31,7.75],labelOffset=[-7,8],color='#dedfd4',notes='OnlyoneobservedwhitePCBcarrier; undersideopaqueUNKNOWN. Exacthiddenboardcount/SIM7080packagepose/MicroSIMcarrier/routing notobserved and notinvented.');main.append('pcb-main')
 from shapely.geometry import Polygon
 from shapely.ops import unary_union
 def region(x,y,w,h):return[[px+x,py+y]for px,py in rect(w,h)]
 masks=[Polygon(h).buffer(.02)for h in holes]+[Polygon(circle(x,y,1.8))for x in[-18,18]for y in[-22,22]]+[Polygon(region(19,0,6.2,39.2))];u=unary_union(masks);polys=list(u.geoms)if u.geom_type=='MultiPolygon'else[u];assert all(not q.interiors for q in polys)
 main.append(a.photo('main-front-own-white-source',a.source_photo(1).name,rounded(50.2,50.2,2.8),[0,0,15.558],[7.52/800,0,400/800,0,7.52/800,1-433/800],['photo-1','dimensions'],holes=[list(q.exterior.coords)[:-1]for q in polys],notes='OwnwhitePCBsourceonly, not case/raisedconnectorphotofill. Bus/heads/holes physicallyclipped; .02mm sourcefaceexclusion atphysicalholes, supporttestunbuffered. Unselectedfamilycheckboxes/sideicons notruntimefeatures. Registrationestimate±1mm.'))
 for i,(x,y)in enumerate([(x,y)for x in[-18,18]for y in[-22,22]]):
  n='front-visible-metal-head-'+str(i);q=cyl(1.55,.4,x,y,15.55).cut(box(2.1,.35,.25,x=x,y=y,z=15.75)).cut(box(.35,2.1,.25,x=x,y=y,z=15.75));a.add(n,q,'fastener','#b9c1bb',['photo-1','photo-5','dimensions'],notes='Actualvisiblehead/shortembedonly, hiddenposts/shanklengthnotinvented.');main.append(n)
 # Actualmacro source proves 2×15male; there is no observedlowerfemale throughsocket.
 carrier=box(5.5,38.5,1.95,x=19,z=15.55,r=.15);pins=[]
 for row in range(2):
  for j in range(15):pins.append(box(.62,.62,4.0,x=19+(row-.5)*2.54,y=(j-7)*2.54,z=17.5))
 for n,q,col in[('m5bus-source-male-carrier',carrier,'#181e19'),('m5bus-source-male-contacts-30',compound(pins),'#b0ad8d')]:a.add(n,q,'contact'if'contacts'in n else'connector',col,['photo-1','photo-5','dimensions']);main.append(n)
 # Three SOURCEclosedroof HYports, distincthostbreakouts, notthreeI2Cslaves orhub.
 for i,(y,col,role)in enumerate([(13,'#ae2632','I2C'),(0,'#242a26','GPIO'),(-13,'#1394a9','UART')]):
  pfx='hy-'+str(i)+'-'+role.lower();q=box(6.0,9.7,8.0,x=-24.4,y=y,z=3.8,r=.3).cut(box(5.3,7.8,5.8,x=-25.1,y=y,z=4.8,r=.15));a.add(pfx+'-closedroof-open-mouth',q,'connector',col,['photo-1','photo-5','official-docs'],notes='ActualsingleHY2.0-4Pclosedroof/floor, sourceopening, notgenericopenroofconnector. Localpin1/notchfitunknown, disabled.');main.append(pfx+'-closedroof-open-mouth');contacts=[]
  for j in range(4):contacts.append(box(2.5,.42,.42,x=-24.5,y=y+(j-1.5)*2,z=6.1))
  n=pfx+'-visible-contacts-four';a.add(n,compound(contacts),'contact','#b6bdaf',['photo-5']);main.append(n)
 # Separate 4P highvoltage+RS485 and2P rawbattery domain sourcehousings.
 for i,(x,poles)in enumerate([(-5.4,4),(11.3,2)]):
  pfx='terminal-'+str(i);width=(poles-1)*3.96+4.5;q=box(width,6.0,8.0,x=x,y=-24.5,z=4.0,r=.3).cut(box(width-1.4,5.3,6.0,x=x,y=-25.25,z=4.9,r=.15));a.add(pfx+'-orange-closedroof-open-mouth',q,'connector','#d98d38',['photo-1','photo-5','official-docs'],notes='Distinct4P PWR485/BAT2P sourceinterfaces; directterminalincludesHV, notGrove/Qwiic. Unknownvendor/key/localpin1 disabled.');main.append(pfx+'-orange-closedroof-open-mouth');contacts=[]
  for j in range(poles):
   xx=x+(j-(poles-1)/2)*3.96;contacts.append(box(.65,3.1,.65,x=xx,y=-24.4,z=9.3).union(box(.65,.65,2.9,x=xx,y=-23.15,z=9.3)))
  n=pfx+'-visible-bent-contacts-'+str(poles);a.add(n,compound(contacts),'contact','#b3b9ae',['photo-5']);main.append(n)
 # SMA: actualexternalthreadedannulus/deepdielectric, no inventedcenterpin orcertifiedthread.
 n='sma-gold-external-annulus';q=ybore(2.9,9,-8.8,26.5,8.1).cut(ybore(1.9,6,-8.8,30.0,8.1));a.add(n,q,'rf-connector','#b9a044',['photo-1','photo-5','dimensions'],notes='Sourcecoaxouterthreadedannulus, unknowncentercontactgender/threadpitch/fit, notpassivemultidropbus.');fixed.append(n)
 n='sma-gold-hex-nut';q=cq.Workplane('XZ').polygon(6,9.0).extrude(1.35).translate((-8.8,28.1,8.1)).cut(ybore(2.7,2,-8.8,26.5,8.1));a.add(n,q,'rf-connector','#b9a044',['photo-1','photo-5']);fixed.append(n)
 ts=np.linspace(0,math.pi*2*7,225);points=[[-8.8+2.96*math.cos(t),28.6+5.8*t/(14*math.pi),8.1+2.96*math.sin(t)]for t in ts];n='sma-source-visible-helical-ridge';a.add(n,tube(points,.17,8),'rf-connector','#b9a044',['photo-1','photo-5'],notes='Visiblehelicalridgeestimated0.83mmpitch, notmanufacturingthreadorfitacceptance.');fixed.append(n)
 n='sma-visible-dielectric-annulus';a.add(n,ybore(1.8,1.2,-8.8,33.8,8.1).cut(ybore(.55,1.5,-8.8,33.65,8.1)),'rf-connector','#d4cfa8',['photo-1','photo-5'],notes='Ownvisiblelightdielectric/centraldarkbore; actualcentercontactdetailunseen.');fixed.append(n)
 # DCsource face isroundsocket beside centralPAPER, not anextra rocker/SIMport.
 n='dc-input-source-deep-socket';q=box(8.4,.8,8.5,x=9.5,y=26.85,z=3.85,r=.2).union(ybore(3.5,3.3,9.5,24.8,8.1)).cut(ybore(2.7,4.2,9.5,24.2,8.1));a.add(n,q,'connector','#17201b',['photo-10','schematic','official-docs','dimensions'],notes='OwnroundDCinputopening; physicalinnercontact/polarity/diameterfitunverified. SpecmodelDC0440...2.0vsdiagramDC5.5notresolved. Nofictionalmiddleport.');fixed.append(n)
 n='dc-input-dark-rear-well';a.add(n,ybore(2.65,.25,9.5,24.2,8.1),'connector','#101712',['photo-10'],notes='Boundedsource-darkrearwell, notinventedconductorpin/polarity.');fixed.append(n)
 shell.append(a.paper('case-own-catm-white-paper',9,[0,0,520,140],[40,9.4],[27.012,0,7.5],rotation=[0,math.pi/2,math.pi/2],radiusMm=.35,notes='OwnactualCatMbasepaperonly fromsourcequad; nohostbody/UI/CE label. SourceBluetoothUSBWiFiicons remainactualprinting only, notthisSKUfeatures. Approximate40×9.4mm,0.012mmrenderclearance.'))
 shell.append(a.paper('case-own-dc-colored-paper',10,[0,0,160,250],[6.6,10.0],[0,27.012,7.9],rotation=[-math.pi/2,0,math.pi],radiusMm=.2,notes='OwnactualcentralDC9-24V/1Acoloredpaper rectifiedonly, notanextraopeningorstandardizedconnectorclaim.'))
 # Own actual colored pin/function paper strips, finite casefaces belowmouths.
 shell.append(a.paper('case-own-hy-function-strip',11,[0,0,640,50],[40,2.4],[-27.012,0,1.5],rotation=[0,-math.pi/2,-math.pi/2],radiusMm=.08,notes='OnlyownsourcepaperunderthreeHYmouths, actualcoloredfunctionprinting, approximateperspectivewarp. Notaport/PCBphoto paintedoverplastic.'))
 shell.append(a.paper('case-own-pwr485-function-strip',12,[0,0,420,60],[17.3,2.1],[-5.4,-27.012,1.4],rotation=[math.pi/2,0,0],radiusMm=.06,notes='Onlyactualblue/yellow/HV/GND4Ppaper, rightneighborBATexcludedbycrop. Printedrolesarenot3Dlocalpin1acceptance.'))
 shell.append(a.paper('case-own-bat-function-strip',13,[0,0,205,60],[8.5,2.1],[11.3,-27.012,1.4],rotation=[math.pi/2,0,0],radiusMm=.06,notes='OnlyactualBATpink/blackpaperstrip, sourceunreadablepartsnotretyped. BatteryrailnotHV12V.'))
 # Two includedfunctional terminalmates, ownvisiblewireholes/topscrews.
 for i,(poles,x,y)in enumerate([(4,48,38),(2,48,54)]):
  pfx='included-terminal-'+str(i);parts=[];width=(poles-1)*3.96+5.8;z=1.0
  # Own SOURCE6: rearhighscrewbank/frontlowstep,4Ptworibs/2Ponecentralrib.
  q=box(width,5.8,3.6,x=x,y=y-2.1,z=z,r=.45).union(box(width,4.2,7.2,x=x,y=y+2.9,z=z,r=.45))
  for xx in ([x-3.96,x+3.96]if poles==4 else[x]):
   rib=cq.Workplane('YZ').polyline([(y+.8,z+3.6),(y+.8,z+6.4),(y-2.7,z+3.6)]).close().extrude(.9).translate((xx-.45,0,0));q=q.union(rib)
  for j in range(poles):
   xx=x+(j-(poles-1)/2)*3.96;q=q.cut(ybore(1.2,6.2,xx,y-5.1,z+1.75)).cut(cyl(1.3,3,xx,y+2.5,z+5.3))
  n=pfx+'-orange-housing-'+str(poles)+'wireholes';a.add(n,q,'connector','#d98d38',['photo-6','official-docs'],notes='Own SOURCE6 rearhighscrewbank/frontlowstep;4P has2slopebraces,2P has1centralbrace. Truefrontcircularwireopenings. Vendor/key/internalclamp/pin1unknown, parkednotinstalled; nootherSKUoutlineused.');parts.append(n);rears=[];screws=[]
  for j in range(poles):
   xx=x+(j-(poles-1)/2)*3.96;rears.append(ybore(1.16,.25,xx,y+.85,z+1.75));screws.append(cyl(1.1,.65,xx,y+2.5,z+5.6).cut(box(1.65,.3,.3,x=xx,y=y+2.5,z=z+6)))
  for n,q,col in[(pfx+'-dark-wirewell-rears',compound(rears),'#243026'),(pfx+'-visible-screws-'+str(poles),compound(screws),'#b7bdb2')]:a.add(n,q,'fastener'if'screws'in n else'connector',col,['photo-6']);parts.append(n)
  resources.append((pfx,parts))
 # IncludedSMAantenna, separatelyparked; uncalibratedestimate, not attached/claimed RFfit.
 ant=[];x=72;y=-60;z=5.2
 n='included-antenna-source-black-rod';q=ybore(3.4,88,x,y+18,z).union(cq.Workplane('XY').sphere(3.4).translate((x,y+106,z))).union(ybore(4.0,14,x,y+4,z));a.add(n,q,'rf-resource','#171d19',['photo-6','official-docs'],notes='Ownvisiblerod/steppedlowerbody, approx110mmlength fromrelativephoto, ±10mm. Noantenna gain/frequency/fit inferredfromshape.');ant.append(n)
 n='included-antenna-knuckle';a.add(n,xbore(4.2,8,x-4,y+12,z),'rf-resource','#1a211c',['photo-6']);ant.append(n)
 n='included-antenna-knurled-collar';q=ybore(4.6,6,x,y,z).cut(ybore(2.5,3,x,y-.1,z));a.add(n,q,'rf-resource','#1a211c',['photo-6'],notes='Ownsourceknurledenvelopecollar/deepopening, exactthread/innercontactunknown.');ant.append(n)
 for j in range(12):
  t=j*2*math.pi/12;n='included-antenna-knurl-'+str(j);a.add(n,ybore(.2,5.3,x+4.5*math.cos(t),y+.35,z+4.5*math.sin(t)),'rf-resource','#242a25',['photo-6']);ant.append(n)
 resources.append(('included-antenna',ant))
 # OwnUS12V1Aadaptervisibleenvelope/cord/tip; notA024XT30andnotnewfictitiousnameplate.
 psu=[];x=-72;y=-7;z=0
 n='included-psu-visible-black-envelope';q=box(42,62,26,x=x,y=y,z=z,r=3.2);a.add(n,q,'power-resource','#1d2420',['photo-6','photo-0','official-docs'],notes='Ownsourcevisibleenvelopeestimated42×62×26mm ±10mm, nocaseCAD/nametagdimension. Included12V1AUSbarreloutput, notA024XT30. Hiddenback/mainsassemblynotfilled.');psu.append(n)
 for sx in[-1,1]:
  n='included-psu-visible-edge-rib-'+str(sx);a.add(n,box(1.4,53,1.3,x=x+sx*17.7,y=y,z=25.7,r=.5),'power-resource','#202722',['photo-6']);psu.append(n)
 # Onlytwoactuallyvisiblemetalstubfaces, nofullstandardACblades orgroundpin invented.
 for i,xx in enumerate([x-6,x+6]):
  n='included-psu-source-visible-metal-stub-'+str(i);a.add(n,box(2.0,.85,2.4,x=xx,y=y+22,z=26.0,r=.1),'contact','#aeb7b1',['photo-6'],notes='Onlysourcevisiblemetalstubendbehindcord; wholemainsbladegeometry/countofhiddencontacts/polaritynotcertified.');psu.append(n)
 n='included-psu-actual-cord-estimate';points=[]
 for j in range(3):
  for t in np.linspace(0,2*math.pi,90,endpoint=False):points.append([x+14*math.cos(t),y+30*math.sin(t),28.3+j*2.3])
 # Tiedvisibleloop estimate; path/length not actual cable routing contract.
 a.add(n,tube(points,1.05),'power-resource','#101a13',['photo-6'],notes='Sourcevisibleboundedcoiledintegralcordestimate. Exactlength/bendlocus/tiehiddenroutingunknown; notanewlooseconsumablecable.');psu.append(n)
 n='included-psu-visible-strain-relief';a.add(n,xbore(3.0,6.0,-51,y-22,5.0),'power-resource','#151f18',['photo-6']);psu.append(n)
 n='included-psu-output-cord-to-barrel';points=[[-45,y-22,5],[-40,y-22,5],[-35,y-25,4],[-33,y-32,4],[-35,y-38,4]];a.add(n,tube(points,1.05),'power-resource','#111b14',['photo-6']);psu.append(n)
 n='included-psu-barrel-black-grip';a.add(n,ybore(3.3,11,-35,y-49,4.0),'power-resource','#19221c',['photo-6']);psu.append(n)
 n='included-psu-barrel-hollow-metal-tip';a.add(n,ybore(2.5,7,-35,y-56,4).cut(ybore(1.2,7.3,-35,y-56.1,4)),'contact','#aeb8b1',['photo-6'],notes='Actualvisiblehollowbarreltip exteriorestimate, noinner/outerdiameterpolarityfitcertification.');psu.append(n);resources.append(('included-psu',psu))
 a.anchors=[dict(id='m5bus-host',type='M5-Bus-30-male',centerMm=[19,0,21.5],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Sourcephysical30male, logicaltableknown butschema/diagramnumberingcomplement31/localpin1/mirror/hostposeunverified; notthroughstackfemale',sourceIds=['official-docs','dimensions','photo-1','photo-5'])]
 for i,(y,role)in enumerate([(13,'I2C'),(0,'GPIO'),(-13,'UART')]):a.anchors.append(dict(id='hy-'+role.lower(),type='HY2.0-4P-'+role,centerMm=[-27.4,y,6.3],rotation=[0,-math.pi/2,0],allowConnections=False,pinOrderStatus='Distinct5Vhostbreakout,3Dlocalpin1/key/matingunverified; noautomaticQwiic3V3compatibility',sourceIds=['official-docs','schematic','photo-5']))
 for id,type,center in[('pwr485','VH3.96-4P-HV-RS485',[-5.4,-27.5,8.2]),('battery','HT3.96-2P-BAT',[11.3,-27.5,8.2]),('dc-input','barrel-DC-unknown-fit',[9.5,28.1,8.1]),('sma','SMA-RF-unknown-center-contact',[-8.8,35.5,8.1])]:a.anchors.append(dict(id=id,type=type,centerMm=center,rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='Logicaldomainonly; physicalpin1/polarity/diameter/gender/key/fitunverified',sourceIds=['official-docs','schematic','photo-1','photo-5']))
 for id,parts in resources:a.anchors.append(dict(id=id,type='included-functional-resource',centerMm=[0,0,0],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Separatelyparkedresource, ownvisiblegeometryonly; nofit/polarity/pin1/connectionacceptance',sourceIds=['official-docs','photo-6']))
 groups=[group('case-inspection',shell,[0,0,-23],ref,'Owncase/paperinspectiononly, noactualdisassemblycertification.'),group('visible-board-inspection',main,[43,0,17],ref,'Onlyobservedwhitecarrier/bus/3HY/2terminalsourcefaces; UNKNOWNback visible, hiddenboardcount/layoutnotasserted.'),group('internal-unknown-space-inspection',unknown,[0,0,6],['official-docs','photo-1'],'NONPHYSICAL space cage/tag explicitly unknown boardcount/layout, not actualboardthickness/coordinates.'),group('fixed-ports-inspection',fixed,[0,9,0],['photo-1','photo-4','photo-5'],'Sourcefixedports/2bottominserts keptvisible; nofit orsourceinteriorassemblyinferred.')]+[group(id+'-inspection',parts,[0,0,4+i*2],['photo-6'],'Sourceincludedfunctionalresource separatelyparked, notcertifiedmating/routing/disassembly.')for i,(id,parts)in enumerate(resources)]
 report=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['provenance'].update(cadStatus='OwnM119drawing/photo-generatedgeometry; noexactnativeCADaccepted fromactualcomplete1002entryhardwaretree.',sourceLicense='Generatedgeometryinproject; manufacturerphotographs/PDFretainpublisher rights, notprojectMIT.',reproducer=dict(file='tools/rebuild-m119-iot-base-catm.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,observedBoardCarriers=1,totalHiddenBoardCountKnown=False,hiddenModemPose='UNKNOWN',internalUnknownSpace=dict(nonphysical=True,notMeasuredBoardThicknessOrPose=True,actualBoardCountOrLayoutNotInferred=True),physicalMating=False,guestExecution=False);m['presentation']['focusTargets']=[dict(id='internal-unknown',label='内部空间 UNKNOWN · 板数/布局未知',partId='internal-unknown-nonphysical-space-tag'),dict(id='unknown',label='白色已见板背 UNKNOWN · 展开',partId='pcb-main-unknown-back'),dict(id='hy',label='3个不同功能 HY 口 · 禁连',partId='hy-0-i2c-closedroof-open-mouth'),dict(id='kit',label='随附 12V 电源 · 非 XT30',partId='included-psu-visible-black-envelope')];m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Ownsourceboundedvisiblecase/carrier/header/ports/bottomfeatures/paper',includedFunctionalResources=[dict(item='M119mainbase',packageQuantity=1,modeledQuantity=1,hiddenDetail='HiddenPCBcount/modem/MicroSIMcarrier/routingUNKNOWN'),dict(item='SMAantenna',packageQuantity=1,modeledQuantity=1,hiddenDetail='Uncalibratedsize/hiddencontacts/thread/RFunknown'),dict(item='12V1AUSbarreloutputadapter',packageQuantity=1,modeledQuantity=1,hiddenDetail='Envelope/cordestimate, twovisiblemetalstubsonly; hiddenmainsback/label/fitunknown'),dict(item='VH3.96-4Pfunctionalterminalmate',packageQuantity=1,modeledQuantity=1,hiddenDetail='Ownrearhigh/frontlowstep/2slopebraces/circularwireholes/topscrewsvisible, vendor/key/internalclamp/pin1unknown'),dict(item='VH3.96-2Pfunctionalterminalmate',packageQuantity=1,modeledQuantity=1,hiddenDetail='Ownrearhigh/frontlowstep/1centralbrace/circularwireholes/topscrewsvisible;BATspecHT/IncludesVHconflict, vendor/key/internalclamp/pin1unknown')],mechanicalStandaloneExcluded=['DINmountplate','Loosescrews/hexkey'],controllerIncluded=False,noBehaviorImplemented=True);m['dimensionsScope']='Officialnominal80×54×33 scopeunknown. ExactlinkedPDF54²R5case15high andmaleextremity21.5. SMAandHY/terminalmouths physicallyprotrudeoutside54case, actualmainboundsandallparkedfunctionalresourceboundsreportedseparately; no54SMAclippingor80casestretch.';write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Useemptyoutput';print(json.dumps(build(args.output),ensure_ascii=False))
