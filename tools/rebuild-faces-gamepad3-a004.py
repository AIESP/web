#!/usr/bin/env python3
"""Offline exact-SKU FacesGamepad3 bounded exterior; no guest/mating approval."""
import argparse,json,math,pathlib
import numpy as np,cv2,trimesh,cadquery as cq
from PIL import Image
from shapely.geometry import Polygon,Point,box as polybox
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-faces-gamepad-v3-a004'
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
 keys=[('up',[550,550,637,677],0,0),('down',[549,719,637,845],1,3),('left',[444,655,574,741],2,1),('right',[613,655,741,741],3,2),('a',[1083,619,1186,715],4,5),('b',[921,678,1029,785],5,4),('select',[653,1041,758,1146],6,6),('start',[842,1041,950,1146],7,7)]
 keyRecords=[];keyIds=[];keyShapes=[]
 for name,rect,bit,pa in keys:
  x0,y0,x1,y1=rect;gray=cv2.cvtColor(photo[y0:y1,x0:x1],cv2.COLOR_RGB2GRAY);contours,_=cv2.findContours(np.uint8(gray<85)*255,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);c=max(contours,key=cv2.contourArea);assert cv2.contourArea(c)>1200
  pixels=cv2.approxPolyDP(c,.8,True)[:,0,:]+[x0,y0];shape=Polygon(project(frontH,pixels));assert shape.is_valid and shape.area>8;keyShapes.append(shape);slot=shape.buffer(.12,join_style=1);case=case.cut(extrusion(slot,1.5,-1.35));id='key-'+name;keyIds.append(id);a.add(id,extrusion(shape,1.88,-1.28),'button','#171a19',['photo-5','dimensions'],notes='Own photographed cap silhouette; top0.6mm above face per own drawing, hidden stem estimate1.28mm only. No mechanical travel/switch behavior or exact mold CAD.');keyRecords.append(dict(id=id,physicalLabel=name.upper(),protocolBit=bit,internalMcuPin='PA'+str(pa),sourceCropPx=rect,sourceContourPixels=pixels.tolist(),outlineMm=list(shape.exterior.coords)[:-1],centerMm=list(shape.centroid.coords)[0],basis='ownphoto silhouette + exactSKU published protocol/source mapping',uncertainty='Manual source frame registration/camera approx±0.5mm, not manufacturing tolerance.'))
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
 for name,rect in [('a',[1110,570,1158,611]),('b',[956,629,994,666]),('select',[638,996,778,1030]),('start',[829,997,954,1030]),('m5stack',[640,1164,956,1218])]:
  x0,y0,x1,y1=rect;crop=photo[y0:y1,x0:x1];gray=cv2.cvtColor(crop,cv2.COLOR_RGB2GRAY).astype(np.float32);smooth=cv2.GaussianBlur(gray,(0,0),4);alpha=np.uint8(np.clip((abs(gray-smooth)-2.5)*55,0,255));count,lab,stats,_=cv2.connectedComponentsWithStats(np.uint8(alpha>0));keep=np.zeros_like(alpha)
  for label in range(1,count):
   if stats[label,cv2.CC_STAT_AREA]>=5:keep[lab==label]=alpha[lab==label]
  rgba=np.dstack([crop,keep]);file='front-own-glyph-'+name+'.webp';Image.fromarray(rgba).save(a.out/file,lossless=True);a.textures.append(dict(file=file,sourceId='photo-5',sourceSha256=sha(a.source_photo(5)),cropXYXY=rect,alphaMethod='Own local contrast against Gaussian sigma4 background, threshold2.5, alpha55x residual, components>=5pixels; source RGB literal, no regenerated font.',opaquePixels=int((keep>0).sum()),meaning='Visible moldedglyph appearance only, not identified paper/ink or measured engraving depth.'))
  polygon=project(frontH,[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]);low=polygon.min(0);high=polygon.max(0);id='front-own-glyph-'+name;a.derived.append(dict(id=id,kind='label',texture=file,geometry=dict(sizeMm=(high-low).tolist(),centerMm=[float((low[0]+high[0])/2),float((low[1]+high[1])/2),.015],rotation=[0,0,0]),basis='image-measurement',sourceIds=['photo-5','dimensions'],role='source-visible-glyph',notes='Existing alpha-tested label surface retains only exact own glyph pixels; this is a visible moldedglyph photograph, not identified white paper/ink or measured engraving depth. No fullface photographic wrap.'));caseIds.append(id)
 # Back photographs are mirrored into the SAME world axes as the front.
 rearPixels=np.float32([[454,480],[1143,480],[1143,1172],[454,1172]])
 rearMm=np.float32([[22,22],[-22,22],[-22,-22],[22,-22]])
 rearH=cv2.getPerspectiveTransform(rearPixels,rearMm);size=1000;extent=60.;P=np.array([[size/extent,0,size/2],[0,-size/extent,size/2],[0,0,1.]])
 rear=np.array(Image.open(a.source_photo(6)).convert('RGB'));rectified=cv2.warpPerspective(rear,P@rearH,(size,size));texture='rear-own-registered.webp';Image.fromarray(rectified).save(a.out/texture,lossless=True);a.textures.append(dict(file=texture,sourceId='photo-6',sourceSha256=sha(a.source_photo(6)),matrixSourceToWorldMm=rearH.tolist(),matrixWorldMmToTexturePixels=P.tolist(),sizePx=[size,size],notes='Exact own rear source,44mm hole centers independent drawing scale; opposite viewing direction mirrored once. Camera/landmark uncertainty±0.5mm.'))
 write(a.out/'feature-registration.json',dict(frontSource='photo-5',frontPixels=frontPixels.tolist(),frontMm=frontMm.tolist(),frontH=frontH.tolist(),rearSource='photo-6',rearPixels=rearPixels.tolist(),rearMm=rearMm.tolist(),rearH=rearH.tolist(),physicalKeys=keyRecords,sourceDimensions=dict(drawing=[56.96,54.1],bodyFaceToBoard=9.1,bodyCase=10,keyToCase=10.6,currentArticle=[57,54.1,10.7]),sourceEstimate=dict(rearConnectorBackZ=-11.35,keyTopZ=.6,fullDepth=11.95,uncertaintyMm=.5),notManufacturingMetrology=True))
 pcbOutline=[[-25.6,-23.7],[-23.7,-25.6],[23.7,-25.6],[25.6,-23.7],[25.6,23.5],[23.7,25.4],[-23.7,25.4],[-25.6,23.5]];pcbRegion=Polygon(pcbOutline)
 swd=project(rearH,[[1003,745],[1042,746],[1083,746],[1122,747],[1162,747]]).tolist();corners=[(x,y)for x in [-22,22]for y in [-22,22]]
 pcbHoles=[circle(x,y,1.7)for x,y in corners]+[circle(x,y,.64)for x,y in swd]
 a.pcb([51.2,51,1],[0,-.1,-8.6],outline=[[x,y+.1]for x,y in pcbOutline],holes=[[[x,y+.1]for x,y in ring]for ring in pcbHoles],labelSide='front',labelSize=[20,3.5],labelOffset=[0,-11.9],color='#191d1a',notes='UNKNOWN actual PCB outline/thickness/layers/components. Own back photo confirms black visible plane and holes; estimated finite outline, no schematic-to-layout inference.')
 known=pcbRegion
 for x,y in corners:known=known.difference(Point(x,y).buffer(1.76,resolution=32))
 heads=[(x,y)for x in [-18,18]for y in [-22,22]]
 for x,y in heads:known=known.difference(Point(x,y).buffer(1.9,resolution=32))
 for x,y in swd:known=known.difference(Point(x,y).buffer(.95,resolution=32))
 jp=project(rearH,[[x,y]for x in [932,972]for y in [745,785,825,865,905]]).tolist()
 for x,y in jp:known=known.difference(Point(x,y).buffer(.98,resolution=32))
 known=known.difference(polybox(-14.5,18.95,14.5,25.45)).buffer(-.035,join_style=2)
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
 # Actual22 independent square wells. Hidden jaw/contact shape remains unknown.
 header=box(28.3,5.15,2.3,y=22,z=-11.35,r=.16)
 for col in range(11):
  for row in range(2):header=header.cut(box(.88,.88,2.1,x=(col-5)*2.54,y=22+(row-.5)*2.54,z=-11.36))
 a.add('faces22-rear-female-body',header,'connector','#151917',['photo-3','photo-6','photo-9','dimensions'],notes='Own11x2 female mouths on2.54mm drawing pitch. Backdepth2.3mm±0.5 is a photo estimate; no local pin1/hidden jaw/insertion approval.')
 contactRecords=[]
 for col in range(11):
  for row in range(2):
   n=col*2+row;x=(col-5)*2.54;y=22+(row-.5)*2.54;a.add('faces22-visible-metal-'+str(n),box(.50,.50,.08,x=x,y=y,z=-9.72),'contact','#b5bba9',['photo-3','photo-6','photo-9'],notes='Bounded visible metal in own dark well; hidden spring not reconstructed.');a.add('faces22-visible-tail-'+str(n),box(.72,.55,.22,x=x,y=22+(-3.0 if row==0 else 3.0),z=-9.21),'contact','#bdc2ba',['photo-3','photo-6'],notes='Own photographed visible solder tail, not electrical mapping.');contactRecords.append(dict(id='faces22-visible-metal-'+str(n),centerMm=[x,y,-9.72],normal=[0,0,-1]))
 write(a.out/'physical-keys.json',dict(sku='A004-V3',keys=keyRecords,quantity=8,protocol=dict(defaultAddress=8,keyByte='active-low bit0UP,1DOWN,2LEFT,3RIGHT,4A,5B,6SELECT,7START',firmwareVersionConflict='protocolv03 vs fixed sourcecode04'),behaviorImplemented=False,sourceIds=['photo-5','dimensions','internal-scan','internal-protocol','internal-version']))
 write(a.out/'connector-mouths.json',dict(contacts=contactRecords,swdHolesMm=swd,connectorLocalPin1Verified=False,allowConnections=False,sourceIds=['photo-3','photo-6','photo-9','dimensions']))
 a.anchors=[dict(id='faces22-rear',type='FACES-22P',centerMm=[0,22,-11.35],rotation=[math.pi,0,0],allowConnections=False,pinOrderStatus='Physical local pin1/view mirroring not verified; source logical table differs schematic numbering view',sourceIds=['official-docs','schematic','photo-6'])]
 groups=[group('front-case-inspection',caseIds+keyIds,[0,0,25],refs,'Cover and8caps move as an inspection group; hidden switch/mechanical attachment and actual disassembly path unknown.')]
 result=a.finish(groups);path=a.out/'model.json';model=json.loads(path.read_text());model['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开后查看',partId='pcb-main-unknown-front'),dict(id='faces22',label='Faces22P · 禁连',partId='faces22-rear-female-body')];model['modelCompleteness']=dict(status='partial',mainProductModeled='Own bounded visible exterior and8physical cap volumes; internal layers/components/switches/mating unknown',includedFunctionalResources=[dict(item='Faces Gamepad3 panel',packageQuantity=1,modeledQuantity=1)],fullIncludedProductModeled=False,guestBehavior=False);model['provenance'].update(cadStatus='Complete pinned1002-entry M5_Hardware tree has no exactFaces3 CAD/footprint; related K005 drawings not used as target geometry.',sourceLicense='Generated geometry; official photos/PDF retain manufacturer rights, not relicensed projectMIT.',reproducer=dict(file='tools/rebuild-faces-gamepad3-a004.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));model['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN',nativeGuestBehavior=False,physicalMating=False);model['manufacturerDimensions']=dict(currentArticleMm=[57,54.1,10.7],drawingBodyMm=[56.96,54.1],drawingHeightScopesMm=[9.1,10,10.6],fullConnectorInclusiveDepthEstimateMm=11.95);write(path,model);result.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',result);return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir()),'Use empty output';print(json.dumps(build(a.output),ensure_ascii=False))
