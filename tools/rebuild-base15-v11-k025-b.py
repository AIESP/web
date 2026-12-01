#!/usr/bin/env python3
"""Own K025-B photographs: finite perforated PCB, hollow base and two loose HY pieces.

No legacy K025 DB9 CAD, invented circuit routing or physical connection claim.
"""
import argparse,math,json,pathlib
import numpy as np,cv2,trimesh,cadquery as cq
from shapely.geometry import Point,Polygon,box as rect
from PIL import Image
from accessory_expansion_asset import Asset,box,cyl,group,write,sha,mesh,circle
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base15-v11-k025-b';EXTENT=64
class BaseAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);f=m.faces;v=np.concatenate([m.vertices[f].reshape(-1,3),np.repeat(m.face_normals,3,axis=0)],axis=1).astype('<f4');assert np.isfinite(v).all();self.buffers.append(v.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(v),boundsMm=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],**extra));self.offset+=v.nbytes;return m,v
 def finite(self,name,file,shape,z,refs,back=False):
  pieces=[]
  for y in np.arange(-30,30,6):
   tile=shape.intersection(rect(-33,float(y),33,float(y+6)))
   if tile.is_empty:continue
   pieces +=[tile]if tile.geom_type=='Polygon'else list(tile.geoms)
  ids=[]
  for i,p in enumerate(pieces):
   if p.area<.04:continue
   p=p.simplify(.005,preserve_topology=True);n=name+'-'+str(i);self.photo_surface(n,file,list(p.exterior.coords)[:-1],[0,0,z],[1/EXTENT,0,.5,0,1/EXTENT,.5],refs,holes=[list(q.coords)[:-1]for q in p.interiors],side='back'if back else'front',notes='Only this SKU finite board/component face. Every physical hole and raised part excluded; transform follows own source pixels, not a whole-product photographic wrap. Approximate registration, not manufacturing metrology.');ids.append(n)
  return ids
def rounded(w,h,r):return rect(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=12)
def extrusion(p,h,z):
 outer=cq.Wire.makePolygon([cq.Vector(x,y,0)for x,y in list(p.exterior.coords)[:-1]],close=True);inners=[cq.Wire.makePolygon([cq.Vector(x,y,0)for x,y in list(r.coords)[:-1]],close=True)for r in p.interiors];return cq.Workplane('XY').newObject([cq.Solid.extrudeLinear(outer,inners,cq.Vector(0,0,h))]).translate((0,0,z))
