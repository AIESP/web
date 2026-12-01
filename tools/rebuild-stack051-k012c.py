#!/usr/bin/env python3
"""Own K012-C-V12 visible exterior and supplied boards; no electrical route."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as rectangle,Polygon
from shapely import affinity
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base-lan-poe-v12-k012-c'
spec=importlib.util.spec_from_file_location('frozen_k116_builder',R/'tools/resume-k116-common-v1.py');common=importlib.util.module_from_spec(spec);spec.loader.exec_module(common)
assert common.digest(R/'tools/resume-k116-common-v1.py')=='0329c1eff5a9eae4570ee5e0bac071d4068a2b824611b2556a2a15ba18660b56'
box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest
class PoEBuilder(common.Builder):
 def add(self,name,geometry,role,color,source_ids,basis='image-measurement',**extra):
  assert name not in self.meshes and set(source_ids)<=self.source_ids
  m=geometry if isinstance(geometry,trimesh.Trimesh)else common.mesh(geometry);adj=m.vertex_faces[m.faces.reshape(-1)];valid=adj>=0;indices=np.maximum(adj,0);own=np.repeat(m.face_normals,3,axis=0);candidate=m.face_normals[indices];valid&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));normals=(candidate*(m.area_faces[indices]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[abs(normals)<1e-12]=0;v=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');self.parts.append(dict(name=name,role=role,color=color,sourceIds=source_ids,basis=basis,byteOffset=self.offset,vertexCount=len(v),boundsMm=m.bounds.tolist(),**extra));self.chunks.append(v.tobytes());self.meshes[name]=m;self.offset+=v.nbytes;return name
 def surface(self,name,file,region,center,uv,refs,back=False,role='source-visible-board-face'):
  region=region.simplify(.002,preserve_topology=True);assert region.geom_type=='Polygon'and set(refs)<=self.source_ids
  self.derived.append(dict(id=name,kind='photo-surface',texture=file,role=role,basis='image-measurement',sourceIds=refs,geometry=dict(shape='polygon',outlineMm=list(region.exterior.coords)[:-1],holesMm=[list(h.coords)[:-1]for h in region.interiors],centerMm=center,uvFromMm=uv,side='back'if back else'front'),notes='Finite exact-target source face on modeled carrier; known parts/openings clipped out, no fullcase wrapping or generated printing. Photo pose/color/depth approximate.'))
 def pcb(self,name,region,thickness,center,color,refs,label_size,label_offset=[0,0]):
  self.derived.append(dict(id=name,kind='pcb-placeholder',color=color,basis='image-measurement',sourceIds=refs,geometry=dict(sizeMm=[2*max(abs(region.bounds[0]),abs(region.bounds[2])),2*max(abs(region.bounds[1]),abs(region.bounds[3])),thickness],shape='polygon',outlineMm=list(region.exterior.coords)[:-1],holesMm=[list(h.coords)[:-1]for h in region.interiors],centerMm=center,labelSide='back',labelSizeMm=label_size,labelOffsetMm=label_offset),notes='Visible own-source carrier envelope; true stack/layers/layout and hidden part heights unknown. UNKNOWN stays on unobserved face and is not a source silkscreen.'))
def rounded(w,h,r):return rectangle(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def tube_x(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def build(output):
 a=PoEBuilder(R,ID,output);refs=['docs','dimensions','photo-0','photo-1'];front_px=np.float32([[203,202],[584,198],[590,581],[206,583]]);front_mm=np.float32([[-22,22],[22,22],[22,-22],[-22,-22]]);H=cv2.getPerspectiveTransform(front_px,front_mm);P=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]])
 source=a.photo_path(1);im=np.array(Image.open(source).convert('RGB'));texture=cv2.warpPerspective(im,P@H,(1200,1200));Image.fromarray(texture).save(a.out/'own-top-board-rectified.webp',lossless=True)
 a.textures.append(dict(file='own-top-board-rectified.webp',sourceId='photo-1',sourceSha256=sha(source),matrixSourceToMm=H.tolist(),matrixMmToPixels=P.tolist(),sourceLandmarksPx=front_px.tolist(),landmarkMm=front_mm.tolist(),method='Own44mm mounting-hole pitch and four source holes; near-normal whitePCB face only, not exact3D photogrammetry.'))
 # The rear board is a separate own photo/view; no through-model photo wrapping.
 back_px=np.float32([[101,291],[353,291],[355,546],[100,546]]);back_mm=np.float32([[22,22],[-22,22],[-22,-22],[22,-22]]);B=cv2.getPerspectiveTransform(back_px,back_mm);im4=np.array(Image.open(a.photo_path(4)).convert('RGB'));back=cv2.warpPerspective(im4,P@B,(1200,1200));Image.fromarray(back).save(a.out/'own-back-board-rectified.webp',lossless=True);a.textures.append(dict(file='own-back-board-rectified.webp',sourceId='photo-4',sourceSha256=sha(a.photo_path(4)),matrixSourceToMm=B.tolist(),matrixMmToPixels=P.tolist(),sourceLandmarksPx=back_px.tolist(),landmarkMm=back_mm.tolist(),method='Own bareboard view, source44mm main mounting pitch. Secondary-board sizes use an explicitly uncertain same-image-layout scale, not certified dimensions.'))
 write(a.out/'source-registration.json',dict(top30PinRowPixelsY=[231,253,276,298,320,342,363,384,405,427,448,470,492,513,534],acceptedVisibleTopPins=30,rejectedAssumption=28,topHeaderRowsXmm=[17.8,20.34],topPoseUncertaintyMm=1.3,sourceHeaderPitchConflict={'docsMm':2.54,'posterMm':2.45},independentWholeSizeMm=[54,54,27.5],caseHeightMm=21,photosNotManufacturingFit=True))
 # Source case21mm and complete27.5mm with posts are measured separately.
 case=box(54,54,21,z=-13.75,r=5).cut(box(50.2,50.2,19.7,z=-12.45,r=3.2))
 corners=[(x,y)for x in[-22,22]for y in[-22,22]]
 for x,y in corners:case=case.union(cyl(3.1,21,z=-13.75,x=x,y=y))
 for x,y in corners:case=case.cut(cyl(1.6,24,z=-15,x=x,y=y))
 case=case.cut(box(17,5,14.6,z=-6.9,x=-3,y=-26,r=.4))
 case=case.cut(box(5,27.6,9,z=-3.5,x=-26,y=-4.7,r=.4)).cut(tube_x(3.1,8,-30,12,1.0))
 # Exact own drawing LAN outline contours; engraving depth is an estimate.
 drawing=np.array(Image.open(a.source/'reference-dimensions.jpg').convert('L'));roi=drawing[900:1370,496:652];contours,hierarchy=cv2.findContours((roi<100).astype('uint8'),cv2.RETR_TREE,cv2.CHAIN_APPROX_SIMPLE);engraving=[]
 for outer,holes in[(0,[]),(2,[4]),(6,[])]:
  assert cv2.contourArea(contours[outer])>8000
  def yz(index):
   points=cv2.approxPolyDP(contours[index],.55,True).reshape(-1,2)
   return [(27-(float(py)+900-816)*54/(1452-816),7.25-(float(px)+496-456)*21/(703-456))for px,py in points]
  outline=yz(outer);inner=[yz(i)for i in holes];profile=cq.Workplane('YZ').polyline(outline).close()
  for ring in inner:profile=profile.polyline(ring).close()
  case=case.cut(profile.extrude(.22).translate((26.83,0,0)));engraving.append(dict(outlineYZmm=outline,holesYZmm=inner))
 write(a.out/'own-lan-engraving-contours.json',dict(sourceId='dimensions',sourceSha256=sha(a.source/'reference-dimensions.jpg'),roiXYXY=[496,900,652,1370],threshold=100,contourIndices=[0,2,6],depthMm=.17,depthStatus='estimate',contours=engraving,method='Exact own target drawing edge contours, not substitute font or photo paper; source stroke/pose uncertainty remains.'))
 # Four actual back mounting corner bores remain open; no guessed central magnet.
 a.add('lan-poe-case',case,'shell','#a6ada8',refs);case_ids=['lan-poe-case']
 labels=[('w5500',2,[585,386,582,484,650,458,654,361],[350,500],[10.5,15],[15,-27.012,-2.9],[math.pi/2,0,0]),('dc',2,[162,423,162,456,212,482,212,448],[230,250],[5.8,5.5],[-27.012,12,-8.1],[0,-math.pi/2,-math.pi/2]),('ht6',2,[224,458,223,493,346,556,345,520],[700,155],[26,5.5],[-27.012,-4.7,-8.1],[0,-math.pi/2,-math.pi/2]),('note',3,[437,449,436,542,649,446,650,358],[1000,350],[40,14.5],[0,27.012,-2.5],[-math.pi/2,0,math.pi])]
 for name,n,quad,pixels,size,center,rotation in labels:
  file=a.photo(n,'own-case-'+name+'-label.webp',quad=quad,pixels=tuple(pixels));key='case-own-'+name+'-label';a.label(key,file,size,center,rotation,['photo-'+str(n)],notes='Finite actual target paper label only; source pixels kept, paper pose/size/color are source estimates, no reconstructed text or host function.');case_ids.append(key)
 # Main visiblePCB and real through mounting bores.
 pcb=rounded(50.1,50.1,3.2)
 for x,y in corners:pcb=pcb.difference(Point(x,y).buffer(1.65,resolution=24))
 # Four source small annular openings have a finite unverified well, not a guessed through PCB.
 for x in[-18.2,18.2]:
  for y in[-22,22]:pcb=pcb.difference(Point(x,y).buffer(.49,resolution=24))
 a.pcb('pcb-main',pcb,1.0,[0,0,7.2],'#c78b22',refs,[5.8,1.6],[2,3.2])
 top=pcb.buffer(-.06).difference(rectangle(14.6,-19.8,23.6,20.8))
 for x,y in[(-8.7,-16.1),(2.9,-15.9)]:top=top.difference(Point(x,y).buffer(1.6,resolution=24))
 small_bores=[(x,y)for x in[-18.2,18.2]for y in[-22,22]]
 for x,y in small_bores:top=top.difference(Point(x,y).buffer(.9,resolution=24))
 a.surface('main-own-white-mask','own-top-board-rectified.webp',top,[0,0,7.71],[1/60,0,.5,0,1/60,.5],['photo-1','dimensions'])
 for i,(x,y)in enumerate(small_bores):
  a.add('source-small-rim-'+str(i),cyl(.85,.15,z=7.7,x=x,y=y).cut(cyl(.49,.35,z=7.6,x=x,y=y)),'source-visible-rim','#90958c',['photo-1'],notes='Observed small annular face only; hidden mount function/depth and hardware not inferred.')
  a.add('source-small-dark-floor-'+str(i),cyl(.48,.12,z=6.65,x=x,y=y),'source-visible-rim','#272e24',['photo-1'],notes='Finite dark well floor height is unknown/source-bounded placeholder, not certified through hole.')
 for i,(x,y)in enumerate([(-8.7,-16.1),(2.9,-15.9)]):
  a.add('visible-black-head-'+str(i),cyl(1.4,1.35,z=7.7,x=x,y=y),'fastener','#292b26',['photo-0','photo-1']);reg=Point(x,y).buffer(1.23,resolution=24);a.surface('own-black-head-face-'+str(i),'own-top-board-rectified.webp',reg,[0,0,9.06],[1/60,0,.5,0,1/60,.5],['photo-1'],role='fastener')
 # Own15x2 top posts, not a generic inherited MBUS footprint/pin1 mapping.
 a.add('upper-thirty-pin-insulator',box(5.15,38.5,2,z=7.7,x=19.07,r=.22),'connector','#1b2420',['photo-1','dimensions'])
 for row,x in enumerate([17.8,20.34]):
  for i in range(15):a.add(f'upper-thirty-pin-{row}-{i}',box(.57,.57,4.05,z=9.7,x=x,y=17.78-i*2.54),'contact','#b7a05b',['photo-1','dimensions'],notes='Own30visible posts; source count does not certify local pin1 or host mating.')
 # Actual hollowRJ45: source16.2mm width,14mm face height; hidden depth estimated.
 sleeve=box(16.2,12.2,14,z=-6.75,x=-3,y=-20.9,r=.18).cut(box(12.6,13,9,z=-4.35,x=-3,y=-21.5,r=.4))
 a.add('rj45-visible-metal-sleeve',sleeve,'connector','#b9c0b5',['dimensions','photo-0','photo-2','photo-4'],notes='Source visible envelope, cavity and8contacts only. Actual manufacturer/housing/hidden depth/LED details unresolved, no IEC mating approval.')
 inner=box(12.4,3.3,8.8,z=-4.25,x=-3,y=-16.45,r=.25).cut(box(10.8,3.5,6.4,z=-3.1,x=-3,y=-17,r=.25));a.add('rj45-dark-inner-carrier',inner,'connector','#1e2522',['photo-2','photo-4'])
 for i in range(8):a.add('rj45-visible-contact-'+str(i),box(.32,3.1,.25,z=3.7,x=-3+(i-3.5)*1.02,y=-17.7),'contact','#b4a267',['photo-2','photo-4'],notes='Eight source/RJ45 contact count, pose/0.32width/1.02pitch estimate, not verified hidden contactCAD.')
 # Orange six-position HT3.96 user-defined terminal, independent ofGrove.
 housing=box(8.8,27.1,8.6,z=-3.3,x=-22.6,y=-4.7,r=.3)
 for i in range(6):housing=housing.cut(tube_x(1.45,5.2,-27.1,5.2-i*3.96,1.0))
 a.add('ht396-six-housing',housing,'connector','#d17d35',['photo-0','photo-2','dimensions'])
 for i in range(6):a.add('ht396-six-contact-'+str(i),tube_x(.4,3.2,-25.2,5.2-i*3.96,1),'contact','#c0aa64',['photo-0','photo-2'])
 # TheDC mouth stays open around a distinct center contact; no power route.
 dc=box(10.5,11.5,10.2,z=-4.1,x=-21.75,y=12,r=.5).cut(tube_x(3.0,7.5,-27.2,12,1));a.add('dc-input-black-housing',dc,'connector','#202622',['photo-0','photo-2','photo-4','dimensions'])
 a.add('dc-center-visible-contact',tube_x(.75,3.5,-24.9,12,1),'contact','#b6b7a6',['photo-0','photo-2'])
 # Source-visible larger component envelopes; no inventedcomplete board layout.
 component_ids=[]
 def component(name,shape,color,refs=['photo-4']):a.add(name,shape,'component',color,refs);component_ids.append(name)
 component('w5500-visible-body',box(7,7,1.1,z=5.6,x=2,y=3.2,r=.12),'#19221c',['photo-4','w5500-datasheet'])
 for side in range(4):
  for i in range(12):
   u=(i-5.5)*.5
   if side<2:shape=box(.24,.9,.18,z=6.38,x=2+u,y=3.2+(-3.9 if side==0 else 3.9))
   else:shape=box(.9,.24,.18,z=6.38,x=2+(-3.9 if side==2 else 3.9),y=3.2+u)
   name=f'w5500-visible-lead-{side}-{i}';a.add(name,shape,'contact','#b5baad',['photo-4','w5500-datasheet'],notes='W5500datasheet48LQFP/7x7/0.5pitch, source-visible sourceplane location; lead3D bend and exactlayout not reconstructed.');component_ids.append(name)
 # Visible PoE assembly envelopes preserve distinct board/module bounds.
 component('poe-visible-long-assembly',box(6.4,37.0,4.1,z=2.6,x=19.7,y=.2,r=.3),'#315442')
 component('poe-visible-foil-block',box(8.5,15.4,6.4,z=.3,x=12.2,y=3.1,r=.35),'#777044')
 component('upper-visible-inductor',box(6.8,6.8,4.0,z=2.7,x=8.4,y=20,r=.35),'#687965')
 component('upper-visible-capacitor',box(6.8,6.6,3.8,z=2.9,x=15.4,y=16.8,r=.35),'#aeb6a1')
 # Unknown label lies on the unobserved carrier under the modeledW5500.
 known=pcb.buffer(-.06)
 exclusions=[rectangle(-2.5,-1.2,6.5,7.7),rectangle(8,-6,23.9,22.8),rectangle(-24.5,-19,-15.5,19),rectangle(-11.5,-25,5.5,-12)]
 for region in exclusions:known=known.difference(region)
 for region in([known]if known.geom_type=='Polygon'else list(known.geoms)):
  if region.area>1:a.surface('main-own-orange-face-'+str(len(a.derived)),'own-back-board-rectified.webp',region,[0,0,6.69],[1/60,0,.5,0,1/60,.5],['photo-4','dimensions'],back=True)
 a.surface('w5500-own-visible-face','own-back-board-rectified.webp',rectangle(-1.35,-.15,5.35,6.55),[0,0,5.59],[1/60,0,.5,0,1/60,.5],['photo-4'],back=True,role='component');component_ids.append('w5500-own-visible-face')
 # Three supplied alternative adapterboards in explicit separate inspection poses.
 adapter_groups=[];adapter_sizes=[];scale=44/253
 definitions=[('can',[(470,137),(565,137),(565,218),(590,218),(590,306),(566,306),(566,286),(470,286)],(530,221),(48,17,0),[(493,181),(507,181),(522,181),(536,181),(576,254),(576,270),(576,286),(576,301)],(520,157,72,35,8.0),(502,209,46,40,1.2)),('rs485',[(470,340),(545,340),(545,403),(570,403),(570,476),(545,476),(545,455),(470,455)],(520,408),(49,-18,0),[(485,351),(500,351),(515,351),(530,351),(556,411),(556,426),(556,441),(556,455),(556,470)],None,(494,382,42,27,1.2)),('rs232',[(470,523),(545,523),(545,584),(571,584),(571,660),(545,660),(545,638),(470,638)],(520,591),(74,-18,0),[(485,535),(500,535),(515,535),(530,535),(557,595),(557,610),(557,625),(557,640),(557,655)],None,(507,610,63,28,1.2))]
 for name,pixels,origin,pose,holes,high,chip in definitions:
  ox,oy=origin;cx,cy,cz=pose;outline=[((x-ox)*scale,(oy-y)*scale)for x,y in pixels];region=Polygon(outline);positions=[((x-ox)*scale,(oy-y)*scale)for x,y in holes]
  for x,y in positions:region=region.difference(Point(x,y).buffer(.58,resolution=20))
  board='adapter-'+name+'-pcb';a.pcb(board,region,.9,[cx,cy,cz],'#ab8623',['photo-4','photo-5'],[10,2.2],[0,0]if name=='can'else[-2,0]);names=[board];visible=region.buffer(-.045)
  for j,(x,y)in enumerate(positions):
   n=f'adapter-{name}-visible-pad-{j}';a.add(n,cyl(.93,.06,z=cz+.45,x=cx+x,y=cy+y).cut(cyl(.58,.2,z=cz+.4,x=cx+x,y=cy+y)),'contact','#c5c6ac',['photo-4']);names.append(n)
  # Larger body footprints are removed from the boardphoto, not printed twice.
  for suffix,desc in [('high',high),('chip',chip)]:
   if desc is None:continue
   px,py,pw,ph,height=desc;x=(px-ox)*scale;y=(oy-py)*scale;w=pw*scale;h=ph*scale;n=f'adapter-{name}-{suffix}-visible-body';a.add(n,box(w,h,height,z=cz+.45,x=cx+x,y=cy+y,r=.12),'component','#172019',['photo-4','photo-5'],notes='Own photo envelope; height estimate, hidden package leads/routing unverified.');names.append(n);visible=visible.difference(rectangle(x-w/2-.12,y-h/2-.12,x+w/2+.12,y+h/2+.12));reg=rectangle(x-w/2+.08,y-h/2+.08,x+w/2-.08,y+h/2-.08);face=f'adapter-{name}-{suffix}-own-face';a.surface(face,a.photo_path(4).name,reg,[cx,cy,cz+.45+height+.01],[1/(scale*800),0,ox/800,0,1/(scale*800),1-oy/800],['photo-4'],role='component');names.append(face)
  for j,reg in enumerate([visible]if visible.geom_type=='Polygon'else list(visible.geoms)):
   if reg.area>.1:n=f'adapter-{name}-own-board-face-{j}';a.surface(n,a.photo_path(4).name,reg,[cx,cy,cz+.46],[1/(scale*800),0,ox/800,0,1/(scale*800),1-oy/800],['photo-4']);names.append(n)
  adapter_groups.append(dict(id='adapter-'+name+'-inspection',parts=names,offsetMm=[0,0,12],sourceIds=['photo-4','photo-5'],notes='Alternative supplied board, separate view pose. Does not imply installed/soldered or simultaneousprotocols.'));adapter_sizes.append(dict(name=name,estimatedSizeMm=[region.bounds[2]-region.bounds[0],region.bounds[3]-region.bounds[1],.9],modeledVisibleRoundHolePads=len(positions),logicalSchematicHeaderCounts=[4,5]if name=='can'else[3,9],pinCorrespondence='Source observed circular holes only. CAN side rectangular feature unresolved; exact logical-to-physical header correspondence not established.',estimateMethod='Own separate-board photo layout scaled using main44mm hole-pitch in same image; common photo-composite scale not established,±20% viewing envelope only.'))
 # One supplied20P straight strip;3loose HTmates remain explicitly unmodeled.
 strip_ids=[];n='included20p-insulator';a.add(n,box(50.8,2.5,1.8,z=-.6,y=39,r=.1),'connector','#18221b',['docs','photo-7']);strip_ids.append(n)
 for i in range(20):n='included20p-contact-'+str(i);a.add(n,box(.55,.55,5.32,z=-2.66,x=(i-9.5)*2.54,y=39),'contact','#bba966',['docs','photo-7'],notes='Docs nominal2.54pitch/5.32overallheight, poster2.45conflict retained; hidden fit unverified.');strip_ids.append(n)
 groups=[dict(id='case-inspection',parts=case_ids,offsetMm=[-28,0,-24],sourceIds=refs,notes='Case inspection displacement only, not certified disassembly.'),dict(id='component-inspection',parts=component_ids+['rj45-visible-metal-sleeve','rj45-dark-inner-carrier']+['rj45-visible-contact-'+str(i)for i in range(8)]+['ht396-six-housing']+['ht396-six-contact-'+str(i)for i in range(6)]+['dc-input-black-housing','dc-center-visible-contact'],offsetMm=[0,0,-24],sourceIds=['photo-0','photo-2','photo-4'],notes='Visible largercomponentenvelopes moved together to reveal carrier UNKNOWN, hiddenstructure unresolved.'),*adapter_groups,dict(id='included20p-inspection',parts=strip_ids,offsetMm=[0,10,8],sourceIds=['docs','photo-7'],notes='Supplied loose20pin strip in owninspectionpose; no host mating approval.')]
 a.finish([109.8815652173913,70.3104347826087,27.5],[('front',1),('oblique',0),('back-assembly',6)],groups=groups,extra=dict(manufacturerModuleDimensions=dict(width=54,height=54,depth=27.5,unit='mm',sourceId='docs'),connectorAnchors=[dict(id='upper-mbus',type='MBUS-30P',centerMm=[19.07,0,13.75],allowConnections=False,pinOrderStatus='Own15x2count only, physicalpin1/hostmatrix/mating unverified',sourceIds=['photo-1','dimensions']),dict(id='rj45',type='RJ45',centerMm=[-3,-27,.25],normal=[0,-1,0],allowConnections=False,pinOrderStatus='Logical Ethernet/PoE source known, localcontactmapping/mating unknown',sourceIds=['photo-2','dimensions']),dict(id='dc-input',type='DC-BARREL',centerMm=[-27,12,1],normal=[-1,0,0],allowConnections=False,pinOrderStatus='9–24V inputsource, localpolarity/contact role unverified',sourceIds=['photo-2','schematic-main']),dict(id='ht396-six',type='HT3.96-6P',centerMm=[-27,-4.7,1],normal=[-1,0,0],allowConnections=False,pinOrderStatus='Six user-defined contacts; source view/localpin1 unverified',sourceIds=['photo-0','dimensions'])]))
 path=a.out/'model.json';m=json.loads(path.read_text());m['dimensions'].update(scope='inspection-layout',notes='Includes3 alternative boards and separate20Pstrip, not mainmodule dimensions. Actual whole loader AABB independently checked.');m['provenance']['reproducer']=dict(file='tools/rebuild-stack051-k012c.py',sha256=sha(__file__),helperFile='tools/resume-k116-common-v1.py',helperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,hiddenPCB='UNKNOWN visible envelopes, not layoutCAD',physicalMating=False,guestExecution=False);m['adapterEstimates']=adapter_sizes;m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='base',packageQuantity=1,modeledQuantity=1),dict(item='RS485/RS232/CAN alternativeboards',packageQuantity=3,modeledQuantity=3),dict(item='20Pstraightheader',packageQuantity=1,modeledQuantity=1)],unmodeledIncludedFunctionalResources=[dict(item='HT3.96-4P loosemate',packageQuantity=1,modeledQuantity=0),dict(item='HT3.96-3P loosemate',packageQuantity=2,modeledQuantity=0)],ordinaryMechanicalResourcesExcluded=True,noBehaviorImplemented=True);m['presentation']['focusTargets']=[dict(id='unknown',label='主PCB UNKNOWN · 展开翻转查看',partId='pcb-main-unknown-back'),dict(id='can-unknown',label='CAN板UNKNOWN',partId='adapter-can-pcb-unknown-back'),dict(id='rs485-unknown',label='RS485板UNKNOWN',partId='adapter-rs485-pcb-unknown-back'),dict(id='rs232-unknown',label='RS232板UNKNOWN',partId='adapter-rs232-pcb-unknown-back')];write(path,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(path);v['sourceBoundedOnly']=True;write(a.out/'verification.json',v);return dict(modelSha256=sha(path),meshes=len(m['parts']),derived=len(m['derivedParts']))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output)))
