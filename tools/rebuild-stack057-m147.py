#!/usr/bin/env python3
"""Own M147 thin case, source PCB faces, UART selectors, microphone/speaker and download port."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as rectangle
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-asr-m147';spec=importlib.util.spec_from_file_location('generic_k012_methods',R/'tools/rebuild-stack051-k012c.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base);common=base.common;assert common.digest(R/'tools/rebuild-stack051-k012c.py')=='cc33fb422e76ecfe7ba307126acfb3fee8a067d7cd88f9fcd42be545d0df1403';Builder=base.PoEBuilder;box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest;UV=[1/60,0,.5,0,1/60,.5]
def rounded(w,h,r):return rectangle(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def tube_y(r,length,x,y,z):return cyl(r,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def rounded_yz(length,width,height,x,y,z,r):
 return cq.Workplane('YZ').rect(width,height).extrude(length).edges('|X').fillet(r).translate((x,y,z))
def wire(points,r):
 # Continuous closed ring tube avoids CSGsphere/segment tangent degeneracy at joints.
 path=np.asarray(points,dtype=float);n=20;tangent=[]
 for i,p in enumerate(path):
  d=path[min(i+1,len(path)-1)]-path[max(i-1,0)];tangent.append(d/np.linalg.norm(d))
 vertices=[];u=None
 for p,t in zip(path,tangent):
  if u is None:u=np.cross(t,[0,0,1.]);u/=np.linalg.norm(u)
  else:u=u-np.dot(u,t)*t;u/=np.linalg.norm(u)
  v=np.cross(t,u)
  for a in np.arange(n)*2*np.pi/n:vertices.append(p+r*(u*np.cos(a)+v*np.sin(a)))
 faces=[]
 for j in range(len(path)-1):
  for i in range(n):
   k=(i+1)%n;a=j*n+i;b=j*n+k;c=(j+1)*n+i;d=(j+1)*n+k;faces.extend([[a,b,d],[a,d,c]])
 vertices.extend([path[0],path[-1]]);c0=len(vertices)-2;c1=len(vertices)-1
 for i in range(n):faces.extend([[c0,(i+1)%n,i],[c1,(len(path)-1)*n+i,(len(path)-1)*n+(i+1)%n]])
 mesh=trimesh.Trimesh(vertices=np.asarray(vertices),faces=np.asarray(faces),process=True)
 if mesh.volume<0:mesh.invert()
 assert mesh.is_watertight and mesh.volume>0 and np.isfinite(mesh.face_normals).all();return mesh

def build(out):
 a=Builder(R,ID,out);H={};regs=[];P=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]])
 for n,px,mm,file in[(0,[[301,307],[895,308],[896,903],[301,902]],[[-22,22],[22,22],[22,-22],[-22,-22]],'own-front-rectified.webp'),(1,[[309,312],[880,310],[881,886],[308,888]],[[22,22],[-22,22],[-22,-22],[22,-22]],'own-back-rectified.webp')]:
  H[n]=cv2.getPerspectiveTransform(np.float32(px),np.float32(mm));im=np.array(Image.open(a.photo_path(n)).convert('RGBA'));im=cv2.warpPerspective(im,P@H[n],(1200,1200));Image.fromarray(im).save(a.out/file,lossless=True);rec=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarksPx=px,landmarkMm=mm,matrixSourceToMm=H[n].tolist(),matrixMmToPixels=P.tolist(),method='Ownindependent44mmfourholes eachface; rearprivacycomponentregionexcluded, sourcepixels not manufacturedlayout.',uncertaintyMm=1.3);regs.append(rec);a.textures.append(rec)
 def pt(n,x,y):return cv2.perspectiveTransform(np.float32([[[x,y]]]),H[n])[0,0].tolist()
 def surface(name,file,region,z,refs,back=False,role='source-visible-board-face'):
  pieces=region.buffer(-.0002);pieces=[pieces]if pieces.geom_type=='Polygon'else list(pieces.geoms);ids=[]
  for i,p in enumerate(pieces):
   if p.area<=.03:continue
   name2=name if len(pieces)==1 else name+'-'+str(i);a.surface(name2,file,p,[0,0,z],UV,refs,back=back,role=role);ids.append(name2)
  return ids
 refs=['docs','dimensions','photo-0','photo-1'];corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-18,18]for y in[-22,22]];ux=[18.5,21.04];rx=[17.6,20.14];cy=.25
 frame=box(54,54,6.6,z=-3.3,r=5).cut(box(50.1,50.1,7.0,z=-3.5,r=3.0))
 for x,y in corners:frame=frame.union(cyl(2.9,6.6,z=-3.3,x=x,y=y))
 for x,y in heads:frame=frame.union(cyl(1.85,6.6,z=-3.3,x=x,y=y))
 for x,y in corners:frame=frame.cut(cyl(1.5,8,z=-4,x=x,y=y))
 for x,y in heads:frame=frame.cut(cyl(.65,8,z=-4,x=x,y=y))
 # Own four narrow end vents, opposite own microphone cutout end.
 for x in[-5.4,-1.8,1.8,5.4]:frame=frame.cut(box(1.2,5,3.6,z=-1.8,x=x,y=-26,r=.5))
 frame=frame.cut(tube_y(1.6,6,.8,23.5,2.0)).cut(box(3.2,5,1.5,z=2.0,x=.8,y=26))
 for x in[-13.9,13.9]:frame=frame.cut(tube_y(.55,6,x,23.5,-.3))
 # Observed eightpin side recess abovefinite GPIO paper and USB-C opening.
 frame=frame.cut(box(5,21.2,3.1,z=.25,x=-26,y=5.2,r=.1)).cut(rounded_yz(5,9.6,3.3,-28.5,-14.6,1.6,1.5))
 for y in[-26,26]:
  for x in[-18,-10,10,18]:frame=frame.cut(box(1.1,4,.75,z=2.6,x=x,y=y))
 a.add('asr-thin-open-frame',frame,'shell','#989b98',refs,notes='Own6.6case,54square not13.2; observedfourvents/micU+2holes/8P/USBsidecutouts. Smallrecessdepth/fastenerbossesestimated, notmanufacturingCAD.');shell=['asr-thin-open-frame']
 file=a.photo(7,'own-asr-name-label.webp',quad=[449,613,449,703,969,703,969,613],pixels=(1120,200));a.label('case-own-asr-name',file,[28.8,4.85],[27.012,5.7,0],[0,math.pi/2,math.pi/2],['photo-7'],notes='OwnASRpaper+XlongMBus side, width+Y, actualsourcepaperonly; pose±1.3.');shell.append('case-own-asr-name')
 file=a.photo(5,'own-extgpio-label.webp',quad=[312,645,312,698,696,698,696,645],pixels=(1120,160));a.label('case-own-extgpio-label',file,[20.8,2.85],[-27.012,5.2,-1.7],[0,-math.pi/2,-math.pi/2],['photo-5'],notes='Ownmulticolor8Ppaper only, widthaxis-Y andnormal-X; not reconstructedfont, no arbitraryrailmerge.');shell.append('case-own-extgpio-label')
 pcb=rounded(50.0,50.0,3.1)
 for x,y in corners:pcb=pcb.difference(Point(x,y).buffer(1.55,resolution=24))
 for x,y in heads:pcb=pcb.difference(Point(x,y).buffer(.72,resolution=20))
 # Ownfrontphoto showsmetalMIC at boardedge cutout; it is not printed over a continuousPCB.
 pcb=pcb.difference(rectangle(-1.65,21.0,3.25,25.1))
 a.pcb('pcb-main',pcb,1.2,[0,0,3.5],'#151a17',refs,[10,2.3],[-.5,-18.5]);front=pcb.buffer(-.06);back=pcb.buffer(-.06);rear=[];ports=[]
 for i,(x,y)in enumerate(heads):
  front=front.difference(Point(x,y).buffer(2.0,resolution=24));body=cyl(1.9,.8,z=4.1,x=x,y=y).cut(cq.Workplane('XY').center(x,y).polygon(6,1.3).extrude(.55).translate((0,0,4.45)));name='front-silver-head-'+str(i);a.add(name,body,'fastener','#c4c7be',['photo-0','photo-2'],notes='Fourvisiblehexheadenvelopes; thickness/photoestimate, hiddenattachmentunknown.');shell.append(name)
  body=cyl(1.8,.65,z=-3.3,x=x,y=y).cut(cq.Workplane('XY').center(x,y).polygon(6,1.1).extrude(.5).translate((0,0,-3.4)));name='rear-visible-head-'+str(i);a.add(name,body,'fastener','#4b504a',['photo-1','photo-3']);shell.append(name)
 front=front.difference(rectangle(16.1,-19.8,23.6,20.2));surface('main-own-front','own-front-rectified.webp',front,4.11,['photo-0','dimensions'])
 a.add('upper-thirty-insulator',box(5.25,38.6,1.5,z=4.4,x=sum(ux)/2,y=cy,r=.18),'connector','#1b201d',['photo-0','photo-7'])
 for row,x in enumerate(ux):
  for i in range(15):a.add(f'upper-post-{row}-{i}',box(.58,.58,5.7,z=4.1,x=x,y=cy+17.78-i*2.54).union(box(1.8,1.35,.18,z=4.1,x=x+(-.9 if row==0 else.9),y=cy+17.78-i*2.54,r=.12)),'contact','#bcc2b8',['photo-0','photo-2','photo-7','dimensions'],notes='Own30postcount,1.5mmbar/standoff+3.9exposedheight estimate, frontPCB4.1notgrayrim3.3, actuallocalpin1/fitunknown.')
 socket=box(5.4,38.8,5.7,z=-2.8,x=sum(rx)/2,y=0,r=.2)
 for x in rx:
  for i in range(15):socket=socket.cut(box(1.03,1.03,5.3,z=-2.81,x=x,y=17.78-i*2.54,r=.07))
 a.add('rear-thirty-socket',socket,'connector','#1b211d',['photo-1'],notes='Own30realfinitewells, depth/contactsestimatedunknown, separatelyregisteredrearrows.');back=back.difference(rectangle(14.7,-20,23.3,20))
 # Eight right-angle extension pins terminate inside observed case side recess, not outside54mmcase.
 a.add('ext-eight-insulator',box(4.6,20.32,2.4,z=.15,x=-21.0,y=5.2,r=.15),'connector','#1a201c',['photo-1','photo-3','photo-5']);ports.append('ext-eight-insulator');back=back.difference(rectangle(-24.2,-5.5,-14.6,16.0))
 for i in range(8):
  y=5.2+(3.5-i)*2.54;name='ext-eight-post-'+str(i);shape=box(.58,.58,2.05,z=.85,x=-15.9,y=y).union(box(10.55,.58,.58,z=.85,x=-21.15,y=y));a.add(name,shape,'contact','#b9c1b6',['photo-1','photo-3','photo-5','schematic'],notes='Ownvisible8bentposts at2.54pitch; geometricendposesonly, no acceptedphysicalpin1/routing orGPIOpowerbehavior.');ports.append(name)
 # USB-C true hollow metallic sleeve, finite dark tongue; internalcontactmapping remainsunknown.
 usb=rounded_yz(6.4,9.2,3.2,-26.8,-14.6,1.6,1.5).cut(rounded_yz(6.3,8.3,2.45,-27.15,-14.6,1.575,1.15));a.add('usb-c-metal-sleeve',usb,'connector','#b6bdb3',['photo-1','photo-3','photo-5','schematic'],notes='OwnTypeC16Pschematics/visiblemetalprofile. Interiorcontactpositionsunresolved; no USBbus/CH340programmingimplemented.');ports.append('usb-c-metal-sleeve');a.add('usb-c-dark-tongue',rounded_yz(3.8,6.5,.65,-25.1,-14.6,1.525,.25),'connector','#202722',['photo-5'],notes='Finitevisibleblacktongue, deeprearspace/sourceprofileestimate; contacts/polarityunverified.');ports.append('usb-c-dark-tongue');back=back.difference(rectangle(-25.0,-19.4,-19.8,-9.7))
 # Actual analog microphone capsule points toward own Ucutout; unobviousinternaldiaphragmnotinvented.
 mic=tube_y(2.25,2.7,.8,21.25,1.5).cut(tube_y(.60,.8,.8,23.2,1.5));a.add('microphone-visible-capsule',mic,'component','#b5bcb2',['photo-1','photo-3','photo-6','schematic'],notes='OwnGMI4527P-2C-32db visiblemetalbody,4.5diameter/2.7depthestimated±1.3 not componentCAD; finitefrontaperture, acousticmodelabsent.');rear.append('microphone-visible-capsule');back=back.difference(rectangle(-1.9,20.8,3.4,24.7))
 # Privacy-excluded whole speaker uses blank measured envelope, never source code pixels.
 a.add('speaker-blank-black-chamber',box(20.8,12.9,4.8,z=-1.9,x=-.5,y=-18.5,r=.25),'component','#222821',['photo-1','photo-3','docs'],notes='Ownspeakerwholeenvelope measuredprivatelybeforeentirecodepanelRGBAexclusion,20.8x12.9x4.8approx±1.3; hiddenchamber/winding/solderunresolved. No originalspeakerlabel/QRpixels used.');rear.append('speaker-blank-black-chamber');a.add('speaker-blank-white-cover',box(20.4,12.6,.16,z=-2.06,x=-.5,y=-18.5,r=.2),'component','#d9ddd4',['photo-1','photo-3'],notes='Uniformblankcover ofprivacyexcludedwholepanel, no reconstructedtext/QR.');rear.append('speaker-blank-white-cover');back=back.difference(rectangle(-12,-25.1,12,-10.7))
 for name,color,points in [('speaker-visible-red-lead','#a33b2a',[[10.0,-15.5,2.1],[12.6,-12.9,1.0],[14.5,-17.5,1.2],[12.9,-22.1,2.1]]),('speaker-visible-black-lead','#292e28',[[9.9,-16.5,1.9],[13.5,-14.2,.7],[15.3,-19.0,1.2],[13.9,-22.2,2.1]])]:a.add(name,wire(points,.30),'component',color,['photo-1','photo-3'],notes='Ownvisibletwoleadcurveenvelopes, estimateddepth/routing andhiddenjointsunknown; not an electricalconnectionroute.');rear.append(name)
 back=back.difference(rectangle(9.4,-23.2,16.2,-11.6))
 for j,py in enumerate([539,673]):
  x,y=pt(1,506,py);name='uart-dip-'+str(j);body=box(5.5,6.8,2.0,z=.9,x=x,y=y,r=.15);a.add(name,body,'component','#202720',['photo-1','photo-3','schematic'],notes='Own4positionUARTswitch, visiblepose not acceptedselectedroute; simultaneouspositions not assumedvalid.');rear.append(name);region=rectangle(x-2.6,y-3.25,x+2.6,y+3.25);back=back.difference(rectangle(x-3.4,y-4.0,x+3.4,y+4.0))
  for i in range(4):
   yy=y+(1.5-i)*1.35;key=f'uart-dip-{j}-visible-actuator-{i}';a.add(key,box(1.35,.75,.45,z=.45,x=x+.25,y=yy,r=.08),'component','#b4bcb1',['photo-1'],notes='Sourcevisiblewhitetoggleenvelope; physicalONstate/electricalroute unverified.');rear.append(key);region=region.difference(rectangle(x-.65,yy-.5,x+1.0,yy+.5))
  rear+=surface(name+'-source-face','own-back-rectified.webp',region,.89,['photo-1'],True,'component')
 # ReadableCI1302 and a few actual larger packages: independent source-pixel registration, no otherSKUlayout.
 for name,px,py,pw,ph,height in [('ci1302-visible-body',692,405,110,65,1.1),('visible-eightpin-body',490,415,63,78,1.1),('visible-power-package',811,356,64,41,1.0),('ch340n-visible-body',776,778,64,82,1.1)]:
  x,y=pt(1,px,py);lo=pt(1,px-pw/2,py-ph/2);hi=pt(1,px+pw/2,py+ph/2);w=abs(lo[0]-hi[0]);h=abs(lo[1]-hi[1]);a.add(name,box(w,h,height,z=2.9-height,x=x,y=y,r=.13),'component','#293027',['photo-1','schematic'],notes='Ownvisiblepackageenvelope, pose/heightestimated±1.3, exacthiddenleads/routes unknown; not inferred fromCI1301datasheet.');rear.append(name);back=back.difference(rectangle(x-w/2-.15,y-h/2-.15,x+w/2+.15,y+h/2+.15));rear+=surface(name+'-source-face','own-back-rectified.webp',rectangle(x-w/2+.06,y-h/2+.06,x+w/2-.06,y+h/2-.06),2.89-height,['photo-1'],True,'component')
 x,y=pt(1,778,695);a.add('debug-reset-metal-base',box(4.5,3.1,.75,z=2.15,x=x,y=y,r=.15),'component','#aab2a6',['photo-1','photo-3','schematic']);rear.append('debug-reset-metal-base');a.add('debug-reset-visible-button',cyl(.95,1.1,z=1.05,x=x,y=y),'component','#a9b5a1',['photo-1','photo-3'],notes='VisibleDebugRstactuator only; sourcepowerswitchpurpose not simulated, not assumedMCUreset.');rear.append('debug-reset-visible-button');back=back.difference(rectangle(x-2.5,y-1.8,x+2.5,y+1.8))
 # Entire masked speaker polygon is removed from texture geometry, not merely hidden byalpha.
 maskcorners=[pt(1,x,y)for x,y in[(458,735),(779,735),(779,940),(458,940)]];from shapely.geometry import Polygon
 back=back.difference(Polygon(maskcorners));surface('main-own-back','own-back-rectified.webp',back,2.89,['photo-1','dimensions'],True)
 groups=[dict(id='case-inspection',parts=shell,offsetMm=[45,0,-20],sourceIds=refs,notes='Rigidbodycase/paperinspection not certifieddisassembly.'),dict(id='back-components-inspection',parts=rear,offsetMm=[0,0,-18],sourceIds=['photo-1','photo-3'],notes='Ownvisiblebodies andblankprivacycover move toshowUNKNOWN, hiddeninternalsnotreconstructed.'),dict(id='usb-extension-inspection',parts=ports,offsetMm=[0,0,-14],sourceIds=['photo-1','photo-3','photo-5'],notes='Visualinspection only; no USB/UART/GPIO/rail route or acceptedmating.')]
 write(a.out/'source-registration.json',dict(transforms=regs,caseMm=[54,54,6.6],sourceWholeMm=[54,54,13.1],upperRowsXmm=ux,upperCenterYmm=cy,rearRowsXmm=rx,poseDepthUncertaintyMm=1.3,estimatedPCBFrontZmm=4.1,estimatedPCBBackZmm=2.9,grayCaseRimZmm=3.3,sourcePrivacySpeakerRectanglePx=[458,735,779,940],privacyRegionGeometryExcluded=True,physicalMating=False))
 a.finish([54.024,54,13.1],[('front',0),('back',1),('oblique',2),('usb-gpio',5),('name',7)],groups=groups,extra=dict(manufacturerModuleDimensions=dict(width=54,height=54,depth=13.1,unit='mm',sourceId='docs'),connectorAnchors=[dict(id=n,type=t,allowConnections=False,pinOrderStatus='Localpin1/mirror/contactrole/hostfitunverified; sourcefacts only',sourceIds=s)for n,t,s in [('upper-mbus','MBUS-30P',['photo-0','photo-7']),('rear-mbus','MBUS-30P',['photo-1']),('ext-eight','HEADER-8P-2.54-RIGHT-ANGLE',['photo-1','photo-5','schematic']),('uart-dip','2X-DIP4',['photo-1','schematic']),('usb-download','USB-TYPE-C-16P',['photo-5','schematic'])]]))
 p=a.out/'model.json';m=json.loads(p.read_text());m['provenance']['reproducer']=dict(file='tools/rebuild-stack057-m147.py',sha256=sha(__file__),helperFile='tools/rebuild-stack051-k012c.py',helperSha256=sha(R/'tools/rebuild-stack051-k012c.py'),upstreamHelperFile='tools/resume-k116-common-v1.py',upstreamHelperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,hiddenPCB='UNKNOWN underprivacyexcludedblank speaker, truePCB/contacts/voicechipinternals unmodeled',physicalMating=False,guestExecution=False);m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='M147ModuleASR',packageQuantity=1,modeledQuantity=1,scope='Ownvisibleexterior/blankprivacychamber/twoleads/mic/ports; hiddeninternalsunknown')],unmodeledFunctionalDetails=['TruePCBlayers/contacts/USBmicrocontacts/speakerchamber/coil/microphonediaphragm/hiddenjoints','CI1302audio/AI/UART/GPIO/DIP/USB/power/host/guestbehavior','Factorybinaryformat/checksum/loadmap/versionandhostcorrelation'],noBehaviorImplemented=True);m['presentation']['focusTargets']=[dict(id='unknown',label='ASR PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back')];write(p,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(p);v['sourceBoundedOnly']=True;write(a.out/'verification.json',v);return dict(modelSha256=sha(p),parts=len(m['parts']),derived=len(m['derivedParts']))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Useemptyoutput';print(json.dumps(build(args.output)))