def project(H,p):return cv2.perspectiveTransform(np.float32(p).reshape(-1,1,2),H).reshape(-1,2)
def build(out):
 a=BaseAsset(ID,out);case=[];board=[];loose=[[],[]];refs=['official-docs','photo-1','photo-3','photo-5','photo-6','photo-7'];shape=rounded(54,54,4.2);inner=shape.buffer(-1.8);base=extrusion(shape,15,0).cut(extrusion(inner,13.3,1.8))
 # Own photographs show an X-negative power/custom-port panel; no installed Grove sockets.
 base=base.cut(box(4,45,11,x=-26.8,z=3.3))
 mount=[(x,y)for x in[-22,22]for y in[-22,22]]
 for x,y in mount:base=base.cut(cyl(1.9,15.2,x,y,-.1))
 for y in[-14,14]:
  key=Point(0,y).buffer(2.0,resolution=16).union(rect(-1.2,y-4,1.2,y));base=base.cut(extrusion(key,2.1,-.1))
 for y in[-10,10]:base=base.cut(cyl(1.4,2.0,10,y,-.1))
 arcs=[]
 for start in[5,125,245]:
  poly=[]
  for rad,angles in[(2.2,np.linspace(start,start+100,20)),(2.7,np.linspace(start+100,start,20))]:poly +=[[rad*math.cos(math.radians(v)),rad*math.sin(math.radians(v))]for v in angles]
  p=Polygon(poly);arcs.append(p);base=base.cut(extrusion(p,2.1,-.1))
 a.add('base-hollow-shell',base,'shell','#919491',refs,notes='54mm official plan;15mm excluding bus-header prose as body estimate. Wall/floor depths and molded retainers reconstructed from own photos, not CAD. 28mm published table endpoints unresolved; not scaled to28.');case.append('base-hollow-shell')
 for i,(x,y)in enumerate(mount):
  n='corner-support-'+str(i);q=cyl(3.0,12.4,x,y,1.8).cut(cyl(1.9,12.6,x,y,1.7));a.add(n,q,'shell','#919491',['photo-7'],notes='Four own visible molded supports. Hidden threads, screw specification and exact retention depth unverified.');case.append(n)
 for i,(x,y)in enumerate([(-4,-11),(-4,11)]):
  n='brass-insert-'+str(i);a.add(n,cyl(1.8,1.8,x,y,1.8).cut(cyl(.9,2,x,y,1.7)),'contact','#b49d49',['photo-3','photo-7'],material={'metalness':.8,'roughness':.35},notes='Two actual gold inserts; hollow appearance only, exact thread/pullout/part-length unknown.');case.append(n)
 for i,y in enumerate([-15,15]):
  n='inside-keyhole-rim-'+str(i);q=Point(0,y).buffer(3.5,resolution=16).difference(Point(0,y).buffer(2,resolution=16)).difference(rect(-1.2,y-4,1.2,y));a.add(n,extrusion(q,2.7,1.8),'shell','#919491',['photo-7'],notes='Observed slotted molded rim; not a verified standard mount.');case.append(n)
 # Thin open ribs remain distinct molded members rather than a photographic floor.
 for i,(w,h,x,y)in enumerate([(1,17,-12,0),(1,17,12,0),(20,.8,0,0),(10,.8,-16,14),(10,.8,16,-14)]):
  n='inside-visible-rib-'+str(i);a.add(n,box(w,h,1,x,y,1.8),'shell','#919491',['photo-7'],notes='Source-visible supporting rib, bounded profile and hidden extent estimated.');case.append(n)
 panel=box(1.8,44.6,10.7,x=-26.1,z=3.4,r=.15);jacky=10.8;jackz=9.
 bore=cyl(2.1,4,z=0).rotate((0,0,0),(0,1,0),90).translate((-28,jacky,jackz));panel=panel.cut(bore)
 for j,y in enumerate([-4.2,-16.2]):
  # The covers are closed, with source-visible upper molding notches; never open Grove mouths.
  for yy in[-3.1,0,3.1]:panel=panel.cut(box(2.1,1.9,1.4,x=-26.2,y=y+yy,z=11.2))
  n='closed-custom-port-cover-'+str(j);a.add(n,box(.22,10.4,6.7,x=-27.04,y=y,z=3.8,r=.08),'shell','#929592',['photo-6','photo-7'],notes='Actual unremoved molded port cover. No installed socket, no wiring, no connected cable.');case.append(n)
 a.add('power-custom-side-panel',panel,'shell','#929592',['photo-6','photo-7'],notes='Separate own molded panel with source power aperture/closed optional-port covers. Molding detents are approximate.');case.append('power-custom-side-panel')
 # Exact photograph registration: whole-case54 and observed2.54 pitch constrain independent planes.
 frontPx=np.float32([[183,182],[621,181],[622,622],[181,623]]);world=np.float32([[-24.9,24.9],[24.9,24.9],[24.9,-24.9],[-24.9,-24.9]]);FH=cv2.getPerspectiveTransform(frontPx,world)
 rearPx=np.float32([[355,164],[664,337],[450,634],[138,442]]);rearWorld=np.float32([[22,-22],[22,22],[-22,22],[-22,-22]]);RH=cv2.getPerspectiveTransform(rearPx,rearWorld);P=np.array([[1024/EXTENT,0,512],[0,-1024/EXTENT,512],[0,0,1.]])
 for number,H,name in[(5,FH,'front-own-registered.webp'),(4,RH,'rear-own-registered.webp')]:
  im=np.array(Image.open(a.source_photo(number)).convert('RGBA'));im=cv2.warpPerspective(im,P@H,(1024,1024));Image.fromarray(im).save(a.out/name,lossless=True);a.textures.append(dict(file=name,sourceId='photo-'+str(number),sourceSha256=sha(a.source_photo(number)),matrixSourceToWorldMm=H.tolist(),matrixWorldMmToTexturePx=P.tolist(),sourcePlane='Own PCB substrate only; rear mirrored exactly once into same local physical axes.',uncertaintyMm=1.0,notIndependentFit=True))
 front=np.array(Image.open(a.source_photo(5)).convert('RGB'));gray=cv2.cvtColor(front,cv2.COLOR_RGB2GRAY);mask=np.uint8(gray<60);mask[:300]=0;mask[590:]=0;mask[:,:220]=0;mask[:,505:]=0;n,labels,stats,centers=cv2.connectedComponentsWithStats(mask,8);holePixels=[]
 for i in range(1,n):
  x,y,w,h,area=stats[i];xx,yy=centers[i]
  if 6<=area<=110 and 2<=w<=14 and 2<=h<=14 and .45<=w/h<=2:holePixels.append([float(xx),float(yy),float(area)])
 assert len(holePixels)==127
 proto=[(float(x),float(y),.66 if v[2]>80 else .43)for v,(x,y)in zip(holePixels,project(FH,[[v[0],v[1]]for v in holePixels]))]
 # Board holes are geometric, including four mounting and four small auxiliary apertures.
 aux=project(FH,[[240,208],[555,207],[239,591],[557,592]]).tolist();header=[(x,(7-j)*2.54)for x in[17.1,19.64]for j in range(15)];drills=[(x,y,1.75)for x,y in mount]+[(x,y,.65)for x,y in aux]+proto+[(x,y,.46)for x,y in header];poly=rounded(49.8,49.8,1.8)
 for x,y,r in drills:poly=poly.difference(Point(x,y).buffer(r,resolution=12))
 assert poly.geom_type=='Polygon'and poly.is_valid
 a.add('pcb-main',extrusion(poly,.8,14.2),'pcb','#c6ab36',['photo-4','photo-5','official-docs'],notes='Photo-measured PCB substrate with165 visible/mount/header apertures; raw solid preserves existing4096/64 derivedplate contract. Hidden layer/routing/precise thickness remain UNKNOWN, not native PCB CAD.');board.append('pcb-main')
 # Project-authored UNKNOWN bitmap, independent of manufacturer printing.
 glyphs={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001']}
 marker=Image.new('RGBA',(512,128),'#63551b');from PIL import ImageDraw
 draw=ImageDraw.Draw(marker)
 for j,ch in enumerate('UNKNOWN'):
  for row,line in enumerate(glyphs[ch]):
   for col,v in enumerate(line):
    if v=='1':draw.rectangle([12+j*70+col*12,18+row*12,12+j*70+col*12+10,18+row*12+10],fill='#ffffff')
 marker.save(a.out/'project-unknown-back.png',optimize=False);a.textures.append(dict(file='project-unknown-back.png',sourceId=None,method='Project-authored5x7bitmap UNKNOWN, no source font/printing alteration.'))
 a.derived.append(dict(id='pcb-main-unknown-back',kind='label',texture='project-unknown-back.png',geometry=dict(sizeMm=[14,3],centerMm=[-3,-22,14.195],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='ProjectUNKNOWNon actualsubstrate for hidden layer/routing engineering; exact boardphotos do not establish PCB CAD.'));board.append('pcb-main-unknown-back')
 frontRegion=poly.buffer(-.04).difference(rect(13.9,-19.6,22.8,19.6));rearRegion=poly.buffer(-.04).difference(rect(-10.2,-23.7,4.2,-20.3))
 board+=a.finite('pcb-front-own','front-own-registered.webp',frontRegion,15.005,['photo-5'])
 # Own rear raised component positions; remove each footprint from the flat photograph.
 components=[('inductor-10uh',(572,422),6.4,6.2,3.2,'#737875'),('schottky-visible',(551,459),5.2,3.1,1.6,'#262b29'),('buck-sop8-visible',(518,485),5.0,4.0,1.4,'#292d2a'),('input-fuse-visible',(495,569),4.6,3.2,1.3,'#3b4542')]
 components +=[('visible-passive-'+str(i),pixel,1.2,2.0,.6,'#62675e')for i,pixel in enumerate([(614,378),(602,386),(526,409),(517,425),(504,443),(491,461),(485,477),(474,493),(473,520),(489,532),(552,510),(564,381)])]
 raised=[]
 for name,pixel,w,h,d,color in components:
  x,y=map(float,project(RH,[pixel])[0]);z=14.2-d;region=rect(x-w/2,y-h/2,x+w/2,y+h/2);rearRegion=rearRegion.difference(region.buffer(.55));a.add(name,box(w,h,d,x,y,z,r=.12),'component',color,['photo-4','schematic'],notes='Only this photographed package position/visible profile, approximate height. No schematic-to-layout inference or hidden pins/die.');board.append(name);board+=a.finite(name+'-own','rear-own-registered.webp',region.buffer(-.04),z-.006,['photo-4'],back=True);raised.append(dict(id=name,sourcePixel=list(pixel),centerMm=[x,y,z],sizeMm=[w,h,d]))
 # Eight visible SOP legs are separate, not an MCU or invented internal die.
 item=next(x for x in raised if x['id']=='buck-sop8-visible');x,y,z=item['centerMm']
 for side in[-1,1]:
  for j in range(4):
   name=f'buck-visible-leg-{side}-{j}';a.add(name,box(.5,.5,.25,x+side*2.7,y+(j-1.5)*.95,13.95),'contact','#a8b1a8',['photo-4'],material={'metalness':.75,'roughness':.3},notes='Eight source-visible approximate solder/leg ends; no footprint-fit approval.');board.append(name)
 # Jack lies under the own PCB on X-negative side. Source size/axis are estimates.
 jack=box(11.6,8.5,8,x=-21.0,y=jacky,z=6.2,r=.5);cavity=cyl(1.75,7).rotate((0,0,0),(0,1,0),90).translate((-27.1,jacky,jackz));jack=jack.cut(cavity)
 a.add('dc35135-jack-body',jack,'connector','#171c1a',['official-docs','photo-4','photo-6'],notes='Actual DC35135 interface, center positive per product text. Cylindrical open cavity, body and depth estimated from own views; no plug/fit/routing acceptance.');board.append('dc35135-jack-body');pin=cyl(.675,4.6).rotate((0,0,0),(0,1,0),90).translate((-24.6,jacky,jackz));a.add('dc35135-center-contact',pin,'contact','#aab2aa',['official-docs','photo-6'],material={'metalness':.8,'roughness':.3});board.append('dc35135-center-contact');rearRegion=rearRegion.difference(rect(-27.1,6.0,-15.0,15.5))
 board+=a.finite('pcb-rear-own','rear-own-registered.webp',rearRegion,14.195,['photo-4'],back=True)
 a.add('mbus-30-black-carrier',box(5.2,38.1,2.4,x=18.37,z=15,r=.1),'connector','#171b19',['photo-1','photo-5','photo-6'],notes='Own15x2 black carrier. No local physical pin1 or mating-frame proof.');board.append('mbus-30-black-carrier')
 for i,(x,y)in enumerate(header):
  for suffix,z,d in [('front',17.4,3.4),('rear-solder',13.9,.3)]:
   name=f'mbus-contact-{i}-{suffix}';a.add(name,box(.64,.64,d,x,y,z),'contact','#aeb6af',['photo-1','photo-4','photo-5','photo-6'],material={'metalness':.8,'roughness':.3},notes='30 actual2.54mm pitch visible posts and bounded underside solder ends. Hidden jaw/pin1/interface fit unverified.');board.append(name)
 # Two included but uninstalled four-pin functional terminals remain detached for inspection.
 # Source poster quantity is exact; detailed molding/contact shape is a bounded appearance estimate.
 for k,(x,y)in enumerate([(42,10),(42,-8)]):
  body=box(9.5,5,5.4,x,y,0,r=.3).cut(box(7.8,4.0,3.1,x,y-1.1,1.4)).cut(box(2,4.7,.6,x,y,5.0));name=f'loose-hy4p-{k}-body';a.add(name,body,'connector','#e4e5df',['photo-0'],notes='One of two actual included uninstalled HY2.0-4P terminal pieces. Detailed profile and contact geometry approximate; no insertion/host-net claim.');loose[k].append(name)
  for j in range(4):
   px=x+(j-1.5)*2;name=f'loose-hy4p-{k}-contact-{j}';a.add(name,box(.45,2.1,.45,px,y-1.0,2.6),'contact','#abb1a7',['photo-0'],material={'metalness':.8,'roughness':.3});loose[k].append(name)
   name=f'loose-hy4p-{k}-solder-leg-{j}';a.add(name,box(.45,.45,2.4,px,y+1.6,-1.4),'contact','#abb1a7',['photo-0'],material={'metalness':.8,'roughness':.3});loose[k].append(name)
  a.anchors.append(dict(id=f'loose-hy4p-{k}',type='HY2.0-4P',centerMm=[x,y-2.5,2.8],rotation=[math.pi/2,0,0],allowConnections=False,sourceIds=['photo-0','schematic'],pinOrderStatus='Uninstalled/custom floating J3/J4; no source-verified socket local pin1, soldered mapping or mating depth.'))
 a.anchors.append(dict(id='mbus',type='M-BUS-30P',centerMm=[18.37,0,20.8],rotation=[0,0,0],allowConnections=False,sourceIds=['official-docs','photo-5'],pinOrderStatus='Article logical1..30 not proven local 3D pin1/mirror; no route.'))
 a.anchors.append(dict(id='dc-input',type='DC35135',centerMm=[-27.1,jacky,jackz],rotation=[0,math.pi/2,0],allowConnections=False,sourceIds=['official-docs','photo-6'],pinOrderStatus='Center positive factual, source-estimated shape has no physical mating or power routing verification.'))
 result=a.finish([group('case-and-panels',case,[0,0,-12],refs,'Own base and closed optional port covers. No real disassembly sequence/fit claim.'),group('proto-board-and-buck',[n for n in board if not n.startswith('mbus-')],[0,0,24],['photo-4','photo-5','schematic'],'Single physical PCB and power components; hidden layer/routing unknown. Header companion has identical viewing transform.'),group('mbus-header-companion',[n for n in board if n.startswith('mbus-')],[0,0,24],['photo-1','photo-4','photo-5'],'Same physical PCB header, identical24mm viewing transform; not an additional board.'),*[group('included-hy-terminal-'+str(k),ids,[12,0,0],['photo-0'],'Included functional uninstalled terminal, detached viewing pose only.')for k,ids in enumerate(loose)]])
 m=json.loads((a.out/'model.json').read_text());m['dimensions']=dict(width=54,height=54,depth=20.8,unit='mm',basis='image-measurement',notes='Source54plan/15mm excludingheader prose. Full source-estimated assembly20.8; published28mm table endpoint unresolved. Detached terminals enlarge modeledsubset viewing bounds; DINplate/rail absent.');m['presentation']['bodySizeMm']=[54,54,20.8];m['provenance'].pop('commit',None);m['provenance']['treeSha']='98f478a296bf1cd28f1adf86e13a711c9ebe02fa';m['provenance']['cadStatus']='Complete1002-entry source hardware TREE searched; no exact K025-B CAD accepted. Own images/text only; legacy K025 DB9 excluded.';m['provenance']['sourceLicense']='Official photographs/schematic as evidence; no independent photo redistribution license confirmed, not relicensed as projectMIT.'
 m['presentation']['focusTargets']=[dict(id='unknown',label='PCB 工程内容 UNKNOWN',partId='pcb-main-unknown-back'),dict(id='dc-input',label='DC35135 深口',partId='dc35135-jack-body'),dict(id='proto-board',label='127 可见原型通孔',partId='pcb-main'),dict(id='loose-hy1',label='随附未装4P端子1',partId='loose-hy4p-0-body'),dict(id='loose-hy2',label='随附未装4P端子2',partId='loose-hy4p-1-body')]
 m['sourceReconstruction']=dict(producer='tools/rebuild-base15-v11-k025-b.py',producerSha256=sha(pathlib.Path(__file__)),helperSha256=sha(R/'tools/accessory_expansion_asset.py'),nativeCad=False,frontRegistration=dict(source='photo-5',sourcePixels=frontPx.tolist(),worldMm=world.tolist(),matrix=FH.tolist()),rearRegistration=dict(source='photo-4',sourcePixels=rearPx.tolist(),worldMm=rearWorld.tolist(),matrix=RH.tolist(),mirroredOnce=True),protoHoleDetection=dict(sourceGrayThreshold=60,sourceRoiPx=[220,300,505,590],componentAreaPx=[6,110],componentSizePx=[2,14],aspectRange=[.45,2],actualDetected=127,pixels=holePixels,holesMm=proto),raisedVisibleComponents=raised,dimensions=dict(officialTableMm=[54,54,28],officialProseExcludingBusHeightMm=15,chosenSourceEstimatedFrameMm=15,sourceEstimatedHeaderTopMm=20.8,endpointConflictUnresolved=True),scope='Own photographs, finite supported surfaces and visible raised parts. No independent same-view registration acceptance, browserGPU, physicalmating or analog power/guest model.')
 m['modelCompleteness']=dict(status='partial',includedFunctionalResources=[dict(item='base enclosure with closed port covers',modeled=1,expected=1),dict(item='proto PCB plus analog buck/header/DC',modeled=1,expected=1),dict(item='uninstalled 4P HY terminal',modeled=2,expected=2)],unknown=['hidden PCB layers/routing and exact component heights','mechanical dimensions28-vs15 endpoints and actual soldered custom mapping','exact HY molding/contacts and all connector localpin1/mating depth','analog regulation/transients/backfeed/current budgets and guest hardware behavior'],missingFunctionalInstallationResources=[dict(item='separate DIN mounting plate/clip',modeled=0,expected=1,sourceIds=['photo-0','photo-8']),dict(item='DIN rail segment',modeled=0,expected=1,sourceIds=['photo-0'])],resourceViewScope='whole-kit view names mean modeled subset only: base, proto PCB and2HYpieces; not the complete purchased kit.',excludedLooseMechanical='Only loose fasteners/hex key, stickers and packaging; DINplate/rail are unmodeled functional installation resources, not consumable exclusions')
 m['completeness']=m['modelCompleteness'];write(a.out/'model.json',m);result['modelSha256']=sha(a.out/'model.json');result['generatedRawParts']=len(m['parts']);result['derivedParts']=len(m['derivedParts']);write(a.out/'verification.json',result);return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=pathlib.Path);args=p.parse_args();r=build(args.out or R/'web/platform/assets'/ID);print(json.dumps({k:r[k]for k in['id','modelSha256','geometrySha256','generatedRawParts','derivedParts','status']}))
