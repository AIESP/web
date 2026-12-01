#!/usr/bin/env python3
"""K116 complete native bottom plus own-source bounded derived enclosure/board.

No network, no native scaling/remeshing/droppedtriangle, no borrowed modulebody.
The sourcegrayfilled annulus is kept uncut; two raisedblackheads are not holes.
"""
import argparse,copy,importlib.util,json,math,shutil,struct
from pathlib import Path
import cadquery as cq
import cv2,numpy as np,trimesh
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1];ID='m5stack-base-ac-power-k116';PACKET=ROOT/'docs/platform/research/accessory-resume-original042/K116'
spec=importlib.util.spec_from_file_location('k116common',Path(__file__).with_name('resume-k116-common-v1.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c);box=c.box;cyl=c.cylinder
def source_u_cutouts(path):
 image=np.asarray(Image.open(path).convert('RGB'));assert tuple(image.shape[:2])==(800,800);crop=image[341:436,476:551];mask=np.uint8(cv2.cvtColor(crop,cv2.COLOR_RGB2GRAY)<70)*255;contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);cuts=[];records=[]
 for contour in contours:
  if cv2.contourArea(contour)<50:continue
  pixels=cv2.approxPolyDP(contour,.45,True).reshape(-1,2);yz=[[-(float(x)+476-400)/(496/54),26.1 if y==0 else 26-(float(y)+341-339)/(232/26)]for x,y in pixels];cuts.append(cq.Workplane('YZ').polyline(yz).close().extrude(3).translate((-28.5,0,0)));records.append(dict(sourceCropContourPx=pixels.tolist(),worldYZMm=yz))
 assert len(cuts)==4,('OwnU-source darkregions changed',len(cuts));return cuts,records
def prepare():
 out=ROOT/'web/platform/assets'/ID;out.mkdir(parents=True,exist_ok=True);manifest=json.load(open(PACKET/'source-manifest.json'));aliases={'docs-original':'docs','image-6':'dimensions','current-k116-native':'manufacturer-cad',**{'image-'+str(n):'photo-'+str(n)for n in[0,1,3,4,5]}};sources=[]
 for raw in manifest['originalHttpAcquisitions']:
  s=copy.deepcopy(raw);s['originalAcquisitionId']=s['id'];s['id']=aliases.get(s['id'],s['id']);sources.append(s)
 retained=[]
 for p in sorted(PACKET.iterdir()):
  if not p.is_file()or p.name in['source-hole-review.png','negative-threshold-seed.json']:continue
  shutil.copyfile(p,out/p.name);retained.append(dict(id=p.stem.replace('_','-'),file=p.name,sha256=c.digest(p)))
 generators=[Path(__file__),ROOT/'tools/resume-k116-common-v1.py',ROOT/'tools/resume-k116-measure.py',ROOT/'tools/resume-k116-source.py'];measure=json.load(open(PACKET/'measurements.json'));audit=json.load(open(PACKET/'native-geometry-audit.json'))
 _,u_records=source_u_cutouts(PACKET/'reference-photo-3.webp')
 plan=dict(schemaVersion='1',id=ID,sku='K116',sourceProposal='042',status='fresh-reviewed-source-approximation',sourceTransform=audit['sourceTransform'],nativeComponents=[0],retainedSources=retained,generators=[dict(file=str(p.relative_to(ROOT)),sha256=c.digest(p))for p in generators],provenance=dict(sources=sources,license='Complete rootMIT license retained for officialmanufacturerCAD geometry; photography/docs remain originalcopyright, no extraopenphoto licenseverified.',manufacturerCadAudit=audit),freshMeasurement=measure,sourceDimensionScopes=dict(articleMm=[56,54,33],drawingBodyMm=[54,54,26],drawingFullHeightMm=32.5,nativeBottomMm=[54,54,27],computedPreviewMm=[55.8,54,32.5],inletProjectionMm=1.8,scope='Preserve native54x54x27 fullgeometry. Derivedinlet projection1.8mm is ownphoto/drawing estimate, not an official56body dimension. 33vs32.5mm height conflict retained; no native scaling.'),recipe=dict(board=dict(outlineMm=[50,50],chamferMm=2.0,bottomZMm=26,thicknessMm=1,colour='Own sourcewhitefront/visiblegreenedge; concealedreverse neutralunknown'),mbus=dict(centerXMm=measure['mbus']['worldCenterMm'][0],centerYMm=0,pitchMm=2.54,insulatorMm=[5.08,38.1,2.2],pinSquareMm=.64,pinTopZMm=32.5,poseUncertaintyMm=.3,profileUncertaintyMm=.7),panels=dict(outerFaceMm=27,spanMm=37,heightMm=24,bottomZMm=2,thicknessMm=1.2,profileUncertaintyMm=.8),inlet=dict(faceXMm=-28.8,centerYMm=4.2,flangeSpanYMm=23.8,flangeBottomZMm=7,flangeHeightMm=18.5,recessCentersYMm=[0,8.4],contactCenterZMm=17.3,recessRadiusMm=4.7,contactRadiusMm=1.0,contactTipXMm=-27.3,hiddenDepthUncertaintyMm=1.5)),interfaceReview=dict(allowConnections=False,localPin1='unknown',mating='unknown',electrical=dict(input='AC100-230V',outputs=['5V1A','12V0.3A'],busPinTable='Exactsource rows retained;3V3/BAT labels do not establish charging/source arbitration.',sourceIds=['docs'])),limitations=['有限主体外观；内部 AC/DC 转换器和真实 PCB 布局/层叠未建模，UNKNOWN，非完整机电 CAD。','AC 输入/5V/12V 为厂家资料，没有客体供电、保护、隔离、热或真实电气安全验证。','每端口局部 pin1/键槽/插深/插合未知，禁止显示已连接线缆；不是 Grove/Qwiic 接口。','厂家正文56×54×33mm、图纸54mm本体/32.5mm全高、原厂底壳54×54×27mm范围不同，保留差异、不缩放原CAD。','侧板、PCB厚度、端口深度/轮廓、SMT脚及固定头为本型号照片有界估计，不是1:1或物理插合。','源灰芯圆环开闭未知，不切成贯通孔；两个黑色凸头是静态外观，不能当作孔或按键。'],sourceULatch=dict(sourceId='photo-3',sourceCropXYXY=[476,341,551,436],darkThreshold=70,sourceRegionCount=4,pixelToPanelYZ='Y=-(px-400)/(496/54), Z=26-(py-339)/(232/26); topedge-connectedslots extended to26.1mm fromuncroppedsource continuity',profileUncertaintyMm=.6,contours=u_records,scope='Own visible static4slitregions/centralgraytongue, no input/flex/keying or truehiddenretainer inference.'),modelCompleteness=dict(status='partial',fullIncludedProductModeled=False,reason='EntireofficialbottomCAD retained; own-source exterior/carrier/visibleconnectors supplemented, hiddenACDCconverter/layout/components unknown.'))
 c.write(out/'model-plan.json',plan);print('K116 prepared',len(retained),'retainedinputs')
def add(b,name,g,role='component',color='#333b33',refs=None,**kw):return b.add(name,g,role,color,refs or['photo-0','photo-5'],'exact-target drawing/photo bounded reconstruction',**kw)
def axis_x(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def paper_mask(im,a,d):d.rectangle((0,0,im.width,im.height),fill=0);d.rounded_rectangle((2,2,im.width-3,im.height-3),radius=5,fill=255)
def board_print(b,measure):
 im=np.asarray(Image.open(b.photo_path(5)).convert('RGB'));h=np.array(measure['calibration']['sourcePixelToWorldHomography']);world=np.float32([[-25,25],[25,25],[25,-25],[-25,-25]]);pix=np.float32([[0,0],[639,0],[639,639],[0,639]]);out_to_world=cv2.getPerspectiveTransform(pix,world);to_src=np.linalg.inv(h) @ out_to_world;warped=cv2.warpPerspective(im,np.linalg.inv(to_src),(640,640),flags=cv2.INTER_CUBIC,borderValue=(255,255,255));alpha=Image.fromarray(np.uint8(cv2.cvtColor(warped,cv2.COLOR_RGB2GRAY)<175)*255);d=ImageDraw.Draw(alpha)
 def point(x,y):return((x+25)/50*639,(25-y)/50*639)
 def circle(x,y,r):u,v=point(x,y);rr=r/50*639;d.ellipse((u-rr,v-rr,u+rr,v+rr),fill=0)
 for hole in measure['holes']:circle(*hole['centerMm'],hole['radiusMm']+.14)
 for x in[-22,22]:
  for y in[-22,22]:circle(x,y,2)
 for x in[-18,18]:
  for y in[-22,22]:circle(x,y,2.3)
 for xy in measure['raisedBlackFeatures']['worldCentersMm']:circle(*xy,2.3)
 x0,y0=point(15.0,21);x1,y1=point(23.0,-21);d.rectangle((x0,y0,x1,y1),fill=0);d.rectangle((0,0,639,639),outline=0,width=3);out=Image.fromarray(warped).convert('RGBA');out.putalpha(alpha);file='pcb-own-source-print.webp';out.save(b.out/file,lossless=True);b.textures.append(dict(file=file,sourceId='photo-5',outputPixelToSourceHomography=to_src.tolist(),sourceBorePixels=measure['calibration']['sourceBoresPx'],worldBoresMm=measure['calibration']['worldBoresMm'],outputPixels=[640,640],alphaMethod='Own darkink/annuli only L<175; physicalcuts, raisedSMT/header/fixedheads masked; one opening-unconfirmedgraycore retained onsolidface. No raisedpackage/PCBphoto-background baked as geometry.',method='Own44mm outerhole calibration, no raisedhead/tip datum. Optics/color uncalibrated.'));b.project('pcb-own-white-front',file,[-25,-25,25,25],27)
def build(output):
 source=ROOT/'web/platform/assets'/ID;plan=json.load(open(source/'model-plan.json'))
 for p in plan['generators']:assert c.digest(ROOT/p['file'])==p['sha256'],p['file']
 b=c.Builder(ROOT,ID,output);measure=plan['freshMeasurement'];r=plan['recipe'];case=[];pcb=[]
 # Keep every original native triangle and coordinate in original order.
 raw=(source/'source-bottom-geometry.stl').read_bytes();n=struct.unpack_from('<I',raw,80)[0];data=np.array([q[:12]for q in struct.iter_unpack('<12fH',raw[84:])]);vertices=data[:,3:].reshape(-1,3);faces=np.arange(n*3).reshape(-1,3);native=trimesh.Trimesh(vertices,faces,face_normals=data[:,:3],process=False);name=b.add('manufacturer-native-bottom-complete',native,'shell','#a2a69b',['manufacturer-cad'],'manufacturer-cad',sourceComponent=0,sourceTriangleCount=n,notes='Entire15450native triangles retained with identitymatrix. Bottomfloor/cornerposts/retainers only, not wholeproductshell.');case.append(name);export=np.frombuffer(b.chunks[-1],dtype='<f4').reshape(-1,6)[:,:3];error=float(np.abs(export-vertices).max());assert error==0;b.checks.append(dict(name='Every originalnative trianglevertex exactfloat32 retention',triangles=n,maxErrorMm=error,sourceCoordinatesPreserved=True,**{'pass':True}))
 # Four own photo/drawing panel inserts, distinctfromnativeCAD.
 for axis,sgn in [('x',-1),('x',1),('y',-1),('y',1)]:
  g=box(1.2,37,24,2,0,sgn*26.4)if axis=='x'else box(37,1.2,24,2,sgn*26.4)
  if axis=='x'and sgn==-1:
   g=g.cut(box(3,22.8,18.8,6.9,4.2,-27));slits,_=source_u_cutouts(source/'reference-photo-3.webp')
   for slit in slits:g=g.cut(slit)
  case.append(add(b,'derived-panel-'+axis+str(sgn),g,'shell','#9c9f94',['photo-0','photo-1','photo-3','photo-4','dimensions'],notes='Own flat insertpanel only; thickness1.2/hiddenclip/profile estimate. Nativefloor/bevel not reprofiled to fit paper.'))
 # Photo-bounded white carrier; hiddenreverse/layout/layers stayUNKNOWN.
 outline=[[-23,-25],[23,-25],[25,-23],[25,23],[23,25],[-23,25],[-25,23],[-25,-23]];board=cq.Workplane('XY').polyline(outline).close().extrude(1).translate((0,0,26))
 for h in measure['holes']:board=board.cut(cyl(h['radiusMm'],1.2,25.9,*h['centerMm']))
 for x in[-22,22]:
  for y in[-22,22]:board=board.cut(cyl(1.55,1.2,25.9,x,y))
 for x in[-18,18]:
  for y in[-22,22]:board=board.cut(cyl(.95,1.2,25.9,x,y))
 full=c.mesh(board);up=full.face_normals[:,2]>.95;pcb.append(add(b,'pcb-partial-unknown',full.submesh([np.flatnonzero(~up)],append=True,repair=False),'pcb','#3d5343',['photo-5'],notes='Own estimated50x50x1 carrier with163source-supportedinnercuts/4outerbores. Concealedreverse neutralUNKNOWN; exactoutline/layers/layout unknown. Onebrightannularcore leftsolid, no guessedvoid.'));pcb.append(add(b,'pcb-own-white-front',full.submesh([np.flatnonzero(up)],append=True,repair=False),'pcb','#e3e2d5',['photo-5'],notes='Original+Z carriertriangles given ownphoto whiteappearance, not paper/newlayer.'));board_print(b,measure)
 metal=dict(metalness=.8,roughness=.3);x=r['mbus']['centerXMm'];pcb.append(add(b,'mbus-own-insulator',box(5.08,38.1,2.2,27,0,x),'connector','#242a23',notes='OwnPCB-footcenter19.0044mm, source30contactshape. Pitch/profile/depth explicitestimates, localpin1/matingunverified.'))
 for row,xx in enumerate([x-1.27,x+1.27]):
  feet=[]
  for col in range(15):
   y=(col-7)*2.54;pcb.append(add(b,f'mbus-pin-{row}-{col}',box(.64,.64,5.5,27,y,xx),'contact','#b5b7a9',material=metal));feet.append(c.mesh(box(1.5,1.3,.14,27,y,x+(-3.3 if row==0 else 3.3))))
  pcb.append(add(b,'mbus-own-smt-feet-'+str(row),trimesh.util.concatenate(feet),'contact','#aeb5a8',material=metal,sourceVisibleComponentCount=15,notes='15independent sourcevisiblePCB-level feet perrow; discreteislands retained. No genericsharedheaderdatum or flattexturefeet.'))
 for x in[-18,18]:
  for y in[-22,22]:
   head=cyl(1.7,.9,27,x,y).cut(cq.Workplane('XY').polygon(6,1.6).extrude(.45).translate((x,y,27.5)));pcb.append(add(b,f'fitted-silver-head-{x}-{y}',head,'fastener','#b8bcad',material=metal,notes='One of4observedfittedheads; hiddenlength/thread/shaftunknown.'))
 for i,(x,y)in enumerate(measure['raisedBlackFeatures']['worldCentersMm']):
  head=cyl(1.55,.95,27,x,y).cut(box(2.3,.55,.4,27.65,y,x));pcb.append(add(b,'observed-raised-black-head-'+str(i),head,'fastener','#20291f',notes='Ownsource0/4/5 provesraisedhead, not throughhole/input. Hiddenretainer/stem typeunknown.'))
 pcb.append(b.annotation('pcb-unknown-back',[15,3],[0,-10,26],[0,math.pi,0]))
 # Source AC-018E frontbody/recess with two independent actual contacts.
 inlet=box(5.8,23.8,18.5,7,4.2,-25.9)
 for yy in[0,8.4]:inlet=inlet.cut(axis_x(4.7,5.1,-28.95,yy,17.3))
 case.append(add(b,'ac018e-observed-hollow-body',inlet,'connector','#252b22',['docs','photo-0','photo-3'],notes='Own observedrectangularflange/twooverlappingcircularrecesses; hidden5.8depth/1.8projection boundedestimates. No certifiedexactpartCAD or insertion.'))
 for i,yy in enumerate([0,8.4]):case.append(add(b,'ac018e-contact-'+str(i),axis_x(1.0,3.6,-27.3,yy,17.3),'contact','#b8b9ab',['photo-3'],material=metal,notes='Two sourcevisible maleends inside recess, not outsidecasepowercables. No connectedanchor/electricalsimulation.'))
 for label,n,crop,size,center,rotation in [('ac-power-real-paper',1,[241,355,553,527],[33,18.2],[27,0,13.8],[math.pi/2,math.pi/2,0]),('danger-real-paper',4,[285,354,519,529],[25,18.7],[0,-27,13.7],[math.pi/2,0,0]),('ac-input-real-paper',3,[255,509,466,554],[23,4.9],[-27,4.2,4.55],[math.pi/2,-math.pi/2,0])]:
  f=b.photo(n,label+'.webp',crop,mask=paper_mask);case.append(b.label(label,f,size,center,rotation,['photo-'+str(n)],notes='Only realpaper unchangedsourceRGB on existingderivedflatpanel, no white-background/plastic/nativebevel projected as paper. Pose/profile/photooptics approximate.'))
 groups=[dict(id='native-case-panels-inlet',parts=case,offsetMm=[0,0,-18],sourceIds=['manufacturer-cad','photo-0'],notes='Complete nativefloor and ownfixedpanels/inlet/labels remainrigid, viewingseparation only; hiddenwiringomitted.'),dict(id='carrier-header-fixed-heads',parts=pcb,offsetMm=[0,0,22],sourceIds=['photo-0','photo-5'],notes='Whitecarrier/30pins/30feet/observedfixedheads rigid. Actuallayout/stackup/hiddenconverter unknown; not realdisassembly.')]
 omitted=[dict(id='hidden-acdc-converter-layout',kind='functional-internal-component',functional=True,excludedAsConsumable=False,sourceIds=['docs'],reason='True converterPCB/population/transformer/wiring/thermal/isolationgeometry unavailable; omitted rather than invented. MaincarrierUNKNOWN retained.')]
 b.finish([55.8,54,32.5],[('top',5),('oblique',0),('power-side',1),('inlet',3),('warning-side',4)],groups,omitted,extra=dict(status='visual-only',completeness=plan['modelCompleteness'],sourceProposal='042'))
 m=json.load(open(b.out/'model.json'));m['dimensions']=dict(width=55.8,height=54,depth=32.5,unit='mm',basis='computed ownCAD+photo-boundedinlet overallpreview, not officialdimensions',officialSourceId=None);c.write(b.out/'model.json',m);v=json.load(open(b.out/'verification.json'));v['modelSha256']=c.digest(b.out/'model.json');c.write(b.out/'verification.json',v);return ID
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['prepare','build']);p.add_argument('--output',type=Path);a=p.parse_args()
 if a.action=='prepare':prepare()
 else:assert a.output,'explicitoutputrequired';print(build(a.output))
