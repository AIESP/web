#!/usr/bin/env python3
"""Own M031-Z COMX3observedPCBcarriers/radio shield/stack/DC/SMA/antenna; hiddenMCU UNKNOWN."""
import argparse,json,math,pathlib
import cadquery as cq,numpy as np,trimesh,cv2
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-comx-zigbee-m031-z'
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
def polygon_solid(poly,depth,z):
 points=[]
 for v in list(poly.exterior.coords)[:-1]:
  if not points or math.dist(v,points[-1])>1e-9:points.append(v)
 q=cq.Workplane('XY').polyline(points).close()
 for h in poly.interiors:q=q.polyline(list(h.coords)[:-1]).close()
 return q.extrude(depth).translate((0,0,z))
def build(output):
 from shapely.geometry import Polygon
 from shapely.ops import unary_union
 a=ModuleAsset(ID,output);caseParts=[];main=[];adapter=[];rf=[];shieldParts=[];resource=[];ref=['official-docs','photo-1','photo-2','photo-3','photo-4','dimensions'];silver='#b3b8ad';gold='#bca658';black='#202a25';registration=dict(main=dict(source='photo-1',mountCentersPx=[[215,214],[589,215],[214,589],[589,590]],knownPitchMm=[44,44],scalePixelsPerMm=[374.5/44,375/44],originPx=[401.75,401.5]),back=dict(source='photo-3',mountCentersPx=[[217,249],[582,249],[217,615],[582,615]],knownPitchMm=[44,44],scalePixelsPerMm=[365/44,366/44],originPx=[399.5,432]),adapter=dict(source='photo-2',mountCentersPx=[[219,250],[590,249],[219,618],[590,619]],knownPitchMm=[44,44],scalePixelsPerMm=[371/44,369/44],originPx=[404.5,434.5],estimatedBoardSizeMm=[32.4,45.7]),uncertainty='Photoaffineregistration~0.8mm; boardheights/connectorprojection~1mm; noCAD/1to1/fit acceptance.')
 def xy(px,py,side='main'):
  r=registration[side];return((px-r['originPx'][0])/r['scalePixelsPerMm'][0],(r['originPx'][1]-py)/r['scalePixelsPerMm'][1])
 def uv(side):
  r=registration[side];sx,sy=r['scalePixelsPerMm'];cx,cy=r['originPx'];return[(-sx if side=='back'else sx)/800,0,cx/800,0,sy/800,1-cy/800]
 def posrect(cx,cy,w,h):return[[x+cx,y+cy]for x,y in rect(w,h)]
 def add(name,q,role,color,sources=ref,target=main,notes='Ownvisiblephotoenvelope, position/depthestimate; nohiddenchipidentity/fit inferred.'):
  a.add(name,q,role,color,sources,notes=notes);target.append(name);return name
 def photo(name,texture,poly,center,transform,refs,*,side='front',target=main,rotation=(0,0,0),notes='Onlyfiniteactualsurface sourcepixels; noapron/alphafakedholes.'):
  assert poly.is_valid
  polygons=sorted(list(poly.geoms)if poly.geom_type=='MultiPolygon'else[poly],key=lambda x:-x.area);kept=[q for q in polygons if q.area>=.01];assert kept
  if len(polygons)>1:registration.setdefault('disjointPhotoRegions',[]).append(dict(name=name,actualRegions=len(polygons),keptRegions=len(kept),omittedTinyAreaThresholdMm2=.01,omittedPrintingUnknown=True))
  for i,q in enumerate(kept):
   ident=name if i==0 else name+'-island-'+str(i);a.photo(ident,texture,list(q.exterior.coords)[:-1],center,transform,refs,holes=[list(h.coords)[:-1]for h in q.interiors],side=side,notes=notes);a.derived[-1]['geometry']['rotation']=list(rotation);target.append(ident)
  return name
 # Trueopenframe. Twoemptyvisible sideopenings +oneinstalledSMA, threevents/DCnotch.
 outer=box(54,54,13.2,r=4.5);inner=box(51.2,51.2,13.6,z=-.2,r=3.5);q=outer.cut(inner)
 q=q.cut(xbore(2.7,5,25,3,10.75)).cut(ybore(3.0,5,-5,25,4.2)).cut(ybore(3.0,5,5,-29.5,4.2))
 q=q.cut(box(5,8.8,5.2,x=26,y=-14,z=-.1))
 for x in[-3,-1,1]:q=q.cut(box(.65,5,3.8,x=x,y=-27,z=5.4,r=.28))
 add('own-comx-black-open-frame',q,'shell',black,target=caseParts,notes='Own54square13.2case, cornerR4.5photoestimate. Trueemptyroundopenings/3ventslots/DCU-notch, notfunctionalconnectorlabels. Drawingdifferentedgeframes/fituncertainty retained.')
 for i,(x,y)in enumerate([(x,y)for x in[-18,18]for y in[-22,22]]):
  add(f'own-inner-case-post-{i}',cyl(1.8,10.6,x,y,1.6).cut(cyl(.72,10.9,x,y,1.5)),'shell',black,target=caseParts)
  add(f'own-inner-case-tab-{i}',box(3.5,4,1.0,x=x,y=math.copysign(24.2,y),z=11.2,r=.3),'shell',black,target=caseParts)
  add(f'own-front-black-hex-head-{i}',cyl(1.55,.55,x,y,12.2).cut(cq.Workplane('XY').polygon(6,1.45).extrude(.30).translate((x,y,12.5))),'fastener','#26302b',target=caseParts,notes='Ownblackfrontheadvisible, estimatedhexrecess; shank/threadnotinferred.')
  head=cyl(1.65,.45,x,y,-.45).cut(box(2.2,.38,.22,x=x,y=y,z=-.46)).cut(box(.38,2.2,.22,x=x,y=y,z=-.46));add(f'own-back-silver-cross-head-{i}',head,'fastener',silver,sources=['photo-3','dimensions'])
 # Maincarrier: actual30pinholes,13internalholes,8mount,3DCslottedholes; noinventedextraMCU.
 bankSpecs=[('top-left',3,xy(298,225)[0],xy(298,225)[1]),('top-middle',2,xy(402,225)[0],xy(402,225)[1]),('top-right',4,xy(489.5,225)[0],xy(489.5,225)[1]),('bottom-left',2,xy(284.5,578)[0],xy(284.5,578)[1]),('bottom-right',2,xy(484.5,578)[0],xy(484.5,578)[1])]
 mh=[circle(x,y,1.55)for x in[-22,22]for y in[-22,22]]+[circle(x,y,.72)for x in[-18,18]for y in[-22,22]]+[circle(-20+(row-.5)*2.54,(j-7)*2.54,.48)for row in range(2)for j in range(15)]
 mh +=[circle(cx+(j-(n-1)/2)*2.54,cy,.48)for _,n,cx,cy in bankSpecs for j in range(n)]
 dcpads=[(16.55,-8.45),(16.55,-11.8),(16.55,-16.95)];mh +=[posrect(x,y,2.2,.85)for x,y in dcpads]
 mainOutline=Polygon(rounded(50.6,50.6,3.3)).difference(Polygon(posrect(25,-14,7,10.5)));assert mainOutline.geom_type=='Polygon';a.pcb([50.6,50.6,1.6],[0,0,.8],id='pcb-main',outline=list(mainOutline.exterior.coords)[:-1],holes=mh,labelSide='none',color='#26352c',notes='Ownblackfront/whitebackonecarrier, 50.6squareoutlineestimatedfromown44pitch, DCnotch/54actualholes. Noemptyunknownmainboard invented. Layoutunderadapterfromdocumentedbarebaseview, exactshippedrevision/poseunverified.');a.derived[-1].update(kind='plate',sourceIds=ref);a.derived[-1]['geometry']['depthMm']=1.6;main.append('pcb-main')
 # M5Bus hasobservedfemale andmale ends, electricalthroughmapping unverified.
 housing=box(5.4,39.4,7.9,x=-20,z=1.6,r=.15);contacts=[];male=[]
 for row in range(2):
  for j in range(15):
   x=-20+(row-.5)*2.54;y=(j-7)*2.54;housing=housing.cut(box(1.32,1.32,6.6,x=x,y=y,z=3.05,r=.09));contacts.append(box(.48,.48,.5,x=x,y=y,z=3.25));male.append(box(.64,.64,4.4,x=x,y=y,z=-3.8).faces('<Z').edges().chamfer(.09))
 add('own-m5bus30-female-housing-30recesses',housing,'connector','#151d18',sources=['photo-1','photo-2','dimensions']);add('own-m5bus30-recessed-contacts-30',compound(contacts),'contact',silver,sources=['photo-1','photo-2']);add('own-m5bus30-male-thirty-actual-ends',compound(male),'contact',silver,sources=['photo-3','photo-5','photo-6','dimensions'],notes='Own30projectingmaleends visible inobliques/drawing, estimated3.8projection±0.8not13.2casearrow; noactualpin1/mating/vendorcertification.')
 # Two6positionDIPs, drawnfromownbarecarrier, nosimulatedswitchgesture.
 masks=[Polygon(posrect(-20,0,5.9,40.0))];capMasks=[]
 for i,(label,px,py,w,h,color)in enumerate([('uart',337,435,4.8,8.8,'#1c231f'),('configuration',396,315,8.5,5.0,'#a48b14')]):
  x,y=xy(px,py);body=box(w,h,2.3,x=x,y=y,z=1.6,r=.15);slides=[];pins=[]
  for k in range(6):
   xx=x if i==0 else x+(k-2.5)*1.27;yy=y+(k-2.5)*1.27 if i==0 else y;body=body.cut(box(2.1,.88,.65,x=xx,y=yy,z=3.32,r=.1)if i==0 else box(.88,2.1,.65,x=xx,y=yy,z=3.32,r=.1));slides.append(box(1.1,.7,.65,x=xx-.35 if i==0 else xx,y=yy if i==0 else yy-.35,z=3.28,r=.1))
   for sign in[-1,1]:pins.append(box(.65,.55,.32,x=x+sign*(w/2+.35)if i==0 else xx,y=yy if i==0 else y+sign*(h/2+.35),z=1.65))
  add('own-'+label+'-six-switch-housing',body,'switch',color,sources=['photo-1','official-docs']);add('own-'+label+'-six-sliders',compound(slides),'switch','#d8cba1',sources=['photo-1']);add('own-'+label+'-twelve-smt-ends',compound(pins),'contact',gold,sources=['photo-1']);masks.append(Polygon(posrect(x,y,w+1.5,h+1.5)))
 # Visiblemotherboardpowerparts: identifiersonlywhereobservable, notMCU.
 for name,px,py,w,h,d,col in [('source-main-inductor',491,391,5.4,4.4,2.5,'#77796e'),('source-main-regulator-package',535,391,2.5,3.5,1.15,'#202720'),('source-main-diode-a',449,425,4.7,2.25,1.25,'#252c25'),('source-main-diode-b',449,454,4.7,2.25,1.25,'#252c25')]:
  x,y=xy(px,py);add(name,box(w,h,d,x=x,y=y,z=1.6,r=.12),'visible-component',col,sources=['photo-1','photo-2']);masks.append(Polygon(posrect(x,y,w+.35,h+.35)))
  crop=[int(px-w*(374.5/44)/2+2),int(py-h*(375/44)/2+2),int(px+w*(374.5/44)/2-2),int(py+h*(375/44)/2-2)];tex=a.crop(name+'-actual-top',1,crop,size=[w-.35,h-.35]);photo(name+'-source-top',tex,Polygon(rounded(w-.35,h-.35,.08)),[x,y,1.6+d+.008],[1/(w-.35),0,.5,0,1/(h-.35),.5],['photo-1'],notes='Onlyownvisiblepackageprinting cropped, notchipMCUidentity/firmwareproof.')
 # Sixvisiblecapacitorbodiesand12metalends plus6regulatorleads.
 caps=[];ends=[]
 for px,py,w,h in[(465,357,1.2,2.4),(480,357,1.2,2.4),(495,357,1.2,2.4),(510,357,1.2,2.4),(518,423,1.65,1.2),(518,444,1.65,1.2)]:
  x,y=xy(px,py);caps.append(box(w,h,1.15,x=x,y=y,z=1.6,r=.08));masks.append(Polygon(posrect(x,y,w+.25,h+.25)))
  for sy in[-1,1]:ends.append(box(w,.34,1.17,x=x,y=y+sy*(h/2-.12),z=1.6))
 x,y=xy(535,391)
 for sign in[-1,1]:
  for j in range(3):ends.append(box(.6,.5,.25,x=x+sign*1.65,y=y+(j-1)*1.05,z=1.6))
 add('own-main-six-visible-tan-capacitors',compound(caps),'visible-component','#bdac7c',sources=['photo-1']);add('own-main-capacitor-and-six-regulator-metal-ends',compound(ends),'contact',silver,sources=['photo-1'])
 # Assembledsource2capfacechosen, nofalseEFTlotcode-to-voltageinterpretation.
 x,y=xy(570,465,'adapter');add('own-main-electrolytic-black-cylinder',cyl(2.85,6.2,x,y,1.6),'visible-component','#202822',sources=['photo-2']);add('own-main-electrolytic-aluminium-lid',cyl(2.72,.12,x,y,7.8),'contact',silver,sources=['photo-2']);tex=a.crop('own-assembled-source-cap-lid',2,[546,441,594,489],size=[5.1,5.1]);photo('own-main-electrolytic-source-print',tex,Polygon(circle(0,0,2.55)),[x,y,7.928],[1/5.1,0,.5,0,1/5.1,.5],['photo-2'],notes='Actualassembledphoto220/25Vprint, notinput25Vpermission. BarebaseEFTlotmarknotclaimedvoltageconflict.');masks.append(Polygon(circle(x,y,3.05)))
 # Actualfivebank13visibleopenings onbaseandadapter, internalroute/pin1unknown.
 def bank(label,n,cx,cy,z,h,target,legs=False):
  body=box(n*2.54+.4,2.8,h,x=cx,y=cy,z=z,r=.12);contacts=[];tails=[]
  for j in range(n):
   x=cx+(j-(n-1)/2)*2.54;body=body.cut(box(1.2,1.2,h-.45,x=x,y=cy,z=z+.5,r=.08));contacts.append(box(.42,.42,.35,x=x,y=cy,z=z+.55));tails.append(box(.55,.55,1.9,x=x,y=cy,z=z-1.9))
  add(label+'-housing-'+str(n)+'openings',body,'internal-connector','#17231b',sources=['photo-1','photo-2','photo-4'],target=target,notes='Ownvisiblebankonly, shortfemale-likeopenings/recessedmetal estimated; hiddenvendor/spring/gender-matingdepth/pin1 notcertified.');add(label+'-recessed-contacts',compound(contacts),'contact',silver,sources=['photo-1','photo-2','photo-4'],target=target)
  if legs:add(label+'-visible-underboard-ends',compound(tails),'contact',silver,sources=['photo-4'],target=target,notes='Ownobliquevisiblelegs, installedoverlap/referenceposeestimated, nophysicalconnectorfitacceptance.')
 for name,n,cx,cy in bankSpecs:bank('own-base-bank-'+name,n,cx,cy,1.6,2.6,main);masks.append(Polygon(posrect(cx,cy,n*2.54+1,3.3)))
 # DC truecavity/centralpositivecontact, noGrove/EUplugresourcesincluded.
 dc=box(8.5,9.4,6.7,x=23.15,y=-14,z=-.2,r=.15).cut(xbore(2.75,7.8,20.8,-14,2.45));add('own-dc5521-black-open-socket',dc,'connector','#151d17',sources=['photo-1','photo-5','official-docs'],notes='OwnvisibleDC5521 5.5x2.1positivecenter, openbore/backstop reconstructedfromsource; insertiondepth/materialtoleranceunknown.');add('own-dc5521-centre-positive-pin',xbore(1.05,4.3,22.3,-14,2.45),'contact',silver,sources=['photo-1','official-docs']);dcmetal=[]
 for xx,yy in dcpads:dcmetal.append(box(2.0,.65,1.9,x=xx,y=yy,z=-.25))
 add('own-dc-three-visible-solder-tabs',compound(dcmetal),'contact',silver,sources=['photo-3']);masks.append(Polygon(posrect(22.5,-14,10.5,10.5)))
 # OnlydocumentedsourceSMAvisiblethreadcollars; pitch/contactfitnotcertified.
 sma=cyl(2.8,11.0).rotate((0,0,0),(1,0,0),-90).translate((-5,25,4.2));sma=sma.cut(ybore(2.05,4.5,-5,31.8,4.2));add('own-source-sma-female-barrel',sma,'rf-connector',gold,sources=['photo-2','photo-3','dimensions'],target=caseParts,notes='OwnSMAoutsidecase9mmprojection nominal; coarsevisiblethreadrings/innercontactsourcebounded, exactpitch/polarity/RFfitunknown.')
 collar=cq.Workplane('XY').polygon(6,8).extrude(1.4).rotate((0,0,0),(1,0,0),-90).translate((-5,27.3,4.2));rings=[ybore(3.05,.27,-5,31.7+i*.64,4.2).cut(ybore(2.65,.5,-5,31.6+i*.64,4.2))for i in range(6)];add('own-sma-hex-nut-and-visible-rings',compound([collar]+rings),'contact',gold,sources=['photo-2','photo-3'],target=caseParts);add('own-sma-recessed-dielectric',ybore(1.9,.8,-5,31.8,4.2).cut(ybore(.5,1.0,-5,31.7,4.2)),'rf-dielectric','#e5e3c8',sources=['photo-2','photo-3'],target=caseParts);add('own-sma-recessed-contact-annulus',ybore(.55,.6,-5,32.1,4.2).cut(ybore(.25,.8,-5,32.0,4.2)),'contact',gold,sources=['photo-2','photo-3'],target=caseParts)
 # Finiteblackfront/photoannotations excludedwithoutmodifyingretainedpixels.
 im=np.array(Image.open(a.source_photo(1)).convert('RGB'));hsv=cv2.cvtColor(im,cv2.COLOR_RGB2HSV);blue=((hsv[:,:,0]>85)&(hsv[:,:,0]<125)&(hsv[:,:,1]>110)&(hsv[:,:,2]>100)).astype('uint8')*255;cs,_=cv2.findContours(blue,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);annotationMasks=[]
 for c in cs:
  if cv2.contourArea(c)<4:continue
  poly=Polygon([xy(float(p[0][0]),float(p[0][1]))for p in c]).simplify(.04,preserve_topology=True).buffer(.18,quad_segs=4)
  if poly.is_valid and not poly.is_empty:annotationMasks.append(poly)
 registration['publisherBlueArrowMasks']=dict(method='HSVactualbluecontours/source2Dsimplify0.04mm+4segmentbuffer0.18mm thenfiniteUVsurfaceexclusion, notimageediting/alpha. Revealedplaincarrierzonehasunknownprinting.',count=len(annotationMasks))
 frontRegion=mainOutline.buffer(-.16).difference(unary_union([Polygon(h).buffer(.04)for h in mh]+masks+annotationMasks));photo('own-black-main-source-face',a.source_photo(1).name,frontRegion,[0,0,1.608],uv('main'),['photo-1','dimensions'],notes='OwnbarecarrierPCB/silk only, allraisedcomponents/headers/holes andpublisherbluearrows excludedbyactualfinitegeometry; unseenprintingthereunknown.')
 backMasks=[Polygon(h).buffer(.04)for h in mh]+[Polygon(circle(x,y,1.9))for x in[-18,18]for y in[-22,22]]+[Polygon(posrect(-20,0,6,40))]+[Polygon(posrect(x,y,2.5,1.15))for x,y in dcpads];backRegion=mainOutline.buffer(-.16).difference(unary_union(backMasks));photo('own-white-main-source-face',a.source_photo(3).name,backRegion,[0,0,-.008],uv('back'),['photo-3','dimensions'],side='back',notes='ActualwhitePCB/M5COM.Xprinting, notpaper/shellcolor. Metal/holesexcludedfinitegeometry; nomanipulatedmanufacturerprinting.')
 # ObservedgreenM5adapter, own32.4x45.7 estimate, actualfivebanks top/bottom.
 adapterBanks=[]
 for name,n,cx,cy in bankSpecs:
  # ownassembledsource2 registration, samefunctionalbanks withindependentposeestimate.
  sourcePix={'top-left':(302,258),'top-middle':(398,258),'top-right':(488,258),'bottom-left':(290,610),'bottom-right':(488,610)}[name];xx,yy=xy(*sourcePix,'adapter');adapterBanks.append((name,n,xx,yy))
 ah=[circle(cx+(j-(n-1)/2)*2.54,cy,.48)for _,n,cx,cy in adapterBanks for j in range(n)]+[circle(*xy(522,284,'adapter'),1.55),circle(*xy(283,582,'adapter'),1.55)]
 a.pcb([32.4,45.7,1],[0,0,5.9],id='pcb-green-adapter',outline=rounded(32.4,45.7,.4),holes=ah,labelSide='none',color='#078452',notes='OwnseparategreenM5adapterboard, 13visibleinternalconnectoropenings+2mountclearances. NotDRF32x16componentboard, notuniversal23pinHCorepinmap. Height/undersidehiddenlayoutunknown.');a.derived[-1].update(kind='plate',sourceIds=['photo-2','photo-4','dimensions']);a.derived[-1]['geometry']['depthMm']=1.0;adapter.append('pcb-green-adapter');amasks=[Polygon(h).buffer(.04)for h in ah]
 for name,n,cx,cy in adapterBanks:bank('own-adapter-bank-'+name,n,cx,cy,6.4,2.3,adapter,legs=True);amasks.append(Polygon(posrect(cx,cy,n*2.54+1,3.3)))
 # RealRFsubmoduleboard plus actualeightcastellatedopenings. HiddenMCUpackage omitted.
 rx,ry=xy(441,420,'adapter');rfCenter=[rx,ry];rh=[circle(s*6.35,-1.2-j*2.54,.52)for s in[-1,1]for j in range(4)];a.pcb([16,32,.8],[rx,ry,7.15],id='pcb-drf1609h',outline=rect(16,32),holes=rh,labelSide='front',labelSize=[13.5,3.375],labelOffset=[0,10],color='#1e3025',notes='ThirdobservedDRF1609Hsubstrate, manualnominal32x16/2.54/12.7rowspan retained. Ownphoto installedpose~0.8mm uncertainty. 8sourcevisibleplatedholes, unseen2debugpads/MCUpose notfabricated. UNKNOWNfrontunderactualshield.');a.derived[-1]['sourceIds']=['photo-2','photo-4','radio-footprint','radio-schematic'];rf +=['pcb-drf1609h'];amasks.append(Polygon(posrect(rx,ry,16.6,32.6)))
 rings=[];solder=[]
 for s in[-1,1]:
  for j in range(4):
   x=rx+s*6.35;y=ry-1.2-j*2.54;rings.append(cyl(1.05,.12,x,y,7.55).cut(cyl(.52,.3,x,y,7.45)));solder.append(box(1.15,1.6,.3,x=x+s*.8,y=y,z=6.8))
 add('own-drf-eight-visible-gold-annuli',compound(rings),'contact',gold,sources=['photo-2','photo-4','radio-footprint'],target=rf);add('own-drf-eight-visible-edge-solder-pads',compound(solder),'contact',silver,sources=['photo-2','photo-4'],target=rf,notes='Onlyactualvisible8edgesolderlands, hiddendebugpinsnotadded; nofit/truecomponentrevisioncertification.')
 # Shieldoutline in ownassembledsource2, notgenericrectangularMCUcap.
 shieldPoly=Polygon([xy(x,y,'adapter')for x,y in[(378,301),(509,301),(509,433),(486,433),(486,528),(408,528),(408,433),(378,433)]]);shield=polygon_solid(shieldPoly,2.05,7.55);add('own-drf-source-stepped-rf-shield',shield,'rf-shield','#b9bba4',sources=['photo-2','photo-4','radio-footprint'],target=shieldParts,notes='Sourceactualsteppedshieldoutline; estimated2.05height, hiddenCC2630/ROMcoprocessorposition/boardcount notinferred. ClosedpositiveCGnotmanufacturingcanthickness.');sregion=shieldPoly.buffer(-.18);photo('own-drf-actual-shield-print',a.source_photo(2).name,sregion,[0,0,9.608],uv('adapter'),['photo-2','photo-4'],target=shieldParts,notes='OnlyownDRF1609H/2.4GHzsourceprinting onactualsteppedmetalshield. Notuniqueunitidentity orfirmwareversion.')
 # Ownvisiblegreenboardpower/SMDparts. Bodies+metals, noinventedMCU.
 specs=[('linear-regulator',305,480,3.8,6.7,1.6,'#222a22'),('small-inductor',336,522,3.3,3.8,1.9,'#435246'),('small-regulator',315,569,2.3,2.7,.9,'#222a22'),('status-driver',301,299,2.2,2.0,.8,'#222a22')];adapterEnds=[]
 for name,px,py,w,h,d,col in specs:
  x,y=xy(px,py,'adapter');add('own-adapter-'+name,box(w,h,d,x=x,y=y,z=6.4,r=.1),'visible-component',col,sources=['photo-2','photo-4'],target=adapter,notes='Sourcevisiblepowerpackage, notMCU; schematicname/locationnotautomaticallymappedfromgenericHCore.');amasks.append(Polygon(posrect(x,y,w+.5,h+.5)))
  for sign in[-1,1]:
   for j in range(3):adapterEnds.append(box(.75,.5,.25,x=x+sign*(w/2+.2),y=y+(j-1)*.95,z=6.4))
  tex=a.crop('own-adapter-'+name+'-source-top',2,[int(px-w*(371/44)/2+2),int(py-h*(369/44)/2+2),int(px+w*(371/44)/2-2),int(py+h*(369/44)/2-2)],size=[w-.35,h-.35]);photo('own-adapter-'+name+'-actual-top',tex,Polygon(rounded(w-.35,h-.35,.06)),[x,y,6.4+d+.008],[1/(w-.35),0,.5,0,1/(h-.35),.5],['photo-2'],target=adapter)
 # Actualregulator3-pin/thermal-tabshape, notonlyflatlabel.
 x,y=xy(305,480,'adapter');adapterEnds.append(box(2.8,3.5,.3,x=x+2.2,y=y,z=6.4));passives=[]
 for i,(px,py,w,h,col)in enumerate([(305,328,1.2,2.0,'#c1b183'),(305,351,1.2,2.0,'#c1b183'),(349,329,1.2,2.0,'#c1b183'),(349,344,1.2,2.0,'#c1b183'),(353,387,1.2,2,'#c1b183'),(353,402,1.2,2,'#c1b183'),(333,436,1.2,2,'#b4a478'),(347,436,1.2,2,'#b4a478'),(294,510,1.2,2,'#c1b183'),(310,510,1.2,2,'#c1b183'),(298,561,1.2,2,'#c1b183'),(331,560,1.2,2,'#c1b183')]):
  x,y=xy(px,py,'adapter');passives.append(box(w,h,.8,x=x,y=y,z=6.4,r=.06));amasks.append(Polygon(posrect(x,y,w+.3,h+.3)))
  for s in[-1,1]:adapterEnds.append(box(w,.3,.82,x=x,y=y+s*(h/2-.1),z=6.4))
 add('own-adapter-twelve-visible-passive-bodies',compound(passives),'visible-component','#bdae7b',sources=['photo-2','photo-4'],target=adapter);add('own-adapter-visible-package-legs-and-tabs',compound(adapterEnds),'contact',silver,sources=['photo-2','photo-4'],target=adapter)
 # TwoactualSTA/DATLEDpackages andS1tactileKEY.
 for name,px,py,col in [('sta',335,350,'#74a885'),('dat',338,397,'#73908c')]:
  x,y=xy(px,py,'adapter');add('own-adapter-'+name+'-led',box(1.5,1.15,.75,x=x,y=y,z=6.4,r=.1),'led',col,sources=['photo-2','photo-4','radio-schematic'],target=adapter);amasks.append(Polygon(posrect(x,y,1.9,1.55)))
 x,y=xy(405,557,'adapter');add('own-adapter-key-switch-body',box(5.5,2.7,1.2,x=x,y=y,z=6.4,r=.2),'switch','#a1a68e',sources=['photo-2','photo-4','radio-schematic'],target=adapter);add('own-adapter-key-black-button',cyl(.92,.6,x,y,7.6),'switch','#30372b',sources=['photo-2','photo-4'],target=adapter);amasks.append(Polygon(posrect(x,y,5.9,3.1)))
 # VisibleU.FL/IPEXandonlysource-visiblecoaxsegment, hiddentailrouteunknown.
 ix,iy=xy(494,555,'adapter');u=cyl(1.3,.6,ix,iy,6.4).cut(cyl(.65,.8,ix,iy,6.3));add('own-adapter-ipex-receptacle',u,'rf-connector',gold,sources=['photo-2','photo-4'],target=adapter);add('own-adapter-ipex-plug-cap',box(2.7,2.9,.65,x=ix,y=iy,z=7.0,r=.2),'rf-connector',gold,sources=['photo-2'],target=adapter);amasks.append(Polygon(posrect(ix,iy,3.2,3.3)))
 def tube_polyline(points,radius):
  chunks=[]
  for p0,p1 in zip(points,points[1:]):
   v=np.array(p1)-np.array(p0);L=float(np.linalg.norm(v));z=np.array([0.,0.,1.]);axis=np.cross(z,v);angle=math.degrees(math.acos(float(v[2]/L)));q=cyl(radius,L)
   if np.linalg.norm(axis)>1e-8:q=q.rotate((0,0,0),tuple(axis),angle)
   elif v[2]<0:q=q.rotate((0,0,0),(1,0,0),180)
   chunks.append(q.translate(tuple(p0)))
  for p in points:chunks.append(cq.Workplane('XY').sphere(radius).translate(tuple(p)))
  q=chunks[0]
  for p in chunks[1:]:q=q.union(p)
  return q
 cablePoints=[[ix,iy,7.65],[7,-16,7.8],[0,-18.2,7.5],[-9,-20,6.8],[-17,-21.6,5],[-21,-22.5,3.4]];add('own-source-visible-coax-segment',tube_polyline(cablePoints,.65),'rf-cable','#171c17',sources=['photo-2'],target=adapter,notes='Onlyownphoto2visibleUFL-to-lowleftsegment, hiddenremainingroute/endunderheadernotinvented, notcompleteRFcoaxmanufacturingmodel.')
 aregion=Polygon(rounded(32.05,45.35,.35)).difference(unary_union(amasks));photo('own-green-adapter-source-face',a.source_photo(2).name,aregion,[0,0,6.408],uv('adapter'),['photo-2','dimensions'],target=adapter,notes='Onlyvisiblegreenboard/silk, raisedparts/module/holesexcludedfinitegeometry, noSMA/case/airphotopastedonPCB.')
 # Explicitnonphysicalhiddenlayoutcage andtagbeneathactualclosedshield.
 cage=[]
 for xx in[rx-7,rx+7]:
  for yy in[ry+1,ry+13]:cage.append(box(.18,.18,1.25,x=xx,y=yy,z=7.8))
 for xx in[rx-7,rx+7]:
  for zz in[7.8,9.05]:cage.append(box(.18,12,.18,x=xx,y=ry+7,z=zz))
 for yy in[ry+1,ry+13]:
  for zz in[7.8,9.05]:cage.append(box(14,.18,.18,x=rx,y=yy,z=zz))
 add('internal-unknown-nonphysical-space-cage',compound(cage),'unknown-spatial-placeholder','#4c8f8b',sources=['official-docs','photo-4'],target=rf,notes='NONPHYSICALshieldedlayoutspace annotation, notmeasuredadditionalPCB/diecount/thickness/coordinates.')
 tex='internal-unknown-generated-tag.webp';im=Image.new('RGBA',(720,180),(16,43,43,255));d=ImageDraw.Draw(im)
 glyphs={'A':['01110','10001','10001','11111','10001','10001','10001'],'B':['11110','10001','10001','11110','10001','10001','11110'],'C':['01111','10000','10000','10000','10000','10000','01111'],'D':['11110','10001','10001','10001','10001','10001','11110'],'E':['11111','10000','10000','11110','10000','10000','11111'],'H':['10001','10001','10001','11111','10001','10001','10001'],'I':['11111','00100','00100','00100','00100','00100','11111'],'K':['10001','10010','10100','11000','10100','10010','10001'],'L':['10000','10000','10000','10000','10000','10000','11111'],'N':['10001','11001','11001','10101','10011','10011','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'P':['11110','10001','10001','11110','10000','10000','10000'],'R':['11110','10001','10001','11110','10100','10010','10001'],'S':['01111','10000','10000','01110','00001','00001','11110'],'T':['11111','00100','00100','00100','00100','00100','00100'],'U':['10001','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001'],'Y':['10001','10001','01010','00100','00100','00100','00100'],'/':['00001','00001','00010','00100','01000','10000','10000'],' ':['00000']*7}
 def text(line,y,scale):
  x=(720-(len(line)*6-1)*scale)//2
  for char in line:
   for yy,row in enumerate(glyphs[char]):
    for xx,v in enumerate(row):
     if v=='1':d.rectangle((x+xx*scale,y+yy*scale,x+(xx+1)*scale-1,y+(yy+1)*scale-1),fill=(240,250,245,255))
   x+=6*scale
 text('UNKNOWN',7,12);text('HIDDEN LAYOUT',104,4);text('NONPHYSICAL SPACE',144,4);im.save(a.out/tex,lossless=True);a.textures.append(dict(file=tex,sourceId='official-docs',method='ExplicitgeneratedUNKNOWNUItag usingown5x7bitmapglyphs, nofontfiles and NOTmanufacturerprinting/PCBtexture.',alpha='UniformopaqueUIpanel'))

 n='internal-unknown-nonphysical-space-tag';a.derived.append(dict(id=n,kind='label',texture=tex,geometry=dict(sizeMm=[14,3.5],centerMm=[rx,ry+3,9.05],rotation=[0,0,0]),basis='unknown',sourceIds=['official-docs','photo-4'],notes='NONPHYSICALUNKNOWNUIonly, notrealhiddenPCBcount/thickness/pose.'));rf.append(n)
 # ActualsidewhiteSKU paper, ownperspective-rectification, noflatgrayapron/retypedfont.
 quad=np.array([[356,590],[463.5,547],[461,587],[356,629.5]],np.float32);paperSize=[38,8];texture='own-side-com-zigbee-paper.webp';source=np.array(Image.open(a.source_photo(6)).convert('RGB'));H=cv2.getPerspectiveTransform(quad,np.array([[0,0],[759,0],[759,159],[0,159]],np.float32));warped=cv2.warpPerspective(source,H,(760,160),flags=cv2.INTER_LINEAR);Image.fromarray(warped).save(a.out/texture,lossless=True);a.textures.append(dict(file=texture,sourceId='photo-6',method='Ownactualwhitepaperquad perspectiverectifiedwithbilinearCV, no replacementprinting.',quadXY=quad.astype(float).tolist(),physicalSizeMm=paperSize,alpha='Opaqueactualpaperonly'));a.derived.append(dict(id='own-side-com-zigbee-paper',kind='label',texture=texture,geometry=dict(sizeMm=paperSize,centerMm=[-27.008,0,6.4],rotation=[-math.pi/2,-math.pi/2,0]),basis='image-measurement',sourceIds=['photo-6','dimensions'],notes='OnlyactualwhiteCOM.ZigBeepaper, estimated38x8±1.5pose. Physicalcarrierblackframeprotectedfromgold/purplepaperrecolor.'));caseParts.append('own-side-com-zigbee-paper')
 # Includedantenna: independentlyparked,108mm estimatedfromownkit, notborrowedSKUdimensions.
 antennaBase=[42,0,4.5];rod=xbore(2.35,83.3,66,0,4.5).union(cq.Workplane('XY').sphere(2.35).translate((149.3,0,4.5)));add('included-own-antenna-black-rod',rod,'included-resource','#151c17',sources=['photo-0','photo-5','photo-6'],target=resource,notes='Onlyownexternalantennaenvelope, about108mmwhole ±10mm photoestimate, internalconductor/gain/impedance/fitunknown. Notmounted/calibrateddimension.')
 hinge=xbore(3.55,18,47,0,4.5).union(cyl(3.6,7.0,65,0,1.0));add('included-own-antenna-visible-hinge-base',hinge,'included-resource','#171f19',sources=['photo-0','photo-5','photo-6'],target=resource,notes='Actualvisiblehingebase parkedstraight forinspection, no certifiedhingeaxis/motion/mating.')
 rings=[xbore(3.65,.30,46+i*.65,0,4.5).cut(xbore(3.1,.6,45.9+i*.65,0,4.5))for i in range(8)];add('included-own-antenna-knurled-collar',compound(rings),'included-resource','#2e382e',sources=['photo-5','photo-6'],target=resource)
 coupler=xbore(3.1,5.0,42,0,4.5).cut(xbore(2.45,3.5,41.9,0,4.5));add('included-own-antenna-visible-sma-coupling',coupler,'included-resource',gold,sources=['photo-0','photo-5','photo-6'],target=resource,notes='Sourcevisiblegoldoutercouplingonly, unseeninternalRFcontact notinvented; noSMAadapterhardwareincluded.')
 # Noactualbus/plugbuttons exposed, noneoftheseanchors allowedtosnap.
 a.anchors=[dict(id='m5bus-female',type='M5Bus-30-female',centerMm=[-20,0,9.5],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Visiblethroughgeometryonly; logical6switchableUARTrails/tableblanks/notNC, localpin1/mirror/hostmapping/fit/backfeedunverified.',sourceIds=['official-docs','photo-1','dimensions']),dict(id='m5bus-male',type='M5Bus-30-male',centerMm=[-20,0,-3.8],rotation=[math.pi,0,0],allowConnections=False,pinOrderStatus='Own30maleendsonwhiteback, notautomaticthroughnet/hostresourcecompatibility.',sourceIds=['photo-3','photo-5','photo-6','dimensions']),dict(id='dc-input',type='DC5521-5.5x2.1-centre-positive',centerMm=[27.4,-14,2.45],rotation=[0,math.pi/2,0],allowConnections=False,pinOrderStatus='Official5to12Vinput/DC5521positivecentre; actualbarrelinsertion/tolerance/powerselectorandbackfeedunknown, notGrove5V.',sourceIds=['official-docs','photo-1','photo-5']),dict(id='sma-radio',type='SMA-radio',centerMm=[-5,36,4.2],rotation=[-math.pi/2,0,0],allowConnections=False,pinOrderStatus='VisibleSMA, fullRFcentre/polarity/fit/cablehiddenrouteunverified; notwiredGPIO/I2C.',sourceIds=['photo-2','photo-3','official-docs']),dict(id='internal-ipex',type='UFL-IPEX-internal-radio',centerMm=[ix,iy,7.65],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Onlysourcevisibleinternalcoaxend, hiddenentirecable/impedance/pincontactunknown.',sourceIds=['photo-2','photo-4']),dict(id='included-antenna',type='SMA-antenna',centerMm=antennaBase,rotation=[0,-math.pi/2,0],allowConnections=False,pinOrderStatus='Separatelyparkedownincludedantenna, nofunctionalRF/physicalfitacceptance.',sourceIds=['photo-0','photo-5','photo-6'])]
 groups=[group('case-inspection',caseParts,[-45,0,26],ref,'Ownframe/SMA/paper/blackheads moveforinspection, notcertifieddisassembly.'),group('adapter-inspection',adapter,[45,0,14],['photo-2','photo-4'],'Ownobservedgreenboard/parts/connectors/knowncoaxsegment separatedforinspection, hiddenroute/fitunknown.'),group('drf-substrate-inspection',rf,[45,0,30],['photo-2','photo-4','radio-footprint'],'ThirdactuallyobservedDRFsubstrate withUNKNOWNshieldedlayout/NONPHYSICALspace, notextraMCUboardinference.'),group('shield-inspection',shieldParts,[70,0,45],['photo-2','photo-4'],'OwnsteppedRFshield separatedtoexposeUNKNOWN, nohiddenchipinvented. Maincarrier andincludedantenna remainstationary.')]
 report=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['provenance'].pop('commit');m['provenance']['treeSha']=a.plan['officialHardwareTree'];m['provenance']['sourceObjectType']='Git tree; no exact manufacturer CAD accepted';m['provenance'].update(cadStatus='NoexactnativeM031ZCADaccepted. OwnM031articlephotos+linkedCOMXfamilydimensions+DRFcomponentdrawing boundedCG; nocopiedUnitZigbee/otherCOMXnativegeometry.',sourceLicense='OwnCGprojectcode; manufacturerphotos/technicaldrawings retainpublisherrights, notprojectMIT.',reproducer=dict(file='tools/rebuild-m031z-comx-zigbee.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,observedBoardCarriers=3,minimumObservedBoardCarriers=3,totalHiddenBoardCountKnown=False,carriers=['black-white-main','green-adapter','DRF1609Hsubstrate'],mainMcu='CC2630F128CortexM3hidden',rfMacCoprocessor='CortexM0ROMhidden',actualMcuPackageAndPose='UNKNOWN',internalVisibleBanks=[3,2,4,2,2],m5BusFemaleAndMaleObserved=True,dipPhysicalSwitches=[6,6],includedAntennaWholeLengthEstimateMm=108,antennaUncertaintyMm=10,unseenRfContactsOrCableRoute='UNKNOWN',internalUnknownSpace=dict(nonphysical=True,notMeasuredBoardThicknessOrPose=True,actualBoardCountOrLayoutNotInferred=True),physicalMating=False,guestExecution=False);m['presentation']['focusTargets']=[dict(id='shielded-layout-unknown',label='屏蔽内 UNKNOWN · 非物理空间',partId='internal-unknown-nonphysical-space-tag'),dict(id='drf-board-unknown',label='DRF真实小板 · 未知芯片布局',partId='pcb-drf1609h-unknown-front'),dict(id='uart-selector',label='6路UART DIP · host方向需核',partId='own-uart-six-switch-housing'),dict(id='dc5521',label='DC5521 · 5–12V中心正',partId='own-dc5521-black-open-socket')];m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Sourcebounded3observedcarrier/frame/steppedshield/30male-female/two6DIP/powerpackages/DC/SMA/IPEXknowncoax/whitePCB/actualsidepaper',includedFunctionalResources=[dict(item='M031-ZCOMXZigbeemodule',packageQuantity=1,modeledQuantity=1,hiddenDetail='HiddenCC2630/unknownlayout/count/totalcoaxroute/3Dpin1/fitunverified.'),dict(item='OwnincludedSMAantenna',packageQuantity=1,modeledQuantity=1,estimatedWholeLengthMm=108,uncertaintyMm=10,hiddenDetail='Outerrod/hinge/collaronly, hiddenRFcontacts/gain/conductor/fitunknown; independentparkingnotinstalled.')],embeddedControllerIncluded=True,hostControllerIncluded=False,noBehaviorImplemented=True,uniquePhysicalOrVirtualIdentityInstantiated=False);m['sourceRegistration']=registration;m['dimensionsScope']='54x54x13.2linkedcaseenvelope only, notcomplete30maleends/SMA9projection/includedantenna. Ownheight/referencepose/projectionestimates disclosed; actualThreefullassembly separate. DRF32x16componentnotgreen32.4x45.7adapter.';write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Useemptyoutput';print(json.dumps(build(args.output),ensure_ascii=False))
