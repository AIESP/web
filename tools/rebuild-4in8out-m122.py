#!/usr/bin/env python3
"""Own M122 bounded module+13plug display; no net/guest/mating approval."""
import argparse,json,math,pathlib
import numpy as np,cv2,trimesh,cadquery as cq
from PIL import Image
from shapely.geometry import Polygon,Point,box as rect
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-4in8out-m122'
class ModuleAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  assert name not in [p['name']for p in self.parts];m=q if isinstance(q,trimesh.Trimesh)else mesh(q);f=m.faces;adj=m.vertex_faces[f.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);face=m.face_normals;own=np.repeat(face,3,axis=0);candidate=face[idx];valid&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));n=(candidate*(m.area_faces[idx]*valid)[...,None]).sum(1);n/=np.linalg.norm(n,axis=1)[:,None];n[abs(n)<1e-12]=0;v=np.concatenate([m.vertices[f].reshape(-1,3),n],1).astype('<f4');self.buffers.append(v.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(v),boundsMm=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],**extra));self.offset+=v.nbytes;return m,v
 def finite(self,name,file,shape,z,refs,back=False,role='source-visible-board-face'):
  
  if shape.geom_type=='MultiPolygon':
   for i,piece in enumerate(sorted(shape.geoms,key=lambda q:-q.area)):
    if piece.area>.05:self.finite(name+'-'+str(i),file,piece,z,refs,back,role)
   return
  assert shape.geom_type=='Polygon'and shape.is_valid;self.photo_surface(name,file,list(shape.exterior.coords)[:-1],[0,0,z],[1/60,0,.5,0,1/60,.5],refs,holes=[list(q.coords)[:-1]for q in shape.interiors],side='back'if back else'front',notes='Own finite sourceRGB on this actual source-bounded support plane. Independently raised bodies/leads and holes excluded; source parallax/hiddenlayout not measured CAD.');self.derived[-1]['role']=role

