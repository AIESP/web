#!/usr/bin/env python3
"""Offline exact-SKU FacesKeyboard3 bounded exterior; no guest/mating approval."""
import argparse,json,math,pathlib
import numpy as np,cv2,trimesh,cadquery as cq
from PIL import Image
from shapely.geometry import Polygon,Point,box as polybox
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-faces-keyboard-v3-a003'
class FacesAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);f=m.faces;adj=m.vertex_faces[f.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);face=m.face_normals;own=np.repeat(face,3,axis=0);candidate=face[idx];valid&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));n=(candidate*(m.area_faces[idx]*valid)[...,None]).sum(1);n/=np.linalg.norm(n,axis=1)[:,None];n[abs(n)<1e-12]=0
  values=np.concatenate([m.vertices[f].reshape(-1,3),n],1).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=[values[:,:3].min(0).tolist(),values[:,:3].max(0).tolist()],**extra));self.offset+=values.nbytes;return m,values
def outline():
 q=[]
 def quad(a,b,c):
  for t in np.linspace(0,1,17):q.append(((1-t)**2*np.array(a)+2*(1-t)*t*np.array(b)+t*t*np.array(c)).tolist())
 quad([-27.05,28.48],[-26.9,25.47],[-21.92,25.47]);q.append([21.92,25.47]);quad([21.92,25.47],[26.9,25.47],[27.05,28.48]);q.append([27.05,-23.43])
 for angle in np.linspace(0,-math.pi/2,25)[1:]:q.append([22+5.05*math.cos(angle),-23.43+5.05*math.sin(angle)])
 q.append([-22,-28.48])
 for angle in np.linspace(-math.pi/2,-math.pi,25)[1:]:q.append([-22+5.05*math.cos(angle),-23.43+5.05*math.sin(angle)])
 return q
def extrusion(poly,height,z):
 points=[]
 for p in list(poly.exterior.coords)[:-1]:
  if not points or np.linalg.norm(np.array(p)-points[-1])>1e-7:points.append(p)
 return cq.Workplane('XY').polyline(points).close().extrude(height).translate((0,0,z))
