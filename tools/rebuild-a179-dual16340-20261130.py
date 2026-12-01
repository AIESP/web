#!/usr/bin/env python3
"""Exact A179 own-source exterior. Hidden two cells and power routing remain unknown."""
import argparse,importlib.util,pathlib,json,math
import cv2,numpy as np,cadquery as cq
from PIL import Image
from shapely.geometry import Polygon,Point,box as rect
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base-dual16340-a179'
spec=importlib.util.spec_from_file_location('own_c001_builder',R/'tools/rebuild-c001-c2-bottom-20261130.py');own=importlib.util.module_from_spec(spec);spec.loader.exec_module(own)
common=own.common;box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest
assert sha(R/'tools/resume-k116-common-v1.py')=='0329c1eff5a9eae4570ee5e0bac071d4068a2b824611b2556a2a15ba18660b56'
def polygon(w,l,r):return rect(-w/2+r,-l/2+r,w/2-r,l/2-r).buffer(r,resolution=24)
def build(output):
 a=own.BottomBuilder(R,ID,output);refs=['docs','dimensions','photo-7'];topids=[];shellids=[];mouths=[];projections=[]
 def warp(n,src,dst,side=False):
  H=cv2.getPerspectiveTransform(np.float32(src),np.float32(dst));P=np.array([[20.,0,600],[0,-20.,600],[0,0,1]]);im=np.array(Image.open(a.photo_path(n)).convert('RGB'));file=f'own-photo-{n}-rectified.webp';Image.fromarray(cv2.warpPerspective(im,P@H,(1200,600 if side else 1200))).save(a.out/file,lossless=True);projections.append(dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarkPx=src,landmarkMm=dst,matrixSourceToMm=H.tolist(),matrixMmToPixels=P.tolist(),uncertainty='About±0.6mm sourceplane registration; raised pin/connector parallax not calibrated.'));return file,H
 top,H=warp(7,[[305,305],[893,305],[896,897],[306,896]],[[-22,22],[22,22],[22,-22],[-22,-22]])
 # Source body side planes are54×21mm. Actual posts protrude beyond21mm.
 front,F=warp(11,[[181,480],[1017,480],[1017,798],[181,798]],[[-27,21],[27,21],[27,0],[-27,0]],True)
 side_texture,S=warp(8,[[190,490],[1010,490],[1010,795],[190,795]],[[-27,21],[27,21],[27,0],[-27,0]],True)
 back,B=warp(9,[[185,489],[1012,489],[1012,795],[185,795]],[[-27,21],[27,21],[27,0],[-27,0]],True)
 write(a.out/'photo-projection.json',dict(transforms=projections,ownDimensionMm=[54,54,21],ownDrawingLevelsMm=[21,20.8,20],headerTopEstimateMm=26.6,allPhysicalPinAndMatingUnverified=True))
 # Full real shell volume with nine visible side access bores and four corner bores.
 shell=box(54,54,21,r=3.5).cut(box(50.8,50.8,22,z=-.1,r=2.2))
 # Source-visible rear annular flange supports the two black friction strips.
 shell=shell.union(box(54,54,1.2,r=3.5).cut(box(38.4,48.2,1.6,z=-.2,r=2.0)))
 for x in[-22,22]:
  for y in[-22,22]:shell=shell.union(cyl(3.35,21,x=x,y=y)).cut(cyl(1.5,22,z=-.2,x=x,y=y)).cut(cyl(2.9,1.1,z=-.1,x=x,y=y))
 for q in[-8,0,8]:
  shell=shell.cut(cyl(2.425,56).rotate((0,0,0),(0,1,0),90).translate((-28,q,3.8)))
  shell=shell.cut(cyl(2.425,4.5).rotate((0,0,0),(1,0,0),90).translate((q,28,3.8)))
 shell=shell.cut(box(36,6,6,z=16,y=26))
 for x in[-10,10]:shell=shell.cut(box(4.5,5,1.15,z=.7,x=x,y=-26))
 a.add('case-perimeter',shell,'shell','#343a36',['dimensions','photo-6','photo-8','photo-9','photo-10','photo-11'],notes='Own21mm hollowcase,3side×3 actual bores; cavity wall thickness and boredepth are photo estimates. No batteries or internalroutes.');shellids.append('case-perimeter')
 # Separate rear panel has threeD3.2 bores and two actual keyhole paths.
 panel=box(38.2,48,1.15,z=0,r=2)
 for y in[-17,0,17]:panel=panel.cut(cyl(1.6,1.6,z=-.2,y=y))
 for y in[-8.5,8.5]:
  key=cyl(2.6,1.6,z=-.2,y=y).union(box(3.2,3.4,1.6,z=-.2,y=y+1.5)).union(cyl(1.6,1.6,z=-.2,y=y+3.1));panel=panel.cut(key)
 # Own molded mark contours use only selected dark recess regions, never a plastic photo blanket.
 photo=np.array(Image.open(a.photo_path(6)).convert('RGB'));gray=cv2.cvtColor(photo,cv2.COLOR_RGB2GRAY);mask=np.zeros_like(gray)
 rois=[[545,869,651,935],[449,286,493,331],[706,286,750,331],[380,401,454,456],[745,401,819,456],[379,366,459,391],[741,366,821,391],[379,865,459,885],[741,865,821,885],[379,906,459,930],[741,906,821,930]]
 for x0,y0,x1,y1 in rois:mask[y0:y1,x0:x1]=np.where(gray[y0:y1,x0:x1]<105,255,0)
 Hrear=cv2.getPerspectiveTransform(np.float32([[240,240],[960,240],[960,960],[240,960]]),np.float32([[27,27],[-27,27],[-27,-27],[27,-27]]));contours,h=cv2.findContours(mask,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE);marks=[]
 if h is not None:
  ring=lambda c:np.round(cv2.perspectiveTransform(c.astype(np.float32).reshape(1,-1,2),Hrear)[0],3)
  for i,c in enumerate(contours):
   if h[0,i,3]!=-1 or cv2.contourArea(c)<5:continue
   holes=[];child=h[0,i,2]
   while child!=-1:
    if cv2.contourArea(contours[child])>=4:holes.append(ring(contours[child]))
    child=h[0,child,0]
   shape=Polygon(ring(c),holes).buffer(0).simplify(.025,preserve_topology=True).buffer(-.012,join_style=2);pieces=list(shape.geoms)if shape.geom_type=='MultiPolygon'else[shape]
   for poly in pieces:
    if poly.is_empty or poly.area<.04:continue
    assert poly.is_valid and poly.minimum_clearance>1e-5
    q=cq.Workplane('XY').polyline(list(poly.exterior.coords)[:-1]).close()
    for hole in poly.interiors:q=q.polyline(list(hole.coords)[:-1]).close()
    # A marker outside the panel is cut into the perimeter carrier instead.
    tool=q.extrude(.23).translate((0,0,-.1))
    if abs(poly.centroid.x)<18:panel=panel.cut(tool)
    else:pass
    marks.append(dict(outlineMm=list(poly.exterior.coords)[:-1],holesMm=[list(x.coords)[:-1]for x in poly.interiors],generatedContourInsetMm=.012,depthEstimateMm=.13))
 a.add('rear-removable-panel',panel,'shell','#323834',['photo-6','dimensions'],notes='Source-visible panel,3round and2keyholes, photo-estimated molded marks. Hiddenlatch/insidecell contacts unknown.');shellids.append('rear-removable-panel')
 write(a.out/'rear-mark-contours.json',dict(sourceId='photo-6',sourceSha256=sha(a.photo_path(6)),selectedRegionsPx=rois,matrixSourceToMm=Hrear.tolist(),thresholdGrayLt=105,regions=marks,nativeCadAltered=False,scope='Own estimated molded recesses, not a texture of black plastic.'))
 for x in[-22.8,22.8]:
  n='rear-black-friction-pad-'+str(x);a.add(n,box(3.8,24.8,.13,z=-.03,x=x,r=.4),'rubber','#0c1110',['photo-6'],notes='Source-visible two black strips only; pad compound/inneradhesive unknown.');shellids.append(n)
 # Visible PCB face finite, with four open mounting bores and tiny source via holes.
 pcb=polygon(49.6,49.6,2)
 for x in[-22,22]:
  for y in[-22,22]:pcb=pcb.difference(Point(x,y).buffer(1.6,resolution=24))
 for x in[-3.3,3.3]:pcb=pcb.difference(Point(x,23).buffer(.5,resolution=20))
 pcb=pcb.difference(rect(-18,24,18,28))
 a.derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#171c19',basis='image-measurement',sourceIds=['photo-7','dimensions'],geometry=dict(shape='polygon',outlineMm=list(pcb.exterior.coords)[:-1],holesMm=[list(x.coords)[:-1]for x in pcb.interiors],sizeMm=[49.6,49.6,.8],centerMm=[0,0,20.4],labelSide='back',labelSizeMm=[17,3],labelOffsetMm=[-8,-5]),notes='Only visible blackfront appearance; hiddenlayout/stackup/backface and two internalcells UNKNOWN.'));topids.append('pcb-main')
 visible=pcb.buffer(-.035).difference(rect(15.5,-19.4,24.8,19.4))
 heads=[(-18.4,22),(18.3,22),(0,-22)]
 for x,y in heads:visible=visible.difference(Point(x,y).buffer(1.8,resolution=20))
 for x,y in[(-19.5,15.5),(2.6,15.5),(-11.2,15.4),(11.2,15.4),(-11,-22),(11.3,-22)]:visible=visible.difference(Point(x,y).buffer(.9,resolution=20))
 a.surface('own-visible-black-board-print',top,visible,20.807,['photo-7','dimensions']);topids.append('own-visible-black-board-print')
 for row,x in enumerate([18.8,21.34]):
  for i in range(15):
   y=17.78-i*2.54;n=f'mbus-visible-post-{row}-{i}';a.add(n,box(.58,.58,3.2,z=23.4,x=x,y=y),'contact','#b4bcae',['photo-7','photo-8'],notes='One of30 source posts;26.6mm top estimated from own side image, not21mmcasebox.');topids.append(n);mouths.append(dict(id=n,centerMm=[x,y,26.6],normal=[0,0,1]))
 a.add('mbus-black-insulator',box(5.6,38.4,1.8,z=21.6,x=20.07,r=.2),'connector','#101611',['photo-7','photo-8']);topids.append('mbus-black-insulator')
 for side,x in [('left',16.55),('right',23.6)]:
  for i in range(15):
   n=f'mbus-visible-elbow-{side}-{i}';y=17.78-i*2.54;a.add(n,box(.95,.8,.35,z=20.81,x=x,y=y),'contact','#b6beb1',['photo-7','photo-8'],notes='Only source-visible nearboard solder/contact face; hidden tail unrouted.');topids.append(n);mouths.append(dict(id=n,centerMm=[x,y,21.16],normal=[0,0,1]))
 for i,(x,y)in enumerate(heads):
  head=cyl(1.55,.8,z=20.8,x=x,y=y).cut(cq.Workplane('XY').polyline(own.hexagon(x,y,.65)).close().extrude(.65).translate((0,0,21.05)));n='visible-board-hex-head-'+str(i);a.add(n,head,'fastener','#bcc3b5',['photo-7'],notes='Visible installed head only; screwshank/thread unmodeled.');topids.append(n)
 for i,(x,y)in enumerate([(-19.5,15.5),(2.6,15.5),(-11.2,15.4),(11.2,15.4),(-11,-22),(11.3,-22)]):
  n='source-visible-board-pad-'+str(i);a.add(n,cyl(.72,.12,z=20.8,x=x,y=y),'component','#101714'if i<2 else'#b6c0b0',['photo-7'],notes='Own visible circular surface; electrical pad/testpoint role not established.');topids.append(n)
 # Two target-specific actual mouth volumes. UARTblue is+X, GPIOblack is-X in topview.
 for label,x,color in [('uart',11,'#12a5c0'),('gpio',-11,'#111917')]:
  housing=box(9.0,5.8,5.0,z=16,x=x,y=24.8,r=.15).cut(box(6.7,4.3,2.75,z=17.25,x=x,y=26.1)).cut(box(4.4,3.6,1.0,z=20.4,x=x,y=26.7))
  n=f'{label}-grove-housing';a.add(n,housing,'connector',color,['photo-7','photo-11','docs'],notes='OwnHY2.0-4P color/keymouth estimate; physicalpin1 and mating not verified.');topids.append(n)
  for i in range(4):
   n=f'{label}-grove-visible-contact-{i}';xx=x+(i-1.5)*2;a.add(n,box(.48,1.45,.33,z=17.75,x=xx,y=26.05),'contact','#b5bbaa',['photo-11'],notes='One source-visible contact; index is geometricposition, not approved electricalpin number.');topids.append(n);mouths.append(dict(id=n,centerMm=[xx,26.775,17.915],normal=[0,1,0]))
 switch=box(6.0,4.3,3.6,z=17.4,y=24.9,r=.15).cut(box(3.7,2.6,2,z=18.3,y=26.4));a.add('switch-dark-frame',switch,'switch','#151b18',['photo-11','docs']);topids.append('switch-dark-frame');a.add('switch-visible-slider',box(2.4,1.0,1.2,z=18.8,x=-.4,y=26.5),'switch','#0b1110',['photo-11'],notes='Display-onlysourceposition, not controllable battery power state.');topids.append('switch-visible-slider')
 # Finite side paper surfaces lie on their actual planar shell faces.
 def paper(name,file,poly,center,rotation):
  a.surface(name,file,poly,0,['photo-'+str({front:11,side_texture:8,back:9}[file])]);g=a.derived[-1]['geometry'];g.update(centerMm=center,rotation=rotation,uvFromMm=[1/60,0,.5,0,1/30,0]);shellids.append(name)
 paper('side-own-name-paper',side_texture,rect(-21.2,8.6,21.2,19.6),[27.012,0,0],[math.pi/2,math.pi/2,0])
 paper('back-own-schematic-paper',back,rect(-22.3,5.2,22.3,18.4),[0,-27.012,0],[math.pi/2,0,0])
 for label,x0,x1,z0,z1 in [('uart',-16.5,-6.3,10.0,15.4),('gpio',6.3,16.5,10.0,15.4),('switch',-5.6,5.6,10.0,14.4)]:paper('front-own-'+label+'-paper',front,rect(x0,z0,x1,z1),[0,27.012,0],[-math.pi/2,0,math.pi])
 write(a.out/'connector-mouths.json',dict(visibleTargets=mouths,sideBoreDiameterMm=4.85,sideBorePitchMm=8,sideBoreCenterHeightEstimateMm=3.8,bodyCaseMm=[54,54,21],headerTopEstimateMm=26.6,cornersMm=[-22,22],allPhysicalPin1AndWiringUnverified=True))
 groups=[dict(id='case-inspection',parts=shellids,offsetMm=[-39,0,-15],sourceIds=['photo-6','photo-7','dimensions'],notes='Temporarydisplayseparation, not a verified teardown procedure.'),dict(id='board-inspection',parts=topids,offsetMm=[0,0,15],sourceIds=['photo-7'],notes='Visible board/headers/ports stayrigid; cells are not invented.')]
 anchors=[dict(id='mbus-unverified',type='M-BUS-2x15',centerMm=[20.07,0,26.6],allowConnections=False,sourceIds=['photo-7','docs'])]+[dict(id=x+'-unverified',type='HY2.0-4P',centerMm=[v,27.7,18.4],allowConnections=False,sourceIds=['docs','photo-11'])for x,v in [('uart',11),('gpio',-11)]]
 a.finish([54.012,54.712,26.63],[('front',7),('back',6),('side',11)],groups=groups,extra=dict(connectorAnchors=anchors));p=a.out/'model.json';m=json.loads(p.read_text());m['provenance']['reproducer']=dict(file='tools/rebuild-a179-dual16340-20261130.py',sha256=sha(__file__),helperFile='tools/resume-k116-common-v1.py',helperSha256=sha(R/'tools/resume-k116-common-v1.py'),ownHelperFile='tools/rebuild-c001-c2-bottom-20261130.py',ownHelperSha256=sha(R/'tools/rebuild-c001-c2-bottom-20261130.py'));m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='A179 basevisibleexterior',packageQuantity=1,modeledQuantity=1),dict(item='Included700mAh16340cells',packageQuantity=2,modeledQuantity=0,excludedAsConsumable=False)],excludedExtraConsumables=['hexkey','sixextraM3screws'],noBehaviorImplemented=True);m['presentation']['bodySizeMm']=[54,54,21];m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转查看',partId='pcb-main-unknown-back')];write(p,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(p);write(a.out/'verification.json',v);return dict(modelSha256=sha(p),parts=len(m['parts']),derived=len(m['derivedParts']),markRegions=len(marks))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir());print(json.dumps(build(args.output)))