def project(H,p):return cv2.perspectiveTransform(np.float32(p).reshape(-1,1,2),H).reshape(-1,2)
def region(w,h,r):return rect(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def moved(shape,x,y):return __import__('shapely').affinity.translate(shape,xoff=x,yoff=y)
def build(out):
 a=ModuleAsset(ID,out);refs=['official-docs','dimensions','photo-1','photo-7','photo-8'];P=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]])
 frontpx=np.float32([[199,199],[600,199],[600,601],[199,601]]);frontmm=np.float32([[-22,22],[22,22],[22,-22],[-22,-22]]);backpx=np.float32([[214,210],[594,208],[596,589],[218,591]]);backmm=np.float32([[22,22],[-22,22],[-22,-22],[22,-22]])
 transforms={};textures={}
 for n,px,mm in[(7,frontpx,frontmm),(8,backpx,backmm)]:
  H=cv2.getPerspectiveTransform(px,mm);file=f'own-plane-{n}.webp';image=np.array(Image.open(a.source_photo(n)).convert('RGB'));Image.fromarray(cv2.warpPerspective(image,P@H,(1200,1200))).save(a.out/file,lossless=True);record=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.source_photo(n)),sourcePixels=px.tolist(),targetMm=mm.tolist(),matrixSourceToMm=H.tolist(),matrixMmToPixels=P.tolist(),sizePx=[1200,1200],basis='Own44mm holegrid; per-face independent registration, rear Xmirror once. Source-back perspective/parallax differs; no forced coincident mating coordinates.',uncertaintyMm=1.5 if n==8 else .6);a.textures.append(record);transforms[n]=H;textures[n]=file
 frontH=transforms[7];backH=transforms[8];corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-18.3,18.3]for y in[-22,22]]
 frame=box(54,54,13.2,z=-13.2,r=5).cut(box(50.4,50.4,13.6,z=-13.4,r=3.2))
 for x,y in corners:frame=frame.union(cyl(3.0,13.2,x,y,-13.2))
 for x,y in corners:frame=frame.cut(cyl(1.55,14,x,y,-13.5))
 # Thirteen independently open case windows, not decorative green rectangles.
 ports=[]
 for i,x in enumerate([-10.48,-3.67,3.13,9.93]):ports.append(dict(id='input-'+str(i+1),x=x,y=22.95,angle=math.pi,normal=[0,1,0],kind='passive-input',logicalLabel=i+1))
 for i,x in enumerate([-10.48,-3.67,3.13,9.93]):ports.append(dict(id='output-'+str(i+5),x=x,y=-22.95,angle=0,normal=[0,-1,0],kind='mos-output',logicalLabel=i+5))
 for i,y in enumerate([13.75,7.0,.22,-6.6,-13.42]):ports.append(dict(id='dc-input'if i==0 else'output-'+str(i),x=-22.95,y=y,angle=-math.pi/2,normal=[-1,0,0],kind='dc-input'if i==0 else'mos-output',logicalLabel='DC'if i==0 else i))
 def pose(q,p):return q.rotate((0,0,0),(0,0,1),math.degrees(p['angle'])).translate((p['x'],p['y'],0))
 def xy(p,x,y):c=math.cos(p['angle']);s=math.sin(p['angle']);return[p['x']+c*x-s*y,p['y']+s*x+c*y]
 for p in ports:frame=frame.cut(pose(box(6.7,9.8,8.2,z=-8.8),p))
 a.add('module-black-frame',frame,'shell','#252b28',refs,notes='Own54x54 rounded frame and13.2 caseheight from exact drawing. Hidden wall/gusset/window depth are bounded estimates, no manufacturing fit.');frameIds=['module-black-frame']
 board=region(50.4,50.4,3.0)
 for x,y in corners:board=board.difference(Point(x,y).buffer(1.6,resolution=24))
 a.pcb([50.4,50.4,1],[0,0,-.5],outline=list(region(50.4,50.4,3).exterior.coords)[:-1],holes=[circle(x,y,1.6)for x,y in corners],labelSide='back',labelSize=[17,3.1],labelOffset=[1.2,-20.2],color='#19201b',notes='Own visible board envelope only. Actual outline/layers/hidden circuits and unseen tinycomponents UNKNOWN; label sits under source-observed bottom socketbank and is exposed by inspection displacement.')
 knownFront=board.buffer(-.05);knownBack=board.buffer(-.05)
 for x,y in heads:knownFront=knownFront.difference(Point(x,y).buffer(1.9,resolution=24))
 knownFront=knownFront.difference(rect(15.25,-20.0,23.7,20.0));knownBack=knownBack.difference(rect(15.0,-21.0,24.2,21.0))
 # No central populated-back photograph on a flat board. Only bare-print fringes
 # are retained; independently observed component tops below receive own photos.
 knownBack=knownBack.difference(rect(-17.3,-19.2,14.8,19.2))
 for bank in[rect(-14.4,17.0,14.1,25.3),rect(-14.4,-25.3,14.1,-17.0),rect(-25.3,-18.0,-17.0,18.0)]:knownBack=knownBack.difference(bank)
 socketIds=[];mouths=[];tailCenters=[]
 for p in ports:
  name=p['id']+'-board-socket';body=box(6.55,8,7.6,z=-8.6,r=.16)
  for x in[-1.27,1.27]:
   # Own frontalphoto4/5/6 shows narrower upper/lower keyway necks, rather
   # than unkeyed rectangular slots. Cross silhouette is photo-bounded only.
   profile=[(-.65,-2.675),(.65,-2.675),(.65,-1.75),(1.06,-1.75),(1.06,1.5),(.65,1.5),(.65,2.675),(-.65,2.675),(-.65,1.5),(-1.06,1.5),(-1.06,-1.75),(-.65,-1.75)]
   cut=cq.Workplane('XZ').polyline([(x+xx,-4.825+zz)for xx,zz in profile]).close().extrude(6.6).translate((0,2.5,0));body=body.cut(cut)
  a.add(name,pose(body,p),'connector','#429b62',['photo-2','photo-4','photo-5','photo-6','photo-8','official-docs'],notes='One own KF2EDGR-2.54-2P boardheader, two independent outward mouths.7.6mm depth/visible keyedneck cross silhouette bounded from own photos; hidden spring/insertion details unknown, no connector CAD or insertion approval.');socketIds.append(name)
  for j,x in enumerate([-1.27,1.27]):
   n=p['id']+'-visible-contact-'+str(j);a.add(n,pose(box(.55,4.5,.55,x=x,y=-.7,z=-4.9),p),'contact','#bac5a7',['photo-4','photo-5','photo-6'],notes='Own source-visible straight contact envelope inside true open well; hidden jaw/contact material not certified.');socketIds.append(n);xx,yy=xy(p,x,-2.95);mouths.append(dict(id=n,centerMm=[xx,yy,-4.625],normal=p['normal'],socket=name,localLogicalPin=None))
   xx,yy=xy(p,x,4.85);n=p['id']+'-pcb-tail-'+str(j);a.add(n,cyl(.55,1.3,xx,yy,-1.1),'contact','#b8bfb0',['photo-7','photo-8'],notes='Own visible2P through-board tail envelope; no net/mirror claim.');socketIds.append(n);name=p['id']+'-solder-'+str(j);a.add(name,cyl(1.00,.22,xx,yy,0),'contact','#c0c4b9',['photo-7'],notes='Own front solder/pad visible envelope, exact meniscus/PCB route unknown.');socketIds.append(name);surface=p['id']+'-solder-photo-'+str(j);a.finite(surface,textures[7],Point(xx,yy).buffer(.87,resolution=24),.235,['photo-7','dimensions'],role='contact');socketIds.append(surface);knownFront=knownFront.difference(Point(xx,yy).buffer(1.06,resolution=24));tailCenters.append([xx,yy])
 # The actual M5Bus upper30 posts and separate rear30 female wells use their
 # independently photo-bounded positions; pin1/physical mating stays disabled.
 headerIds=[];upper=[];rear=[];upperX=[18.04,20.58];rearX=[18.72,21.26];headerY=.10
 a.add('mbus-upper-insulator',box(5.4,38.3,1.7,x=19.31,y=headerY,z=0,r=.22),'connector','#1a211d',['photo-1','photo-3','photo-7']);headerIds.append('mbus-upper-insulator')
 for row,x in enumerate(upperX):
  for i in range(15):
   y=headerY+(7-i)*2.54;n=f'mbus-upper-post-{row}-{i}';a.add(n,box(.58,.58,4.8,x=x,y=y,z=1.7),'contact','#b7bdb0',['photo-1','photo-3','photo-7'],notes='Own source-visible30post upper stackheader, nominal2.54pitch; localpin1/unseen internal contact path/mating unverified.');headerIds.append(n);upper.append(dict(id=n,centerMm=[x,y,6.5],normal=[0,0,1]))
 female=box(5.4,38.4,8.2,x=19.99,y=headerY,z=-9.2,r=.22)
 for x in rearX:
  for i in range(15):female=female.cut(box(1.05,1.05,7.65,x=x,y=headerY+(7-i)*2.54,z=-9.21,r=.08))
 a.add('mbus-rear-female-body',female,'connector','#171f1b',['photo-2','photo-8'],notes='Actual rear30 independent female mouths, separate from upperposts. Photo-side rowpose uncertainty±1.5mm; hidden contact spring/backstop not measured.');headerIds.append('mbus-rear-female-body')
 for row,x in enumerate(rearX):
  for i in range(15):
   y=headerY+(7-i)*2.54;n=f'mbus-rear-visible-metal-{row}-{i}';a.add(n,box(.55,.55,.08,x=x,y=y,z=-2.1),'contact','#9da994',['photo-2','photo-8'],notes='Bounded visible contact inside own well; no physicalmapping/spring details.');headerIds.append(n);rear.append(dict(id=n,centerMm=[x,y,-2.1],normal=[0,0,-1]))
 # Four own silver heads and four real cornerbores; heads do not fill bores.
 for i,(x,y)in enumerate(heads):
  n='front-visible-head-'+str(i);q=cyl(1.55,.55,x,y,0);a.add(n,q,'fastener','#babfb7',['photo-1','photo-7'],notes='Own visible head envelope only; drive recess/shank/thread geometry unknown, own photograph retained on its actual top plane.');frameIds.append(n);n='front-own-head-photo-'+str(i);a.finite(n,textures[7],Point(x,y).buffer(1.3,resolution=24),.565,['photo-7','dimensions'],role='fastener');frameIds.append(n)
 # Source-bounded raised mainpackages, not a flat full-board photograph.
 components=[]
 def package(id,px,bodyPx,height,leadCount=0,leadPitch=.5,leadSide='x'):
  center=project(backH,[px])[0];quad=project(backH,[[bodyPx[0],bodyPx[1]],[bodyPx[2],bodyPx[3]]]);lo=quad.min(0);hi=quad.max(0);w,h=hi-lo;cx,cy=map(float,center);z=-1-height;n=id+'-body';a.add(n,box(float(w),float(h),height,x=cx,y=cy,z=z,r=min(.1,float(min(w,h))*.1)),'component','#273027',['photo-2','photo-8'],notes='Own source-visible package envelope; height/photo projection estimated, no exact vendorCAD/hiddenlayout.');face=rect(cx-w/2+.08,cy-h/2+.08,cx+w/2-.08,cy+h/2-.08);a.finite(id+'-own-top',textures[8],face,z-.015,['photo-8','dimensions'],back=True,role='component');components.append(dict(id=n,sourcePx=px,sourceBodyPx=bodyPx,centerMm=[cx,cy],sizeMm=[float(w),float(h),height],sourceIds=['photo-8','dimensions']))
  if leadCount:
   assert leadCount%2==0
   for side in[-1,1]:
    for j in range(leadCount//2):
     t=(j-(leadCount//2-1)/2)*leadPitch
     if leadSide=='x':xx=cx+side*(w/2+.55);yy=cy+t;ww,hh=1.2,.22
     else:xx=cx+t;yy=cy+side*(h/2+.55);ww,hh=.22,1.2
     a.add(f'{id}-visible-lead-{side}-{j}',box(float(ww),float(hh),.22,x=float(xx),y=float(yy),z=-1.22),'contact','#b9c0b4',['photo-2','photo-8'],notes='Own source-visible lead envelope; hidden gullwing bend/routing not reconstructed.')
 package('stm32-visible-tssop20',[402,418],[382,393,423,443],.95,20,.5,'x')
 package('mp1584-visible-package',[455,329],[438,316,473,341],1.35,8,1.05,'y')
 package('power-inductor-visible',[398,348],[381,332,414,364],2.25)
 package('power-diode-visible-a',[399,297],[390,281,408,313],1.55,2,.5,'y')
 package('power-diode-visible-b',[515,306],[497,299,534,313],1.45,2,.5,'x')
 package('power-fuse-visible',[515,276],[495,262,534,289],1.15)
 for i,(x,y)in enumerate([(317,533),(379,533),(440,533),(502,533),(538,338),(538,400),(538,462),(538,524)]):package('mos-visible-'+str(i),[x,y],[x-6,y-8,x+6,y+8],.9,0)
 for i,(x,y)in enumerate([(318,505),(379,505),(440,505),(502,505),(511,363),(511,425),(511,487)]):package('load-diode-visible-'+str(i),[x,y],[x-13,y-6,x+13,y+6],.8)
 for i,(x,y)in enumerate([(325,298),(325,324),(404,473),(465,410)]):package('visible-resistor-array-'+str(i),[x,y],[x-13,y-7,x+13,y+7],.65,8,.65,'y')
 # Source-visible smallcomponent islands remain omitted/UNKNOWN; the central
 # sourcephoto never appears on the flatcarrier behind those omitted volumes.
 a.finite('pcb-own-front-print',textures[7],knownFront,.015,['photo-7','dimensions'])
 a.finite('pcb-own-back-bare-print',textures[8],knownBack,-1.015,['photo-8','dimensions'],back=True)
 # Four distinct own sourcepaper regions; text is never regenerated.
 for name,n,crop,size,center,rotation in[
  ('right-case-own-paper',3,[300,382,615,500],[30.8,11.3],[27.015,5.6,-6.4],[0,math.pi/2,math.pi/2]),
  ('input-bank-own-paper',4,[244,475,550,507],[27.4,3.1],[-.275,27.015,-10.4],[-math.pi/2,0,math.pi]),
  ('output-bank-own-paper',6,[235,470,562,503],[27.4,3.1],[-.275,-27.015,-10.4],[math.pi/2,0,0]),
  ('power-output-bank-own-paper',5,[219,477,591,509],[34.2,3.1],[-27.015,.165,-10.4],[0,-math.pi/2,-math.pi/2])]:
  a.paper(name,n,crop,size,center,rotation=rotation,radiusMm=.05,notes='Own independent paperstrip, RGB and ordinary labels retained, approximate sidephoto registration±0.6mm. Hidden adhesive/substrate routing unknown.');frameIds.append(name)
 # Thirteen included functional plug bodies, parked in an explicit diagrammatic
 # tray. Not pre-inserted, and not represented as consumable cables or screws.
 plugIds=[];plugEntries=[]
 for i in range(13):
  x=42+(i%3)*9;y=22-(i//3)*11;body=box(6.8,8.8,8.4,x=x,y=y,z=-11.6,r=.25)
  for dx in[-1.27,1.27]:body=body.cut(cyl(.82,6).rotate((0,0,0),(1,0,0),90).translate((x+dx,y+.8,-7.6)))
  n='included-plug-'+str(i);a.add(n,body,'connector','#499d65',['official-docs','photo-0'],notes='One of13own KF2EDGK-2.54-2P includedfunctional plugs. Approx6.8x8.8x8.4 photo envelope, two realwire bores; underside jaws/keyway and precise insertion unknown, display parking only.');plugIds.append(n)
  for j,dx in enumerate([-1.27,1.27]):
   n=f'included-plug-{i}-screw-{j}';q=cyl(1.02,.45,x+dx,y+.8,-3.3).cut(box(.30,1.65,.30,x=x+dx,y=y+.8,z=-3.05));a.add(n,q,'contact','#b9c1b3',['photo-0'],notes='Two source-visible terminal screw envelopes, estimated slot. Hidden clamp mechanism/pin mapping unknown.');plugIds.append(n)
  plugEntries.append(dict(id='included-plug-'+str(i),parkedCenterMm=[x,y,-7.4],physicalLocalPin1Verified=False,matingApproved=False,quantity=1))
 a.anchors=[dict(id=p['id'],type='KF2EDGR-2.54-2P',centerMm=[p['x'],p['y'],-4.625],allowConnections=False,pinOrderStatus='Own source logical label only; localpin1/polarity/view/insertion unverified',sourceIds=['official-docs','photo-4','photo-5','photo-6'])for p in ports]+[dict(id='mbus-upper',type='MBUS-30P',centerMm=[19.31,headerY,6.5],allowConnections=False,pinOrderStatus='30posts known, localpin1/hostdomain/stackmating unverified',sourceIds=['photo-7','official-docs']),dict(id='mbus-rear',type='MBUS-30P',centerMm=[19.99,headerY,-9.2],allowConnections=False,pinOrderStatus='30female mouths known, mirroredlocalpin1/stackbackfeed unverified',sourceIds=['photo-8','official-docs'])]
 write(a.out/'connector-mouths.json',dict(portContacts=mouths,upperPosts=upper,rearFemaleContacts=rear,ports=ports,plugs=plugEntries,allVisualOnly=True,allowConnections=False,sourceIds=['official-docs','dimensions','photo-0','photo-4','photo-5','photo-6','photo-7','photo-8']))
 write(a.out/'feature-registration.json',dict(transforms=a.textures[:2],frontSolderCentersMm=tailCenters,components=components,primaryModuleMm=[54,54,19.7],primaryZ=[-13.2,6.5],includedPlugCount=13,plugParking='Three columns atX42/51/60mm, five rows atY22..-22mm; display diagram only, not package layout or insertion.',partialOmitted='Actual PCB layers/hiddenlayout/smallcomponent islands/one partly occluded load-diode/hidden jaws remain UNKNOWN. Finite bareprint excludes entire central populatedarea so omitted components are never flattened onto it.',notManufacturingMetrology=True))
 groups=[group('frame-inspection',frameIds,[-38,0,0],refs,'Frame/head inspection displacement only; not a certified disassembly path.'),group('terminal-inspection',socketIds,[0,0,-23],['photo-2','photo-8','dimensions'],'Observed connector grouping displaced to expose true UNKNOWN board under socketbank; hidden attachment/physical disassembly not certified.'),group('header-inspection',headerIds,[0,0,-23],['photo-2','photo-8','dimensions'],'Both observed header exteriors share terminal inspection displacement; hidden assembly/path is not certified.'),group('included-plugs-tray',plugIds,[6,0,0],['official-docs','photo-0'],'All13includedfunctional plugs kept visible in display parking; no insertion claim.')]
 result=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转查看',partId='pcb-main-unknown-back'),dict(id='inputs',label='4路无源输入 · 禁连',partId='input-1-board-socket')];m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='Module13.2 4In8Out',packageQuantity=1,modeledQuantity=1),dict(item='KF2EDGK-2.54-2P terminalblock plug',packageQuantity=13,modeledQuantity=13)],scope='Visible bounded module and all13included functional plugs; tinycomponents/hiddenjaws/boardlayers omitted UNKNOWN; no guest simulation.');m['provenance'].update(cadStatus='Complete pinned1002-entry officialhardwaretree, ownPDFs and pinned21-entry driver tree contain no exactM122 CAD/footprint in bounded survey.',sourceLicense='Generated geometry only; official images/PDF retain manufacturer rights and are not relicensed projectMIT.',reproducer=dict(file='tools/rebuild-4in8out-m122.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN',nativeGuestBehavior=False,physicalMating=False);m['manufacturerDimensions']=dict(primaryModuleMm=[54,54,19.7],drawingCaseHeightMm=13.2,primaryModuleZMm=[-13.2,6.5],includedPlugParkingSeparate=True,wholeDisplayNominalMm=[90.4,54,19.7]);write(path,m);result.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',result);return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output),ensure_ascii=False))