def project(H,p):return cv2.perspectiveTransform(np.float32(p).reshape(-1,1,2),H).reshape(-1,2)
def build(out):
 a=FacesAsset(ID,out);refs=['official-docs','dimensions','photo-5','photo-6'];frame=Polygon(outline());inner=frame.buffer(-1.2,join_style=1);assert inner.geom_type=='Polygon'
 case=extrusion(frame,10,-10).cut(extrusion(inner,8.81,-10.01))
 # Rear edge has the own visible22P socket, not a solid wall crossing it.
 # Unknown pocket depth is bounded to clear that observed body without moving
 # the registered connector or claiming an exact hidden molded notch.
 case=case.cut(box(29,5.8,1.3,y=22,z=-10.01))
 # Own front image rectangle gives an approximate projection only. Independent
 # drawing remains the scale source; local slots/caps follow the actual pixels.
 frontPixels=np.float32([[374,357],[1224,357],[1224,1243],[374,1243]])
 frontMm=np.float32([[-27.05,28.48],[27.05,28.48],[27.05,-28.48],[-27.05,-28.48]])
 frontH=cv2.getPerspectiveTransform(frontPixels,frontMm);photo=np.array(Image.open(a.source_photo(5)).convert('RGB'))
 #35 physical caps are detected independently from own front photograph.
 gray=cv2.cvtColor(photo,cv2.COLOR_RGB2GRAY);count,labels,stats,centers=cv2.connectedComponentsWithStats(np.uint8(gray<85));selected=[]
 for component,(x,y,w,h,area)in enumerate(stats):
  if component and w>40 and h>60 and area>1500 and 350<x<1250 and 450<y<1160:selected.append((component,int(x),int(y),int(w),int(h),int(area),centers[component]))
 selected.sort(key=lambda q:(round((q[6][1]-612)/160),q[6][0]));assert len(selected)==35
 names=['q','w','e','r','t','y','u','i','o','p','a','s','d','f','g','h','j','k','l','del','alt','z','x','c','v','b','n','m','dollar','ok','aa','zero','space','sym','fn'];keyRecords=[];keyIds=[];keyShapes=[]
 mode3={32:0,28:1,27:2,26:3,25:4,24:5,23:6,22:7,21:8,31:9};special={20:'PC14/BTN_ALT',29:'PC15/BTN_ENTER',30:'PC13/BTN_AA',33:'PF0/BTN_SYM',34:'PF1/BTN_FN'}
 for index,(name,entry)in enumerate(zip(names,selected)):
  component,x,y,w,h,area,center=entry;mask=np.uint8(labels==component)*255;contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);pixels=cv2.approxPolyDP(max(contours,key=cv2.contourArea),.7,True)[:,0,:];shape=Polygon(project(frontH,pixels));rawArea=shape.area;shape=shape.buffer(0);assert shape.geom_type=="Polygon" and shape.is_valid and shape.area>8 and abs(shape.area-rawArea)<.05;keyShapes.append(shape);case=case.cut(extrusion(shape.buffer(.12,join_style=1),1.5,-1.35));id='key-'+name;keyIds.append(id);a.add(id,extrusion(shape,1.88,-1.28),'button','#171a19',['photo-5','dimensions'],notes='Own35-cap source silhouette. Top0.6mm is the own9.7-vs9.1mm drawing scope; hidden stem1.28mm estimate, no switch/guest behavior.')
  scan=dict(mode=1,bit=9-index)if index<10 else dict(mode=2,bit=19-index)if index<20 else dict(mode=3,bit=mode3[index])if index in mode3 else dict(directSpecial=special[index])
  keyRecords.append(dict(id=id,physicalLabel=name,physicalRow=0 if index<10 else 1 if index<20 else 2 if index<30 else 3,physicalColumn=index if index<10 else index-10 if index<20 else index-20 if index<30 else index-30,sourceKeyIndex=index,schematicSwitch='S'+str(index+1),scan=scan,sourceComponent=component,sourceContourPixels=pixels.tolist(),outlineMm=list(shape.exterior.coords)[:-1],centerMm=list(shape.centroid.coords)[0],basis='Ownphoto physical cap and pinned exactSKU STM32 scan source; physical rows differ from3matrix scan modes plus5special inputs.',uncertainty='Photo registration/camera approx±0.5mm; not manufacturing tolerance.'))
 ledCenters=project(frontH,[[438,1089],[1157,1089]]).tolist()
 for x,y in ledCenters:case=case.cut(box(2.5,3.7,1.5,x=x,y=y,z=-1.35,r=.1))
 a.add('case-front',case,'shell','#b5b9b5',refs,notes='Own56.96x54.1 outline; 10mm case envelope vs9.1 face-to-board drawing scope, back socket extends further. Hollow rear cavity, rear connector clearance and1.2mm wall are bounded estimates; hidden clips/layout unknown.')
 caseIds=['case-front']
 for i,x in enumerate([-25.7,25.7]):
  name='side-visible-retaining-bar-'+str(i);a.add(name,box(.45,20,.75,x=x,y=-2,z=-9.5,r=.1),'shell','#c1c4c1',['photo-3','photo-6','photo-9'],notes='Observed white side bar only; not LED, USB or electrical port. Hidden retention function unverified.');caseIds.append(name)
 name='bottom-visible-retaining-bar';a.add(name,box(20,.45,.75,y=-26.85,z=-9.5,r=.1),'shell','#c1c4c1',['photo-3','photo-6','photo-9']);caseIds.append(name)
 for i,(x,y)in enumerate([(x,y)for x in [-18,18]for y in [-22,22]]):
  q=cyl(2.05,6.9,x,y,-8.1).cut(cyl(1.05,7.1,x,y,-8.2));name='bounded-head-support-'+str(i);a.add(name,q,'shell','#b5b9b5',['dimensions','photo-3','photo-4'],notes='Source-visible mounting head position, hidden supporting depth is an UNKNOWN viewing envelope. No thread/standard or assembly-fit approval.');caseIds.append(name)
 for i,(x,y)in enumerate([(x,y)for x in [-22,22]for y in [-22,22]]):
  name='bounded-corner-support-'+str(i);q=cyl(2.4,7.9,x,y,-9.1).cut(cyl(1.05,3.0,x,y,-9.11));a.add(name,q,'shell','#b5b9b5',['dimensions','photo-3','photo-4'],notes='Observed corner mounting point only; blind hidden support length estimated, not measured PCB mounting CAD.');caseIds.append(name)
 # Preserve only own visible embossed glyph pixels. The photograph is not a
 # white paper rectangle and does not recolour the surrounding case surface.
 inv=np.linalg.inv(frontH)
 for name,rect in [('m5stack',[681,1167,923,1218])]:
  x0,y0,x1,y1=rect;crop=photo[y0:y1,x0:x1];gray=cv2.cvtColor(crop,cv2.COLOR_RGB2GRAY).astype(np.float32);smooth=cv2.GaussianBlur(gray,(0,0),4);alpha=np.uint8(np.clip((abs(gray-smooth)-2.5)*55,0,255));count,lab,stats,_=cv2.connectedComponentsWithStats(np.uint8(alpha>0));keep=np.zeros_like(alpha)
  for label in range(1,count):
   if stats[label,cv2.CC_STAT_AREA]>=5:keep[lab==label]=alpha[lab==label]
  rgba=np.dstack([crop,keep]);file='front-own-glyph-'+name+'.webp';Image.fromarray(rgba).save(a.out/file,lossless=True);a.textures.append(dict(file=file,sourceId='photo-5',sourceSha256=sha(a.source_photo(5)),cropXYXY=rect,alphaMethod='Own local contrast against Gaussian sigma4 background, threshold2.5, alpha55x residual, components>=5pixels; source RGB literal, no regenerated font.',opaquePixels=int((keep>0).sum()),meaning='Visible moldedglyph appearance only, not identified paper/ink or measured engraving depth.'))
  polygon=project(frontH,[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]);low=polygon.min(0);high=polygon.max(0);id='front-own-glyph-'+name;a.derived.append(dict(id=id,kind='label',texture=file,geometry=dict(sizeMm=(high-low).tolist(),centerMm=[float((low[0]+high[0])/2),float((low[1]+high[1])/2),.015],rotation=[0,0,0]),basis='image-measurement',sourceIds=['photo-5','dimensions'],role='source-visible-glyph',notes='Existing alpha-tested label surface retains only exact own glyph pixels; this is a visible moldedglyph photograph, not identified white paper/ink or measured engraving depth. No fullface photographic wrap.'));caseIds.append(id)
 for row,rect in enumerate([[400,503,1198,568],[400,663,1197,727],[400,823,1197,886],[400,980,1197,1044]]):
  x0,y0,x1,y1=rect;points=project(frontH,[[x0,y0],[x1,y1]]);low=np.minimum(points[0],points[1]);high=np.maximum(points[0],points[1]);name='row-paper-'+str(row);a.paper(name,5,rect,(high-low).tolist(),[float((low[0]+high[0])/2),float((low[1]+high[1])/2),.015],radiusMm=.05,notes='One of four distinct own paper strips, entire own characters retained. Known strip between actual caps, not a whole keyboard photograph or regenerated font.');caseIds.append(name)
 for i,(x,y)in enumerate(ledCenters):
  name='led-visible-carrier-'+str(i);a.add(name,box(2.35,3.55,.35,x=x,y=y,z=-.25,r=.12),'component','#151a18',['photo-5','schematic'],notes='Own observed dark LED carrier; hidden PCB connection/attachment unknown, no glow.');caseIds.append(name)
  name='led-visible-lens-'+str(i);a.add(name,cyl(.61,.18,x,y,.10),'component','#d8e2df',['photo-5','schematic'],notes='Own source-visible unpowered pale lens envelope. Two blueLED roles established electrically; no emitted blue light or guest output fabricated.');caseIds.append(name)
  for j,dy in enumerate([-1.20,1.20]):
   name=f'led-visible-metal-{i}-{j}';a.add(name,box(.65,.34,.05,x=x,y=y+dy,z=.11),'contact','#bbc1bc',['photo-5'],notes='Own front LED package visible metal only, hidden routing unknown.');caseIds.append(name)
 # Back photographs are mirrored into the SAME world axes as the front.
 rearPixels=np.float32([[443,468],[1150,468],[1150,1182],[443,1182]])
 rearMm=np.float32([[22,22],[-22,22],[-22,-22],[22,-22]])
 rearH=cv2.getPerspectiveTransform(rearPixels,rearMm);size=1000;extent=60.;P=np.array([[size/extent,0,size/2],[0,-size/extent,size/2],[0,0,1.]])
 rear=np.array(Image.open(a.source_photo(6)).convert('RGB'));rectified=cv2.warpPerspective(rear,P@rearH,(size,size));texture='rear-own-registered.webp';Image.fromarray(rectified).save(a.out/texture,lossless=True);a.textures.append(dict(file=texture,sourceId='photo-6',sourceSha256=sha(a.source_photo(6)),matrixSourceToWorldMm=rearH.tolist(),matrixWorldMmToTexturePixels=P.tolist(),sizePx=[size,size],notes='Exact own rear source,44mm hole centers independent drawing scale; opposite viewing direction mirrored once. Camera/landmark uncertainty±0.5mm.'))
 write(a.out/'feature-registration.json',dict(frontSource='photo-5',frontPixels=frontPixels.tolist(),frontMm=frontMm.tolist(),frontH=frontH.tolist(),rearSource='photo-6',rearPixels=rearPixels.tolist(),rearMm=rearMm.tolist(),rearH=rearH.tolist(),physicalKeys=keyRecords,sourceDimensions=dict(drawing=[56.96,54.1],bodyFaceToBoard=9.1,bodyCase=10,keyToCase=9.7,faceToRearConnector=11.31,currentArticle=[57,54.1,10.0]),sourceEstimate=dict(rearConnectorBackZ=-11.31,keyTopZ=.6,fullDepth=11.91,uncertaintyMm=.5),notManufacturingMetrology=True))
 pcbOutline=[[-25.6,-23.7],[-23.7,-25.6],[23.7,-25.6],[25.6,-23.7],[25.6,23.5],[23.7,25.4],[-23.7,25.4],[-25.6,23.5]];pcbRegion=Polygon(pcbOutline)
 swd=project(rearH,[[980,846],[1022,847],[1063,847],[1106,847],[1147,847]]).tolist();corners=[(x,y)for x in [-22,22]for y in [-22,22]]
 pcbHoles=[circle(x,y,1.7)for x,y in corners]+[circle(x,y,.64)for x,y in swd]
 a.pcb([51.2,51,1],[0,-.1,-8.6],outline=[[x,y+.1]for x,y in pcbOutline],holes=[[[x,y+.1]for x,y in ring]for ring in pcbHoles],labelSide='front',labelSize=[20,3.5],labelOffset=[0,-11.9],color='#191d1a',notes='UNKNOWN actual PCB outline/thickness/layers/components. Own back photo confirms black visible plane and holes; estimated finite outline, no schematic-to-layout inference.')
 known=pcbRegion
 for x,y in corners:known=known.difference(Point(x,y).buffer(1.76,resolution=32))
 heads=[(x,y)for x in [-18,18]for y in [-22,22]]
 for x,y in heads:known=known.difference(Point(x,y).buffer(1.9,resolution=32))
 for x,y in swd:known=known.difference(Point(x,y).buffer(.95,resolution=32))
 jp=[]
 for x,y in jp:known=known.difference(Point(x,y).buffer(.98,resolution=32))
 known=known.difference(polybox(-14.5,18.95,14.5,25.45))
 qfpCenter=project(rearH,[[483,962]])[0];qx,qy=map(float,qfpCenter)
 # Exclude actual source chip AND its four lead rows. The cross keeps the
 # source-visible corner PCB pin1 dot; it is not an oversized square mask.
 footprint=polybox(qx-3.65,qy-3.65,qx+3.65,qy+3.65).union(polybox(qx-5.35,qy-3.2,qx+5.35,qy+3.2)).union(polybox(qx-3.2,qy-5.35,qx+3.2,qy+5.35));known=known.difference(footprint)
 backPads=project(rearH,[[430,1070],[430,1108],[1170,1070],[1170,1108]]).tolist()
 for x,y in backPads:known=known.difference(Point(x,y).buffer(.80,resolution=24))
 known=known.buffer(-.035,join_style=2)
 assert known.geom_type=='Polygon'
 def face(name,shape,z,role='visible-board-face'):
  a.photo_surface(name,texture,list(shape.exterior.coords)[:-1],[0,0,z],[1/extent,0,.5,0,1/extent,.5],['photo-6','dimensions'],holes=[list(q.coords)[:-1]for q in shape.interiors],side='back',notes='Finite own rear source on actual support plane; real holes and independent elevated volumes excluded. UV not scaled to hide errors.');a.derived[-1]['role']=role
 face('pcb-known-rear-print',known,-9.115)
 for i,(x,y)in enumerate(heads):
  a.add('back-visible-head-'+str(i),cyl(1.6,.22,x,y,-9.32),'fastener','#b9bdb8',['photo-3','photo-6'],notes='Own visible silver head envelope only; drive geometry/shank/thread unknown.');face('back-visible-head-photo-'+str(i),Point(x,y).buffer(1.4,resolution=32),-9.335,'fastener')
 for i,(x,y)in enumerate(corners):
  a.add('back-gold-insert-'+str(i),cyl(1.6,.12,x,y,-9.2).cut(cyl(1.05,.3,x,y,-9.3)),'fastener','#a69751',['photo-3','photo-6'],notes='Own gold visible annulus; material and thread not certified.')
 for label,points in [('swd',swd),('jp',jp)]:
  for i,(x,y)in enumerate(points):
   q=cyl(.90,.035,x,y,-9.135);shape=Point(x,y).buffer(.88,resolution=24)
   if label=='swd':q=q.cut(cyl(.64,.15,x,y,-9.2));shape=shape.difference(Point(x,y).buffer(.65,resolution=24))
   a.add(label+'-visible-pad-'+str(i),q,'contact','#b6bab4',['photo-6'],notes='Source-visible pad/annulus only; electrical contact role not route approval.');face(label+'-own-pad-photo-'+str(i),shape,-9.15,'contact')
 a.add('qfp-visible-body',box(7.1,7.1,.90,x=qx,y=qy,z=-10,r=.12),'component','#17201b',['photo-3','photo-6','schematic'],notes='Own visible STM32 package envelope,7.1x7.1x0.9mm estimate; hidden die/PCB layout unknown. Not exact vendor package CAD.');face('qfp-own-top-photo',polybox(qx-3.4,qy-3.4,qx+3.4,qy+3.4),-10.015,'component')
 for side in range(4):
  for pin in range(12):
   t=(pin-5.5)*.5
   if side<2:xx=qx+(-4.4 if side==0 else 4.4);yy=qy+t;ww,hh=1.7,.20
   else:xx=qx+t;yy=qy+(-4.4 if side==2 else 4.4);ww,hh=.20,1.7
   a.add(f'qfp-visible-lead-{side}-{pin}',box(ww,hh,.25,x=xx,y=yy,z=-9.35),'contact','#afb7b0',['photo-3','photo-6'],notes='One of own12x4 visible lead envelopes,0.5mm pitch/1.7mm visible length estimated from source. Hidden gullwing bend and PCB connection not reconstructed.')
 for i,(x,y)in enumerate(backPads):
  a.add('rear-visible-metal-pad-'+str(i),cyl(.73,.05,x,y,-9.15),'contact','#b6bdb7',['photo-6'],notes='Own visible rear pad only; no inference that front LED and this pad share a measured route.');face('rear-own-metal-pad-photo-'+str(i),Point(x,y).buffer(.70,resolution=24),-9.165,'contact')
 # Actual22 independent square wells. Hidden jaw/contact shape remains unknown.
 header=box(28.3,5.15,2.26,y=22,z=-11.31,r=.16)
 for col in range(11):
  for row in range(2):header=header.cut(box(.88,.88,2.06,x=(col-5)*2.54,y=22+(row-.5)*2.54,z=-11.32))
 a.add('faces22-rear-female-body',header,'connector','#151917',['photo-3','photo-6','photo-9','dimensions'],notes='Own11x2 female mouths on2.54mm drawing pitch. Backdepth2.26mm±0.5 is a bounded estimate from own11.31mm endpoint scope; no local pin1/hidden jaw/insertion approval.')
 contactRecords=[]
 for col in range(11):
  for row in range(2):
   n=col*2+row;x=(col-5)*2.54;y=22+(row-.5)*2.54;a.add('faces22-visible-metal-'+str(n),box(.50,.50,.08,x=x,y=y,z=-9.72),'contact','#b5bba9',['photo-3','photo-6','photo-9'],notes='Bounded visible metal in own dark well; hidden spring not reconstructed.');a.add('faces22-visible-tail-'+str(n),box(.72,.55,.22,x=x,y=22+(-3.0 if row==0 else 3.0),z=-9.21),'contact','#bdc2ba',['photo-3','photo-6'],notes='Own photographed visible solder tail, not electrical mapping.');contactRecords.append(dict(id='faces22-visible-metal-'+str(n),centerMm=[x,y,-9.72],normal=[0,0,-1]))
 write(a.out/'physical-keys.json',dict(sku='A003-V3',keys=keyRecords,quantity=35,physicalRowCounts=[10,10,10,5],scanMode3IndexByBit=[32,28,27,26,25,24,23,22,21,31],protocol=dict(defaultAddress=8,firmwareVersion=3,scope='3matrix modes of10lines plus5specials; physical rows are separate; multi-key policy from pinned code, no guest behavior'),behaviorImplemented=False,sourceIds=['photo-5','dimensions','internal-scan','internal-protocol','internal-version']))
 write(a.out/'connector-mouths.json',dict(contacts=contactRecords,swdHolesMm=swd,qfpCenterMm=[qx,qy],qfpVisibleLeadRows=4,qfpVisibleLeadsPerRow=12,frontLedCentersMm=ledCenters,rearVisibleMetalPadsMm=backPads,connectorLocalPin1Verified=False,allowConnections=False,sourceIds=['photo-3','photo-6','photo-9','dimensions']))
 a.anchors=[dict(id='faces22-rear',type='FACES-22P',centerMm=[0,22,-11.31],rotation=[math.pi,0,0],allowConnections=False,pinOrderStatus='Physical local pin1/view mirroring not verified; source logical table differs schematic numbering view',sourceIds=['official-docs','schematic','photo-6'])]
 groups=[group('front-case-inspection',caseIds+keyIds,[0,0,25],refs,'Cover,35caps,4paper strips and2visible LED packages move as an inspection group; hidden switch/mechanical attachment and actual disassembly path unknown.')]
 result=a.finish(groups);path=a.out/'model.json';model=json.loads(path.read_text());model['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开后查看',partId='pcb-main-unknown-front'),dict(id='faces22',label='Faces22P · 禁连',partId='faces22-rear-female-body')];model['modelCompleteness']=dict(status='partial',mainProductModeled='Own bounded visible exterior and35physical cap volumes; internal layers/components/switches/mating unknown',includedFunctionalResources=[dict(item='Faces Keyboard3 panel',packageQuantity=1,modeledQuantity=1)],fullIncludedProductModeled=False,guestBehavior=False);model['provenance'].update(cadStatus='Complete pinned1002-entry M5_Hardware tree has no exactFaces3 CAD/footprint; related K005 drawings not used as target geometry.',sourceLicense='Generated geometry; official photos/PDF retain manufacturer rights, not relicensed projectMIT.',reproducer=dict(file='tools/rebuild-faces-keyboard3-a003.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));model['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN',nativeGuestBehavior=False,physicalMating=False);model['manufacturerDimensions']=dict(currentArticleMm=[57,54.1,10.0],drawingBodyMm=[56.96,54.1],drawingHeightScopesMm=[9.1,10,9.7,11.31],fullConnectorInclusiveDepthEstimateMm=11.91);write(path,model);result.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',result);return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir()),'Use empty output';print(json.dumps(build(a.output),ensure_ascii=False))
