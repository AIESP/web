#!/usr/bin/env python3
"""Own A005-V3 visible20keys/Faces22/blackback/2exposedswitches; hiddeninternals UNKNOWN."""
import argparse,json,math,pathlib
import cadquery as cq,numpy as np,trimesh,cv2
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-calculator3-a005-v3'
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
def case_outline():
 w=54.1;h=56.96;rise=3.01;r=5.1;y0=h/2-rise;cy=y0+r;dx=math.sqrt(r*r-(r-rise)**2);cx=-w/2+dx;t0=math.atan2((h/2)-cy,-dx);left=[[cx+r*math.cos(t),cy+r*math.sin(t)]for t in np.linspace(t0,-math.pi/2,19)];right=[[-x,y]for x,y in left[::-1]];bottom=[]
 for cx,t0 in[(w/2-5.05,0),(-w/2+5.05,-math.pi/2)]:bottom +=[[cx+5.05*math.cos(t),-h/2+5.05+5.05*math.sin(t)]for t in np.linspace(t0,t0-math.pi/2,19)]
 return left+right+[[w/2,-h/2+5.05]]+bottom+[[-w/2,-h/2+5.05]]
def build(output):
 from shapely.geometry import Polygon
 from shapely.ops import unary_union
 a=ModuleAsset(ID,output);caseParts=[];board=[];keys=[];visible=[];unknown=[];refs=['official-docs','dimensions','photo-0','photo-1','photo-2','photo-5'];mountY=-1.505;pcbY=-2.105;pcbBack=2.1;pcbTop=3.1;caseTop=11.2;capTop=11.8;gray='#b1b4af'
 # Own SOURCE1componentcentres, two independent source axes; no manufacturing/photo-fit acceptance.
 image=np.array(Image.open(a.source_photo(1)).convert('RGB'));lum=cv2.cvtColor(image,cv2.COLOR_RGB2GRAY);n,labels,stats,centres=cv2.connectedComponentsWithStats((lum<85).astype('uint8'));found=[dict(box=stats[i,:4].tolist(),center=centres[i].tolist())for i in range(1,n)if stats[i,4]>2000];assert len(found)==20;found=sorted(found,key=lambda q:q['center'][1]);rows=[sorted(found[i:i+4],key=lambda q:q['center'][0])for i in range(0,20,4)];sx=850/54.1;sy=878/56.96;px0=799;py0=801
 xs=[float(np.mean([row[j]['center'][0]for row in rows])-px0)/sx for j in range(4)];ys=[float(py0-np.mean([q['center'][1]for q in row]))/sy for row in rows];sourceRegistration=dict(sourceId='photo-1',sourceCasePixelBoundsEstimate=[374,362,1224,1240],sourceAxesPixelsPerMm=[sx,sy],sourceCenterPixels=[px0,py0],keyColumnXmm=xs,keyRowYmm=ys,sourceComponents=rows,method='OwnSOURCE1darkcap20connectedcomponents, gridrow/columnmean anddimension-scaledXYregistration. Uniformgridinferredfromphysicalarray, notsourceCAD/calibrated1:1. Positionuncertainty~0.5mm.');write(a.out/'source-registration.json',sourceRegistration)
 outline=Polygon(case_outline());assert outline.is_valid;inside=outline.buffer(-1.1,join_style=2);assert inside.geom_type=='Polygon';case=polygon_solid(outline,9.1,pcbBack).cut(polygon_solid(inside,7.7,pcbBack-.1))
 # Actualoneopenheadedge; no fictionalclosedwall hidingSOURCE5visiblemechanics.
 case=case.cut(box(49.6,7.0,7.7,y=26.0,z=2.0))
 for row,y in enumerate(ys):
  for col,x in enumerate(xs):case=case.cut(box(8.0,6.2,2.3,x=x,y=y,z=9.4,r=.85))
 # Ownlowrelief M5STACKchin outline, not a grayphotographapron or retypedfont.
 x0,y0,x1,y1=680,1160,920,1208;region=lum[y0:y1,x0:x1];mask=cv2.morphologyEx((region<190).astype('uint8')*255,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8));contours,hierarchy=cv2.findContours(mask,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE);glyphs=[]
 if hierarchy is not None:
  for i,c in enumerate(contours):
   if hierarchy[0,i,3]!=-1 or cv2.contourArea(c)<40:continue
   bx,by,bw,bh=cv2.boundingRect(c)
   if bw<3 or bh<8:continue
   def ring(c):return[[(float(p[0][0])+x0-px0)/sx,(py0-float(p[0][1])-y0)/sy]for p in c]
   holes=[];child=hierarchy[0,i,2]
   while child>=0:
    if cv2.contourArea(contours[child])>3:holes.append(ring(contours[child]))
    child=hierarchy[0,child,0]
   poly=Polygon(ring(c),holes).buffer(0).simplify(.035,preserve_topology=True)
   if poly.is_valid and poly.area>.03:glyphs.append(poly)
  for poly in glyphs:case=case.cut(polygon_solid(poly,.2,11.08))
 sourceRegistration['backBoardRegistration']=dict(boardOutlineEstimateMm=[51.5,50.6],boardCenterYmm=pcbY,mountCenterYmm=mountY,ownSource2InnerHeadPixels=[[520.5,474.5],[1087.5,475.5],[517.5,1167.5],[1086.5,1167.5]],knownHeadPitchMm=[36,44],uncertaintyMm=.8,method='Ownsource2fourinnerheadcentresanddimensionpitch, affinebackUV. Boardoutlineestimatedfromownblackfacerectangle, notgenericM124plate/copiedCAD.');sourceRegistration['chinM5StackRelief']=dict(sourceCropXYXY=[x0,y0,x1,y1],grayThreshold=190,morphologicalClosePixelKernel=[5,5],sourceContourSelfTouchRegularized=True,shadowEdgeJoinExplicitEstimate=True,contourCount=len(glyphs),simplificationMm=.035,estimatedCutDepthMm=.12,sourceOutlineOnly=True,depthAndReliefInterpretationNotManufacturingVerified=True);write(a.out/'source-registration.json',sourceRegistration)
 a.add('own-gray-case-concave-head-20holes',case,'shell',gray,refs,notes='Own54.1×56.96outline, topR5.1/rise3.01 andbottomR5.05 reconstructedfromownPDF/photo. Case9.1relativePCBplane; openheadedge/20realholes. M5STACKchintracefromownpixels estimatedshallowrelief, notfont replacement orcertifiedCAD.');caseParts.append('own-gray-case-concave-head-20holes')
 for i,(x,y)in enumerate([(x,mountY+dy)for x in[-22,22]for dy in[-22,22]]):
  n='source-visible-outer-m3-post-'+str(i);a.add(n,cyl(2.75,6.6,x,y,pcbTop).cut(cyl(1.5,6.9,x,y,pcbTop-.1)),'shell',gray,['photo-2','photo-5','dimensions'],notes='Ownvisiblecolumn/endpoints, estimated6.6height. Onlyknown4-M3attachmentlocations; hiddeninsert/thread/fitnotinvented.');caseParts.append(n)
 for i,(x,y)in enumerate([(x,mountY+dy)for x in[-18,18]for dy in[-22,22]]):
  n='source-visible-inner-screw-post-'+str(i);a.add(n,cyl(1.8,6.6,x,y,pcbTop).cut(cyl(.75,6.9,x,y,pcbTop-.1)),'shell',gray,['photo-2','photo-5','dimensions'],notes='Ownsourceopenedgepairedplasticpost, hiddenthread/shaftassemblyunknown.');caseParts.append(n)
 # Three ownsource-visible plasticretentionlips, no certifiedclipmotion/fit.
 for id,q in [('bottom',box(20,1.2,.7,y=-27.7,z=1.6,r=.15)),('left',box(1.8,26,.7,x=-26.15,y=pcbY,z=1.6,r=.15)),('right',box(1.8,26,.7,x=26.15,y=pcbY,z=1.6,r=.15))]:
  n='own-source-visible-retention-lip-'+id;a.add(n,q,'shell',gray,['photo-2','photo-3','photo-4','photo-6'],notes='Onlysource-visiblethinplasticlipenvelope, estimatedextent; no latchmotion/snapfitcertification.');caseParts.append(n)
 # Oneobservedblackbackcarrier, frontlayout/totalhiddenboardcount unknown.
 boardHoles=[circle(x,y+mountY-pcbY,1.6)for x in[-22,22]for y in[-22,22]]+[circle(x,y+mountY-pcbY,.78)for x in[-18,18]for y in[-22,22]]+[circle(-13.0+(j-2)*2.54,2.5-pcbY,.5)for j in range(5)]
 a.pcb([51.5,50.6,1],[0,pcbY,2.6],outline=rounded(51.5,50.6,3.3),holes=boardHoles,labelSide='front',labelSize=[31,7.75],labelOffset=[0,-10-pcbY],color='#28312d',notes='Onlyoneobservedblackbackphysicalcarrier; frontPCBpopulation/MCUpose/remainingmechanics/totalhiddenboardcountUNKNOWN. Graycarrierfrontcolorisestimate, notactualunseenmask/routing.');a.derived[-1]['sourceIds']=['official-docs','photo-2','photo-5','dimensions'];board.append('pcb-main')
 def regionAt(x,y,w,h):return[[px+x,py+y]for px,py in rect(w,h)]
 masks=[Polygon(h).buffer(.02)for h in boardHoles]+[Polygon(circle(x,y+mountY-pcbY,2.2))for x in[-22,22]for y in[-22,22]]+[Polygon(circle(x,y+mountY-pcbY,1.95))for x in[-18,18]for y in[-22,22]]+[Polygon(regionAt(0,22+mountY-pcbY,29.2,7.2)),Polygon(regionAt(19.0,10.6-pcbY,10.3,10.3))];u=unary_union(masks);faceRegion=Polygon(rounded(51.1,50.2,3.3)).difference(u);assert faceRegion.geom_type=='Polygon'and faceRegion.is_valid;faceOutline=list(faceRegion.exterior.coords)[:-1];faceHoles=[list(r.coords)[:-1]for r in faceRegion.interiors]
 board.append(a.photo('own-black-back-pcb-source',a.source_photo(2).name,faceOutline,[0,pcbY,2.092],[-15.7777777778/1600,.0454545455/1600,802.9727272727/1600,.0138888889/1600,15.7386363636/1600,1-830.6931818182/1600],['photo-2','dimensions'],holes=faceHoles,side='back',notes='OnlyactualblackPCB/silk, raisedheader/heads/physicalholes/identitypaper excludedbyfinitegeometry. Sampleidentifierremovedfromretainedreference; outerpixels exact. Backregistrationestimate±0.8mm, supporttestno dilation.'))
 for i,(x,y)in enumerate([(x,mountY+dy)for x in[-22,22]for dy in[-22,22]]):
  n='own-m3-visible-metal-foot-'+str(i);a.add(n,cyl(2.0,.9,x,y,1.2).cut(cyl(1.5,1.1,x,y,1.1)),'contact','#b29e55',['photo-2','photo-3','photo-4','dimensions'],notes='Onlyvisiblegoldannularfoot +official4-M3callout; nohiddenupperinsert/threadprofile/fitcertification.');board.append(n)
 for i,(x,y)in enumerate([(x,mountY+dy)for x in[-18,18]for dy in[-22,22]]):
  q=cyl(1.7,.4,x,y,1.7).cut(cq.Workplane('XY').polygon(6,1.65).extrude(.27).translate((x,y,1.65)));n='own-back-hexsocket-head-'+str(i);a.add(n,q,'fastener','#b7bfb8',['photo-2','dimensions'],notes='OwnvisibleHEXsocketmetalhead, notPhillips replacement. Hiddenshank/threaddepthunknown.');board.append(n)
 # Actual22femaleholes, no maleupperthroughport invented.
 y=mountY+22;housing=box(28.4,5.4,2.1,y=y,z=0,r=.15);contacts=[];feet=[]
 for row in range(2):
  for j in range(11):
   x=(j-5)*2.54;yy=y+(row-.5)*2.54;housing=housing.cut(box(1.25,1.25,1.85,x=x,y=yy,z=-.1,r=.1));contacts.append(box(.45,.45,.4,x=x,y=yy,z=1.15));fy=y+(row-.5)*6.0;feet.append(box(.7,.7,.2,x=x,y=fy,z=1.9))
 for n,q,col in[('own-faces22-female-housing-22holes',housing,'#171e19'),('own-faces22-recessed-contact-ends-22',compound(contacts),'#aeb8ad'),('own-faces22-visible-smd-legs-22',compound(feet),'#b9c2ba')]:a.add(n,q,'contact'if n!='own-faces22-female-housing-22holes'else'connector',col,['photo-2','photo-5','dimensions','schematic'],notes='Own2×11female sourceinterface. Housingprojection2.1mm photoestimate±0.5, outside10.6arrow. Recessedends/visiblefeetboundedestimate; hidden spring/tine/vendor/key/pin1/fitunknown.');board.append(n)
 rings=[]
 for j in range(5):rings.append(cyl(.85,.065,-13.0+(j-2)*2.54,2.5,2.035).cut(cyl(.5,.2,-13.0+(j-2)*2.54,2.5,1.99)))
 n='own-swd-five-empty-plated-holes';a.add(n,compound(rings),'contact','#afbdb3',['photo-2','dimensions','schematic'],notes='5actualemptyplatedSWDholes, no fictitiousdebugpinheader/probeincludedorI2Chub.');board.append(n)
 paper=a.paper('own-white-identity-paper-redacted',2,[425,552,582,709],[10,10],[19.0,10.6,2.078],rotation=[0,math.pi,0],radiusMm=.35,notes='Realownwhitepaperperimeter, manufactureruniqueQR/shortserial deliberatelyomitted insidepaper. IDREDACTEDisexplicitprivacyUI, notfactoryprinting/MCUUID/virtualunitidentity. Approximatepose, notadhesiveCAD.');a.textures[-1]['method']='Cropfromalreadyprivacy-derivedretainedsource. IDREDACTEDisgeneratedevidenceUI, notmanufacturerprinting; noidentifierinstantiation.';board.append(paper)
 # 20externalcaps useonlyactualowncap-toptexture, notgraycase photography.
 for row,y in enumerate(ys):
  for col,x in enumerate(xs):
   k=row*4+col;pfx='key-'+str(k).zfill(2);n=pfx+'-own-black-cap';a.add(n,box(7.8,6.0,1.4,x=x,y=y,z=10.4,r=.85),'keycap','#282c28',['photo-0','photo-1','dimensions'],notes='Oneactualof20visiblecaps, grayscaleowncapglyphnotretyped. Hidden20switchpositionsnotassertedfromcapalone; noinput/guesteventwired.');keys.append(n);b=rows[row][col]['box'];crop=[b[0]+6,b[1]+6,b[0]+b[2]-6,b[1]+b[3]-6];tex=a.crop(pfx+'-own-source-top',1,crop,radiusMm=0,size=[7.2,5.3]);name=pfx+'-actual-glyph-face';a.photo_surface(name,tex,rounded(7.2,5.3,.65),[x,y,11.808],[1/7.2,0,.5,0,1/5.3,.5],['photo-1','dimensions'],notes='OwnSOURCE1cap-toponly, finitefaceinsideactualtopcarrier. AC/M/%/divide/digits/plusminusgenuinephysicalglyph, protocolASCIIsemantics separate.');keys.append(name)
 # OnlytwoSMTswitches andtwoactuatorstems actuallyvisiblethroughownopenedge.
 for col in[1,2]:
  x=xs[col];y=ys[0];pfx='source-visible-top-switch-'+str(col);n=pfx+'-black-body';a.add(n,box(4,3,1.8,x=x,y=y,z=pcbTop,r=.15),'switch','#202823',['photo-5','schematic'],notes='Onlyactuallysource-visible2switchbodies, packageaxes4wide/3deep/2.5high fromown3×4×2.5schematic/sourcepose. Remaining18schematicswitches notfabricatedinhiddenlayout.');visible.append(n)
  metal=box(4.1,3.1,.25,x=x,y=y,z=4.9,r=.1).cut(cyl(.78,.4,x,y,4.84));clips=[]
  for side in[-1,1]:clips.append(box(.3,2.2,1.8,x=x+side*1.9,y=y,z=3.15).union(box(.9,2.2,.22,x=x+side*1.9,y=y,z=3.1)))
  n=pfx+'-metal-top-and-two-clips';a.add(n,metal.union(compound(clips)),'contact','#a1ada6',['photo-5','schematic']);visible.append(n)
  n=pfx+'-black-button';a.add(n,cyl(.72,.45,x,y,5.15),'switch','#202924',['photo-5']);visible.append(n)
  n=pfx+'-source-black-actuator-stem';a.add(n,cyl(.82,4.95,x,y,5.5).union(box(1.9,1.9,.7,x=x,y=y,z=9.7,r=.15)),'keycap','#202722',['photo-5'],notes='Onlytwoactuallyvisibleblackactuationstems, estimatedhiddenoverlap, nofullmechanicaltravelcertified.');keys.append(n)
 # ExplicitNONPHYSICALunknownspace, separatefromrealcarrier.
 edges=[]
 for x in[-17.5,17.5]:
  for y in[-14.5,14.5]:edges.append(box(.3,.3,3.9,x=x,y=y,z=3.6))
 for x in[-17.5,17.5]:
  for z in[3.6,7.5]:edges.append(box(.3,29,.3,x=x,z=z))
 for y in[-14.5,14.5]:
  for z in[3.6,7.5]:edges.append(box(35,.3,.3,y=y,z=z))
 n='internal-unknown-nonphysical-space-cage';a.add(n,compound(edges),'unknown-spatial-placeholder','#4c8f8b',['official-docs','photo-5'],basis='unknown',notes='NONPHYSICALillustrativeUNKNOWNvolume, chosenforannotationonly; notmeasuredPCBcount/layout/thickness/MCUpose orknownemptiness.');unknown.append(n)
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
 a.anchors=[dict(id='faces-panel-bus',type='Faces-Panel-Bus-22-female',centerMm=[0,mountY+22,0],rotation=[math.pi,0,0],allowConnections=False,pinOrderStatus='Logicalsignalsknown, producttable/schematicrowodd-evenmirrorframe and3Dlocalpin1/mirror/vendor/matingunverified. NotGrove/Qwiic/M5Bus30/throughstack.',sourceIds=['official-docs','schematic','dimensions','photo-2','photo-5']),dict(id='swd-five-empty-pads',type='SWD-5-unpopulated-plated-holes',centerMm=[-13.0,2.5,2.1],rotation=[math.pi,0,0],allowConnections=False,pinOrderStatus='Unpopulateddebugholes, logicalVCC/SWCLK/SWDIO/NRST/GNDfromJ2; physical3Dpin1/probe/contactdiameter/fitunknown. NotuserI2C/Groveport.',sourceIds=['schematic','dimensions','photo-2'])]
 groups=[group('gray-case-inspection',caseParts,[44,0,24],refs,'Ownshell/posts/estimatedchinrelief movedforinspection, notmanufacturingdisassembly.'),group('keys-inspection',keys,[44,0,35],['photo-0','photo-1','photo-5'],'20actualexternalcaps/ownsourcefaces+2visibleactuatorstems, noclick/guestinputcontract. Observedboard/2switches/UNKNOWNremainstationaryandvisible; onlydeclarednonzeroinspectionmotions.')]
 report=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['provenance'].update(cadStatus='OwnexactA005-V3drawing/photo-generated geometry. NoexactnativeCADacceptedfromactualcomplete1002entryhardwaretree; nolegacyFacesMEGA328modelsubstitution.',sourceLicense='Owngeneratedgeometryinproject, manufacturerphotographs/PDFretainpublisher rights, notprojectMIT. Unique sampleidentityomittedfromretainedphoto/texture.',reproducer=dict(file='tools/rebuild-a005v3-calculator3.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,observedBoardCarriers=1,totalHiddenBoardCountKnown=False,externalKeyCaps=20,schematicSwitches=20,directlySourceVisibleSwitches=2,hiddenMcuPose='UNKNOWN',hiddenRemainingMechanics='UNKNOWN, notfabricated18switchposes',internalUnknownSpace=dict(nonphysical=True,notMeasuredBoardThicknessOrPose=True,actualBoardCountOrLayoutNotInferred=True),physicalMating=False,guestExecution=False,sourceIdentityRedacted=True);m['presentation']['focusTargets']=[dict(id='internal-unknown',label='内部 UNKNOWN · 非物理板数/布局占位',partId='internal-unknown-nonphysical-space-tag'),dict(id='board-front-unknown',label='已见板的未知正面 · 展开',partId='pcb-main-unknown-front'),dict(id='female22',label='22P母口 · 编号/插合禁连',partId='own-faces22-female-housing-22holes'),dict(id='source-visible-switches',label='源图确见2轻触开关',partId='source-visible-top-switch-1-black-body')];m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Own20externalkeycaps/graycase/openedge/observedblackPCBback/22female/5SWD/4metalfeet/4hexheads/2exposedswitches/redactedpaper',includedFunctionalResources=[dict(item='A005-V3FacesCalculator3panel',packageQuantity=1,modeledQuantity=1,hiddenDetail='MCUpose/remaining18switchposes/routing/totalhiddenboardcountunknown. Femaledepthphotomeasurementestimate, pin1/fitdisabled.')],controllerIncluded=False,requiredHostExample='CoreS3+FacesBottom3, neitherincluded',noBehaviorImplemented=True,uniquePhysicalOrVirtualIdentityInstantiated=False);m['dimensionsScope']='OwnPDF54.1×56.96footprint.9.1case/10case-tofeet/10.6cap-tofeet distinctarrowendpoints, notwhole22Pprojection. Headerestimated2.1belowPCBreference makesactualfullbboxseparate; capsource0.008displayclearance reported. No10.6forcedsocketshrink, noofficialmanufacturingCAD/fit.';m['sourceRegistration']=sourceRegistration;write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Useemptyoutput';print(json.dumps(build(args.output),ensure_ascii=False))
