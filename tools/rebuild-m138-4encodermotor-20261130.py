#!/usr/bin/env python3
"""Exact old M138 own-photo exterior; source version/power/kit unknowns stay explicit."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,cadquery as cq
from PIL import Image
from shapely.geometry import Point,Polygon,box as rect
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-4encodermotor-m138'
sp=importlib.util.spec_from_file_location('own_bottom',R/'tools/rebuild-c001-c2-bottom-20261130.py');own=importlib.util.module_from_spec(sp);sp.loader.exec_module(own)
common=own.common;box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest
def rounded(w,h,r):return rect(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def build(output):
 a=own.BottomBuilder(R,ID,output);shellids=[];mcugroup=[];mouths=[];projections=[];photoCarriers={};components=[]
 def add(name,g,role,color,refs,**kw):return a.add(name,g,role,color,refs,**kw)
 def warp(n,src,dst,side=False):
  H=cv2.getPerspectiveTransform(np.float32(src),np.float32(dst));P=np.array([[20.,0,600],[0,-20.,600],[0,0,1]])
  im=np.array(Image.open(a.photo_path(n)).convert('RGB'));file=f'own-photo-{n}-rectified.webp';Image.fromarray(cv2.warpPerspective(im,P@H,(1200,600 if side else 1200))).save(a.out/file,lossless=True)
  projections.append(dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarkPx=src,landmarkMm=dst,matrixSourceToMm=H.tolist(),matrixMmToPixels=P.tolist(),uncertainty='Own nominal44mm cornerpitch/54mm side and6.6mm frame reference; about±0.7mm registration, raisedpart parallax uncalibrated.'));return file
 top=warp(3,[[200,200],[600,200],[600,600],[200,600]],[[-22,22],[22,22],[22,-22],[-22,-22]])
 back=warp(4,[[207,204],[595,204],[596,597],[206,597]],[[22,22],[-22,22],[-22,-22],[22,-22]])
 name=warp(6,[[120,400],[681,400],[681,468],[120,468]],[[-27,6.6],[27,6.6],[27,0],[-27,0]],True)
 power=warp(5,[[112,401],[690,401],[690,470],[112,470]],[[-27,6.6],[27,6.6],[27,0],[-27,0]],True)
 enc12=warp(8,[[125,400],[676,400],[676,466],[125,466]],[[-27,6.6],[27,6.6],[27,0],[-27,0]],True)
 enc34=warp(7,[[124,401],[676,401],[676,466],[124,466]],[[-27,6.6],[27,6.6],[27,0],[-27,0]],True)
 write(a.out/'photo-projection.json',dict(transforms=projections,ownDrawingLevelsMm=dict(frame=6.6,pcbTop=7.6,pinTop=13.1),notSku='M138-V11',pinOrderAndPhysicalMatingVerified=False))
 # The source dimension image labels a6.6mm frame, not a generic13.2mm modulecase.
 frame=box(54,54,6.6,r=5).cut(box(50.6,50.6,7,z=-.2,r=3.3))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.union(cyl(3.0,6.6,x=x,y=y)).cut(cyl(1.55,7,z=-.2,x=x,y=y))
 for x in[-18.15,18.15]:
  for y in[-22,22]:frame=frame.union(cyl(2.1,6.6,x=x,y=y))
 # Eight separate open mouths: four4P encoder inputs and four2P motor outputs.
 for x,w in[(-13.1,5.8),(2.9,5.8),(-5.5,10.8),(10.5,10.8)]:frame=frame.cut(box(w,5,5.7,z=1,x=x,y=26.1))
 for y,w in[(3.8,5.8),(-14.4,5.8),(11.0,10.8),(-6.8,10.8)]:frame=frame.cut(box(5,w,5.7,z=1,x=-26.1,y=y))
 for x,w in[(-11.8,5.1),(-2.4,5.1),(9.2,11.7)]:frame=frame.cut(box(w,5.2,4.7,z=1.8,x=x,y=-26.1))
 add('own-6p6mm-case-frame',frame,'shell','#333c39',['dimensions','photo-1','photo-3','photo-4','photo-5','photo-7','photo-8'],notes='Own source frame6.6mm,54×54/R5 with open connector mouths and4cornerpaths; wall/boss depth and window clearances estimated, no CAD insertion clearance.');shellids.append('own-6p6mm-case-frame')
 pcb=rounded(50.6,50.6,2.8);heads=[(x,y)for x in[-18.15,18.15]for y in[-22,22]]
 for x in[-22,22]:
  for y in[-22,22]:pcb=pcb.difference(Point(x,y).buffer(1.6,resolution=24))
 for x,y in heads:pcb=pcb.difference(Point(x,y).buffer(.78,resolution=20))
 q=cq.Workplane('XY').polyline(list(pcb.exterior.coords)[:-1]).close()
 for ring in pcb.interiors:q=q.polyline(list(ring.coords)[:-1]).close()
 add('source-visible-board-carrier',q.extrude(1).translate((0,0,6.6)),'pcb','#151b18',['dimensions','photo-3','photo-4'],notes='Both actual photographed faces known only at exposed surfaces; thickness1mm is drawing7.6minus6.6. Hidden copper/underpackages remain unknown.')
 front=pcb.buffer(-.04).difference(rect(15.6,-20,23.4,20))
 motorFoot=[(-13.1,20.8,5.6,12.2),(2.9,20.8,5.6,12.2),(-20.8,3.8,12.2,5.6),(-20.8,-14.4,12.2,5.6)]
 for x,y,w,l in motorFoot:front=front.difference(rect(x-w/2-.15,y-l/2-.15,x+w/2+.15,y+l/2+.15))
 for x,y in heads:front=front.difference(Point(x,y).buffer(1.8,resolution=24))
 a.surface('own-front-printed-board',top,front,7.608,['photo-3','dimensions']);photoCarriers['own-front-printed-board']='source-visible-board-carrier'
 rear=pcb.buffer(-.04).difference(rect(15.4,-20,24,20))
 def local(g,side,center):return g.rotate((0,0,0),(0,0,1),90 if side=='left'else 0).translate((center[0],center[1],0))
 for label,side,center in [('encoder-1','top',(10.5,23.5)),('encoder-2','top',(-5.5,23.5)),('encoder-3','left',(-23.5,11)),('encoder-4','left',(-23.5,-6.8))]:
  housing=box(9.6,6.6,5.5,z=1.1,r=.12).cut(box(7.7,5.7,3.6,z=1.8,y=1.1)).cut(box(1.5,1.2,.9,z=1.0,x=-2.5,y=3.0)).cut(box(1.5,1.2,.9,z=1.0,x=2.5,y=3.0));add(label+'-own-keyed-4p-housing',local(housing,side,center),'connector','#e7e9de',['photo-4','photo-7','photo-8'],notes='Own4contact encoder socket,front keys/window approximated; A/B/GND/5V, not I2C/GrovePortA or a certifiedHY2.0part.')
  for i in range(4):
   n=label+'-contact-'+str(i);g=local(box(.48,1.3,.4,z=3.4,x=(i-1.5)*2,y=2.1),side,center);add(n,g,'contact','#b5baaa',['photo-4','photo-7','photo-8']);p=[center[0]+(i-1.5)*2,center[1]+2.75,3.6]if side=='top'else[center[0]-2.75,center[1]+(i-1.5)*2,3.6];mouths.append(dict(id=n,centerMm=p,normal=[0,1,0]if side=='top'else[-1,0,0]))
  x,y=center;rear=rear.difference(rect(x-(5.0 if side=='top'else 3.5),y-(3.5 if side=='top'else 5),x+(5.0 if side=='top'else 3.5),y+(3.5 if side=='top'else 5)))
 for label,side,center in [('motor-1','top',(2.9,20.5)),('motor-2','top',(-13.1,20.5)),('motor-3','left',(-20.5,3.8)),('motor-4','left',(-20.5,-14.4))]:
  # Actual source shows long open-roof U channels and two horizontal rails, not white cubes.
  housing=box(5.2,11.8,5.5,z=1.1,r=.08).cut(box(3.7,11.0,5.1,z=.95,y=.7));add(label+'-own-open-roof-kf2510',local(housing,side,center),'connector','#eceee3',['photo-3','photo-4','photo-7','photo-8'],notes='Own KF2510-2P longU housing,open electronics/back face with two outward horizontal rails. Wall/depth estimate, no certifiedmating pin1.')
  for i in range(2):
   n=label+'-horizontal-rail-'+str(i);add(n,local(box(.55,10.2,.48,z=3.0,x=(i-.5)*2.54,y=.15),side,center),'contact','#b7bdad',['photo-4','photo-7','photo-8']);p=[center[0]+(i-.5)*2.54,center[1]+5.25,3.24]if side=='top'else[center[0]-5.25,center[1]+(i-.5)*2.54,3.24];mouths.append(dict(id=n,centerMm=p,normal=[0,1,0]if side=='top'else[-1,0,0]))
  x,y=center;rear=rear.difference(rect(x-(2.8 if side=='top'else 6.1),y-(6.1 if side=='top'else 2.8),x+(2.8 if side=='top'else 6.1),y+(6.1 if side=='top'else 2.8)))
 # Thirty male tips above the board and the separate thirty observed lower female wells.
 add('mbus-top-black-insulator',box(5.3,38.4,2,z=7.6,x=19.4,r=.15),'connector','#101610',['photo-3','photo-6'])
 low=box(5.3,38.4,5,z=1.6,x=19.4,r=.1)
 for row,x in enumerate([18.13,20.67]):
  for i in range(15):
   y=17.78-i*2.54;low=low.cut(box(.9,.9,2.0,z=1.5,x=x,y=y));n=f'mbus-top-visible-post-{row}-{i}';add(n,box(.58,.58,3.5,z=9.6,x=x,y=y),'contact','#b8bcad',['photo-3','photo-6','dimensions']);mouths.append(dict(id=n,centerMm=[x,y,13.1],normal=[0,0,1]));n=f'mbus-lower-recess-contact-{row}-{i}';add(n,box(.65,.65,.12,z=3.26,x=x,y=y),'contact','#7d847b',['photo-4'],notes='Only source-visible deep contact face estimate; not fullspringcontact geometry.');mouths.append(dict(id=n,centerMm=[x,y,3.26],normal=[0,0,-1]))
 add('mbus-source-lower-female-wells',low,'connector','#0b120f',['photo-4'],notes='Thirty individual lower wells; depths estimated from source, no verifiedlocalpin1 or stacking.')
 for i,(x,y)in enumerate(heads):
  head=cyl(1.55,.75,z=7.6,x=x,y=y).cut(cq.Workplane('XY').polyline(own.hexagon(x,y,.65)).close().extrude(.6).translate((0,0,7.9)));add('source-visible-hex-head-'+str(i),head,'fastener','#b8bcb0',['photo-3'],notes='Visible installedhead only; hidden shank/thread unknown.')
 # Below-board electronic outlines and visible lead rows follow this exact old photograph.
 def chip(label,x,y,w,l,h,pins=0,side='x',mcu=False):
  z=6.6-h;n=label+'-body';add(n,box(w,l,h,z=z,x=x,y=y,r=.08),'component','#151c19',['photo-4','schematic'],notes='Only ownsource exterior footprint/height estimate; die/copper/route and measured package dimensions not certified.');components.append(dict(id=n,bounds=[x-w/2,y-l/2,x+w/2,y+l/2],faceZ=z));ids=[n]
  if pins:
   for edge in[-1,1]:
    for i in range(pins//2):
     q=(i-(pins//2-1)/2)*(.5 if mcu else 1.27);n=label+f'-lead-{edge}-{i}';g=box(.8,.23,.22,z=6.08,x=x+edge*(w/2+.32),y=y+q)if side=='x'else box(.23,.8,.22,z=6.08,x=x+q,y=y+edge*(l/2+.32));add(n,g,'contact','#a6ad9d',['photo-4']);ids.append(n)
  rearRegion=rect(x-w/2-.9,y-l/2-.9,x+w/2+.9,y+l/2+.9)
  if mcu:mcugroup.extend(ids)
  return rearRegion,ids
 # MCU sourcefootprint7×7 estimate with48 individual exposed leads.
 mcuX,mcuY=6.6,5.3;region,ids=chip('stm32-own-visible-package',mcuX,mcuY,7.0,7.0,1.3,pins=24,mcu=True);rear=rear.difference(region)
 for edge in[-1,1]:
  for i in range(12):
   n=f'stm32-own-visible-package-orthogonal-lead-{edge}-{i}';add(n,box(.23,.8,.22,z=6.08,x=mcuX+(i-5.5)*.5,y=mcuY+edge*3.82),'contact','#a6ad9d',['photo-4']);mcugroup.append(n)
 for label,x,y in [('bl5617-1',9.0,13.7),('bl5617-2',-5.4,11.8),('bl5617-3',-5.0,5.2),('bl5617-4',-5.5,-14.0),('dcdc-visible-1',1.0,-12.4),('dcdc-visible-2',9.1,-9.6)]:
  reg,_=chip(label,x,y,3.8,4.8,1.15,pins=8);rear=rear.difference(reg)
 for label,x,y,w,l,h,color in [('inductor-100',-11.2,-1.7,5,5,2.2,'#727c70'),('inductor-lower-left',12.8,-7.5,2.4,3.0,1.8,'#777f73'),('metal-block-1',-1.9,-20.4,7.4,3.8,2.1,'#aeb4a8'),('metal-block-2',-10.1,-20.4,7.4,3.8,2.1,'#aeb4a8')]:
  n=label+'-body';add(n,box(w,l,h,z=6.6-h,x=x,y=y,r=.16),'component',color,['photo-4']);components.append(dict(id=n,bounds=[x-w/2,y-l/2,x+w/2,y+l/2],faceZ=6.6-h));rear=rear.difference(rect(x-w/2-.2,y-l/2-.2,x+w/2+.2,y+l/2+.2))
 # Yellow source XT30 outerprofile and two actual independently modeled contacts.
 yellow=cq.Workplane('XZ').polyline([(-5.5,0),(5.5,0),(5.5,3.8),(4.4,5),(-5.5,5)]).close().extrude(5.2).translate((9.2,-22,1.1)).cut(box(9.3,4.5,3.5,z=1.8,x=9.2,y=-25.35));add('xt30-own-yellow-housing',yellow,'connector','#e4b915',['photo-4','photo-5','docs'],notes='Own6–12V input exterior keyedprofile/pocket, not a certifiedXT30 mechanical model or wired power path.')
 for i in range(2):
  x=9.2+(i-.5)*5.0;n='xt30-source-contact-'+str(i);g=cyl(.82,2.65).rotate((0,0,0),(1,0,0),90).translate((x,-23.25,3.52));add(n,g,'contact','#c9b65a',['photo-5','photo-4']);mouths.append(dict(id=n,centerMm=[x,-25.9,3.52],normal=[0,-1,0]));rear=rear.difference(rect(x-1.1,-25.4,x+1.1,-12.3));add('xt30-source-upper-visible-tail-'+str(i),box(.65,8.8,.6,z=5.4,x=x,y=-17.5),'contact','#c6b65d',['photo-4'],notes='Only source-visible uppermetal segment; powerroute/underPCB solder unmodeled.')
 rear=rear.difference(rect(3.2,-25.4,15.4,-21.8))
 for label,x in [('on-off',-11.8),('vin-5v',-2.4)]:
  frame=box(4.6,3,2.6,z=2.8,x=x,y=-25.5,r=.1).cut(box(3.3,2,1.8,z=3.2,x=x,y=-26.4));add(label+'-source-switch-frame',frame,'switch','#111a14',['photo-4','photo-5']);add(label+'-source-slider',box(1.8,1.2,1.5,z=3.35,x=x-.45,y=-26.3,r=.08),'switch','#0a100c',['photo-5'],notes='Display-only observedsliderposition; no runtime power/electrical selection.')
 # Exposed rear PCB is finite; raisedpackages/connectors are excluded, not flattened into the board.
 for x,y in heads:rear=rear.difference(Point(x,y).buffer(1.8,resolution=20))
 rearRegions=list(rear.geoms)if rear.geom_type=='MultiPolygon'else[rear]
 for i,region in enumerate(rearRegions):
  n='own-rear-exposed-board-'+str(i);a.surface(n,back,region,6.592,['photo-4','dimensions'],back=True);photoCarriers[n]='source-visible-board-carrier'
 write(a.out/'rear-surface-regions.json',dict(regionCount=len(rearRegions),allAreasMm2=[q.area for q in rearRegions],omittedRegions=0,scope='All disconnected exposedPCB regions retained as separate finite plates.'))
 for c in components:
  x0,y0,x1,y1=c['bounds'];n=c['id']+'-own-source-face';a.surface(n,back,rect(x0+.07,y0+.07,x1-.07,y1-.07),c['faceZ']-.008,['photo-4'],back=True);photoCarriers[n]=c['id']
  if c['id']=='stm32-own-visible-package-body':mcugroup.append(n)
 # UNKNOWN is only under the observedMCU, rather than over either known PCB exterior.
 a.derived.append(dict(id='pcb-under-mcu',kind='pcb-placeholder',color='#283b30',basis='unknown',sourceIds=['photo-4','schematic'],geometry=dict(sizeMm=[6.8,6.8,.02],centerMm=[mcuX,mcuY,6.585],labelSide='back',labelSizeMm=[6.3,1.5]),notes='Local hidden under-package copper/stackup UNKNOWN carrier only. Both source-photographed boardfaces otherwise retain own visible appearance.'))
 def paper(n,file,reg,center,rotation,source):
  a.surface(n,file,reg,0,[source]);a.derived[-1]['geometry'].update(centerMm=center,rotation=rotation,uvFromMm=[1/60,0,.5,0,1/30,0]);shellids.append(n);photoCarriers[n]='own-6p6mm-case-frame'
 paper('own-name-paper-positive-x',name,rect(-7.3,1.4,18.5,5.8),[27.008,0,0],[math.pi/2,math.pi/2,0],'photo-6')
 for lab,x0,x1 in [('on-off',-15,-8.6),('vin-5v',-5.7,.7)]:paper('own-power-'+lab+'-paper',power,rect(x0,.15,x1,1.65),[0,-27.008,0],[math.pi/2,0,0],'photo-5')
 paper('own-power-range-paper',power,rect(15.16,1.3,20.8,6.1),[0,-27.008,0],[math.pi/2,0,0],'photo-5')
 for lab,x0,x1 in [('1',-21.95,-17.2),('2',17.1,21.95)]:paper('own-encoder-'+lab+'-side-paper',enc12,rect(x0,2.1,x1,6.3),[0,27.008,0],[-math.pi/2,0,math.pi],'photo-8')
 for lab,x0,x1 in [('3',-21.95,-17.2),('4',17.6,21.95)]:paper('own-encoder-'+lab+'-side-paper',enc34,rect(x0,2.1,x1,6.3),[-27.008,0,0],[math.pi/2,-math.pi/2,0],'photo-7')
 write(a.out/'connector-mouths.json',dict(visibleTargets=mouths,exactSku='M138',encoderSocketCount=4,motorSocketCount=4,notCombinedV11SixPinPorts=True,cornerHoleCenters=[[-22,-22],[-22,22],[22,-22],[22,22]],photoCarriers=photoCarriers,physicalPin1AndMatingVerified=False))
 groups=[dict(id='own-frame-inspection',parts=shellids,offsetMm=[-40,0,-12],sourceIds=['dimensions','photo-3','photo-4'],notes='Diagnostic separation only, not verifiedteardown.'),dict(id='own-mcu-hidden-face-inspection',parts=mcugroup,offsetMm=[21,14,-14],sourceIds=['photo-4','schematic'],notes='ObservedMCUbody/48leads/sourceface move asrigidgroup to expose local underpackageUNKNOWN. Actual package desoldering/process not simulated.')]
 anchors=[dict(id='mbus-unverified',type='M-BUS-2x15',centerMm=[19.4,0,13.1],allowConnections=False,sourceIds=['docs','photo-3'])]+[dict(id='encoder-'+str(i)+'-unverified',type='HY2.0-4P-encoder',centerMm=[x,y,3.6],allowConnections=False,sourceIds=['docs','photo-4'],notes='EncoderAB/GND/5V, notI2C/Qwiic')for i,(x,y)in enumerate([(10.5,26.8),(-5.5,26.8),(-26.8,11),(-26.8,-6.8)],1)]+[dict(id='motor-'+str(i)+'-unverified',type='KF2510-2P',centerMm=[x,y,3.24],allowConnections=False,sourceIds=['docs','photo-4'])for i,(x,y)in enumerate([(2.9,26.4),(-13.1,26.4),(-26.4,3.8),(-26.4,-14.4)],1)]+[dict(id='external-power-unverified',type='XT30',centerMm=[9.2,-27.2,3.52],allowConnections=False,sourceIds=['docs','photo-5'])]
 a.finish([54.016,54.208,13.1],[('front',3),('back',4),('side',5)],groups=groups,extra=dict(connectorAnchors=anchors));p=a.out/'model.json';m=json.loads(p.read_text());m['provenance']['reproducer']=dict(file='tools/rebuild-m138-4encodermotor-20261130.py',sha256=sha(__file__),helperFile='tools/resume-k116-common-v1.py',helperSha256=sha(R/'tools/resume-k116-common-v1.py'),ownHelperFile='tools/rebuild-c001-c2-bottom-20261130.py',ownHelperSha256=sha(R/'tools/rebuild-c001-c2-bottom-20261130.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,exactSku='M138',notSku='M138-V11',sourceBoundedOnly=True,guestExecution=False,physicalMating=False,hiddenPCB='Underpackages/copperstackup UNKNOWN');m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='M138 source-visiblebase',packageQuantity=1,modeledQuantity=1),dict(item='DC5521femaleToXT30femaleadaptercable',packageQuantity=1,modeledQuantity=0,excludedAsConsumable=False),dict(item='KF2510-2P100mmpigtails',packageQuantity=4,modeledQuantity=0,excludedAsConsumable=False)],noBehaviorImplemented=True);m['presentation']['bodySizeMm']=[54,54,13.1];m['presentation']['focusTargets']=[dict(id='unknown',label='MCU下方PCB UNKNOWN · 展开翻转查看',partId='pcb-under-mcu-unknown-back')];write(p,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(p);write(a.out/'verification.json',v);return dict(modelSha256=sha(p),parts=len(m['parts']),derived=len(m['derivedParts']),contacts=len(mouths))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir());print(json.dumps(build(args.output)))
