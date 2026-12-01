#!/usr/bin/env python3
"""Offline C001-C2 own-source exterior; no host/power or hidden-cell simulation."""
import argparse,importlib.util,json,math,pathlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,Polygon,box as rect
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base-bottom-v11-c001-c2'
spec=importlib.util.spec_from_file_location('frozen_k116',R/'tools/resume-k116-common-v1.py');common=importlib.util.module_from_spec(spec);spec.loader.exec_module(common)
assert common.digest(R/'tools/resume-k116-common-v1.py')=='0329c1eff5a9eae4570ee5e0bac071d4068a2b824611b2556a2a15ba18660b56'
box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest
class BottomBuilder(common.Builder):
 def add(self,name,geometry,role,color,source_ids,basis='image-measurement',**extra):
  assert name not in self.meshes and set(source_ids)<=self.source_ids
  m=geometry if isinstance(geometry,trimesh.Trimesh)else common.mesh(geometry);adj=m.vertex_faces[m.faces.reshape(-1)];valid=adj>=0;ix=np.maximum(adj,0);own=np.repeat(m.face_normals,3,axis=0);c=m.face_normals[ix];valid&=np.einsum('nkj,nj->nk',c,own)>math.cos(math.radians(35));normals=(c*(m.area_faces[ix]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[abs(normals)<1e-12]=0;v=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');raw=trimesh.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=True);assert raw.is_watertight and raw.volume>0,(name,'actualf32 closedpositive failure');self.checks.append(dict(name=name+' actualf32 closedpositive',closed=bool(raw.is_watertight),positive=bool(raw.volume>0),volumeMm3=float(raw.volume),**{'pass':bool(raw.is_watertight and raw.volume>0)}));self.parts.append(dict(name=name,role=role,color=color,sourceIds=source_ids,basis=basis,byteOffset=self.offset,vertexCount=len(v),boundsMm=m.bounds.tolist(),**extra));self.chunks.append(v.tobytes());self.meshes[name]=m;self.offset+=v.nbytes;return name
 def surface(self,name,file,region,z,refs,back=False):
  assert region.geom_type=='Polygon' and set(refs)<=self.source_ids
  self.derived.append(dict(id=name,kind='photo-surface',texture=file,role='source-visible-print',basis='image-measurement',sourceIds=refs,geometry=dict(shape='polygon',outlineMm=list(region.exterior.coords)[:-1],holesMm=[list(q.coords)[:-1]for q in region.interiors],centerMm=[0,0,z],uvFromMm=[1/60,0,.5,0,1/60,.5],side='back'if back else'front'),notes='Finite own printed surface, not whole-body plastic projection. Height/parallax/print edges approximate; lighting is not calibrated.'))
def rounded(w,h,r):return rect(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def hexagon(x,y,r):return [(x+r*math.cos(i*math.pi/3),y+r*math.sin(i*math.pi/3))for i in range(6)]
def build(output):
 a=BottomBuilder(R,ID,output);refs=['docs','dimensions','photo-3','photo-4'];projection=[];P=np.array([[20.,0,600],[0,-20.,600],[0,0,1]])
 # Independent44mm front mounting pitch. Rear outer edge54mm is mirrored in X.
 front_px=np.float32([[216,217],[583,217],[583,583],[216,583]]);front_mm=np.float32([[-22,22],[22,22],[22,-22],[-22,-22]])
 rear_px=np.float32([[174,177],[624,177],[624,625],[174,625]]);rear_mm=np.float32([[27,27],[-27,27],[-27,-27],[27,-27]])
 for n,px,mm in[(3,front_px,front_mm),(4,rear_px,rear_mm)]:
  H=cv2.getPerspectiveTransform(px,mm);im=np.array(Image.open(a.photo_path(n)).convert('RGB'));result=cv2.warpPerspective(im,P@H,(1200,1200));file=f'own-photo-{n}-rectified.webp';Image.fromarray(result).save(a.out/file,lossless=True);record=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.photo_path(n)),sourceLandmarkPx=px.tolist(),landmarkMm=mm.tolist(),matrixSourceToMm=H.tolist(),matrixMmToPixels=P.tolist(),outputPixels=[1200,1200],extentMm=60,uncertainty='About±0.5mm registration; raised contacts/heads have height parallax, not pin1/mating calibration.');projection.append(record);a.textures.append(record)
 write(a.out/'photo-projection.json',dict(transforms=projection,sourceNominalBodyMm=[54,54,11],sourceNominalFrameMm=5.4,modelFrameMm=5.4,pinPitchMm=2.54,allMatingAndElectricalRoutesVerified=False))
 corner=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-18.1,18.1]for y in[-22,22]];magnets=[(x,y)for x in[-16,16]for y in[-16,16]]
 shell=box(54,54,5.4,z=0,r=5).cut(box(50.6,50.6,5,z=1.2,r=3.3))
 for x,y in corner:shell=shell.union(cyl(2.8,5.4,z=0,x=x,y=y))
 for x,y in heads:shell=shell.union(cyl(2,5.4,z=0,x=x,y=y))
 for x,y in corner:shell=shell.cut(cyl(1.55,6,z=1.1 if y>0 else-.1,x=x,y=y))
 for x in[-26.2,26.2]:shell=shell.cut(box(4,39.6,2.8,z=1.45,x=x))
 for y in[-26.2,26.2]:shell=shell.cut(box(21,4,2.8,z=1.45,y=y))
 for x,y in magnets:shell=shell.cut(cyl(4.35,.4,z=-.1,x=x,y=y))
 # The two top corner paths are blind in the rear photo; no invented full bores.
 shell=shell.cut(box(2.2,3.8,.9,z=-.1,x=-10.6,y=6.4))
 # Source dark molded marking contours, not a paper photograph of black plastic.
 im=np.array(Image.open(a.photo_path(4)).convert('RGB'));gray=cv2.cvtColor(im,cv2.COLOR_RGB2GRAY);mask=np.zeros(gray.shape,dtype=np.uint8)
 for x0,y0,x1,y1 in[(325,300,468,417),(298,428,498,468)]:mask[y0:y1,x0:x1]=np.where(gray[y0:y1,x0:x1]<32,255,0).astype(np.uint8)
 contours,hierarchy=cv2.findContours(mask,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE);H=np.array(projection[1]['matrixSourceToMm']);marks=[]
 if hierarchy is not None:
  def ring(contour):return np.round(cv2.perspectiveTransform(contour.astype(np.float32).reshape(1,-1,2),H)[0],3)
  for i,c in enumerate(contours):
   if hierarchy[0,i,3]!=-1 or cv2.contourArea(c)<4:continue
   holes=[];child=hierarchy[0,i,2]
   while child!=-1:
    if cv2.contourArea(contours[child])>=3:holes.append(ring(contours[child]))
    child=hierarchy[0,child,0]
   original=Polygon(ring(c),holes).buffer(0).simplify(.025,preserve_topology=True)
   # A pixel-tangent logo hole has zero material width. Remove only generated
   # features narrower than0.02mm, far below sourcepixel/pose uncertainty.
   cleaned=original.buffer(-.01,join_style=2)
   pieces=list(cleaned.geoms)if cleaned.geom_type=='MultiPolygon'else[cleaned]
   for region in pieces:
    assert region.geom_type=='Polygon'and region.is_valid
    if region.area<.035:continue
    assert region.minimum_clearance>1e-5
    shape=cq.Workplane('XY').polyline(list(region.exterior.coords)[:-1]).close()
    for q in region.interiors:shape=shape.polyline(list(q.coords)[:-1]).close()
    shell=shell.cut(shape.extrude(.24).translate((0,0,-.1)))
    marks.append(dict(outlineMm=list(region.exterior.coords)[:-1],holesMm=[list(q.coords)[:-1]for q in region.interiors],sourceMinimumClearanceMm=float(original.minimum_clearance),generatedMinimumClearanceMm=float(region.minimum_clearance),estimatedContourInsetMm=.01,scope='Own photo-derived estimated mark only; no nativeCAD altered.'))
 write(a.out/'own-rear-mark-contours.json',dict(sourceId='photo-4',sourceSha256=sha(a.photo_path(4)),rawRegionsPx=[[325,300,468,417],[298,428,498,468]],thresholdGrayLt=32,minimumContourAreaPx=4,contourQuantizationMm=.001,quantizationScope='Own generated photo-contours only; well below sourcepixel/pose uncertainty, prevents f32 collinear slivers. No nativeCAD altered.',depthMm=.14,depthBasis='photo-visible recess approximation; physical engraving depth unknown',regions=marks))
 a.add('bottom-black-frame',shell,'shell','#202422',refs,notes='54mm/R5/5.4mm source frame; walls/cavity/marking depth are bounded estimates, no hiddencell or layout geometry.');shell_ids=['bottom-black-frame']
 for i,(x,y)in enumerate(magnets):
  name=f'rear-black-magnet-face-{i}';a.add(name,cyl(4.2,.28,z=-.005,x=x,y=y),'magnet','#101513',['photo-4'],notes='Four source-visible solid black circular faces, not empty holes; hidden magnet bulk/composition unknown.');shell_ids.append(name)
 a.add('rear-power-slider',box(1.25,1.3,.75,z=-.01,x=-10.6,y=6.1,r=.08),'switch','#080c0b',['photo-4','docs'],notes='Visible slide position only; no runtime toggle or hidden switch contact path.');shell_ids.append('rear-power-slider')
 pcb=rounded(49.6,49.6,2.4)
 for x,y in corner:pcb=pcb.difference(Point(x,y).buffer(1.65,resolution=24))
 for x,y in heads:pcb=pcb.difference(Point(x,y).buffer(.8,resolution=20))
 small=[(-7.6,19.5),(-10.8,8.7),(-19.5,6.4),(-19.5,-8.8),(-7.6,-19.5),(7.6,-19.5),(7.6,19.5)]
 for x,y in small:pcb=pcb.difference(Point(x,y).buffer(.6,resolution=20))
 a.derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#e4e4dc',basis='image-measurement',sourceIds=['photo-3','docs'],geometry=dict(sizeMm=[49.6,49.6,.8],shape='polygon',outlineMm=list(pcb.exterior.coords)[:-1],holesMm=[list(q.coords)[:-1]for q in pcb.interiors],centerMm=[0,0,5],labelSide='back',labelSizeMm=[16,3],labelOffsetMm=[0,-6]),notes='Own white visible front appearance only; true fulloutline, back face, circuits, stackup and hidden110mAh cell remain unknown.'))
 visible=pcb.buffer(-.04).difference(rect(15.2,-20.3,23.0,20.3))
 for x,y in heads:visible=visible.difference(Point(x,y).buffer(1.8,resolution=24))
 a.surface('own-front-white-board-print','own-photo-3-rectified.webp',visible,5.407,['photo-3','dimensions'])
 board_ids=['pcb-main','own-front-white-board-print'];pin_names=[]
 for row,x in enumerate([18.0,20.54]):
  for i in range(15):
   n=f'upper-mbus-post-{row}-{i}';a.add(n,box(.58,.58,3,z=8,x=x,y=17.78-i*2.54),'contact','#bdbeac',['photo-3','photo-6','dimensions'],notes='One of30 own visible posts; no physical pin1 or hostrouting closure.');board_ids.append(n);pin_names.append(n)
 a.add('upper-mbus-insulator',box(5.2,38.2,2.6,z=5.4,x=19.27,r=.25),'connector','#202522',['photo-3','photo-6']);board_ids.append('upper-mbus-insulator')
 # Separate own-photo exposed metal elbows; their pixels are excluded from the flatboard photo.
 for side,x in [('left',16.45),('right',22.08)]:
  for i in range(15):
   n=f'upper-mbus-visible-elbow-{side}-{i}';a.add(n,box(.9,.8,.3,z=5.4,x=x,y=17.78-i*2.54),'contact','#bdbeac',['photo-3'],notes='Own visible near-board metal elbow exterior; height/hidden tail/solder and electrical pin mapping estimated, not certified connectorCAD.');board_ids.append(n)
 for i,(x,y)in enumerate(heads):
  head=cyl(1.55,.7,z=5.4,x=x,y=y).cut(cq.Workplane('XY').polyline(hexagon(x,y,.64)).close().extrude(.5).translate((0,0,5.7)));n='front-visible-hex-head-'+str(i);a.add(n,head,'fastener','#bec1b7',['photo-3'],notes='Visible head only; drive/head height estimated, hidden shank/thread unknown.');board_ids.append(n)
 # Four separate photo-observed female expansion rows, each with individual voids.
 for side,count,axis,sign in[('left',15,'x',-1),('right',15,'x',1),('top',8,'y',1),('bottom',8,'y',-1)]:
  length=(count-1)*2.54+2.8;housing=box(2.8,length,3.1,z=1.5,x=sign*25.6,r=.1)if axis=='x'else box(length,2.8,3.1,z=1.5,y=sign*25.6,r=.1)
  for i in range(count):
   q=(count-1)*1.27-i*2.54
   cut=box(2.2,1.4,1.4,z=2.15,x=sign*26.1,y=q,r=.08)if axis=='x'else box(1.4,2.2,1.4,z=2.15,x=q,y=sign*26.1,r=.08);housing=housing.cut(cut)
  n=side+'-female-housing';a.add(n,housing,'connector','#111815',['photo-3','photo-5','photo-6','photo-7','photo-8','dimensions'],notes=f'Own{count} visible2.54mm row; estimated isolated wells, not a certified part or approved pin mapping.');board_ids.append(n)
  for i in range(count):
   q=(count-1)*1.27-i*2.54;n=f'{side}-female-visible-contact-{i}';g=box(.12,.95,.85,z=2.42,x=sign*25.05,y=q)if axis=='x'else box(.95,.12,.85,z=2.42,x=q,y=sign*25.05);a.add(n,g,'contact','#b5b6a7',['photo-5','photo-6','photo-7','photo-8'],notes='Source-visible recess contact face; depth/hidden spring geometry estimated.');board_ids.append(n)
 # Four finite source-colored legends, not a rear plastic/photo blanket.
 for name,reg in[('left',rect(22.6,-19.6,25.4,19.3)),('right',rect(-25.4,-19.6,-22.6,19.3)),('top',rect(-10.6,22.1,10.7,25.4)),('bottom',rect(-10.6,-25.4,10.7,-22.1))]:
  n='own-rear-'+name+'-pin-legend';a.surface(n,'own-photo-4-rectified.webp',reg,-.012,['photo-4'],back=True);shell_ids.append(n)
 groups=[dict(id='base-frame-view',parts=shell_ids,offsetMm=[-39,0,-16],sourceIds=['photo-3','photo-4','dimensions'],notes='Temporary frame/switch/magnetic-face view displacement to expose UNKNOWN carrier; not physical disassembly.'),dict(id='visible-board-view',parts=board_ids,offsetMm=[0,0,12],sourceIds=['photo-3','dimensions'],notes='Visible board/headers/heads remain rigid; hidden cell/wiring is not reconstructed.')]
 anchors=[dict(id='upper-mbus',type='M-BUS-2x15',centerMm=[19.27,0,11],allowConnections=False,sourceIds=['photo-3','dimensions'],pinOrderStatus='Core1 logical table only; physicallocalpin1/host/Grove/Qwiic mating unverified')]
 for side,count,axis,sign in[('left',15,'x',-1),('right',15,'x',1),('top',8,'y',1),('bottom',8,'y',-1)]:anchors.append(dict(id=side+'-expansion',type=f'2.54mm-{count}P',centerMm=[sign*27,0,2.85]if axis=='x'else[0,sign*27,2.85],allowConnections=False,sourceIds=['photo-3','dimensions'],pinOrderStatus='No automatic physicalpin1 or hostGPIO mapping'))
 a.finish([54,54,11.012],[('front',3),('back',4),('side',5)],groups=groups,extra=dict(connectorAnchors=anchors));p=a.out/'model.json';m=json.loads(p.read_text());m['provenance']['reproducer']=dict(file='tools/rebuild-c001-c2-bottom-20261130.py',sha256=sha(__file__),helperFile='tools/resume-k116-common-v1.py',helperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,guestExecution=False,physicalMating=False,hiddenPCB='UNKNOWN');m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='C001-C2base',packageQuantity=1,modeledQuantity=1,scope='Source-visible exterior only'),dict(item='Hidden110mAhcell',packageQuantity=1,modeledQuantity=0,excludedAsConsumable=False,reason='No own internalcell geometry/photo accepted')],noBehaviorImplemented=True);m['presentation']['bodySizeMm']=[54,54,11];m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转查看',partId='pcb-main-unknown-back')];write(p,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(p);v['sourceNominalBodyMm']=[54,54,11];v['modelInkInclusiveDepthMm']=11.012;write(a.out/'verification.json',v);return dict(modelSha256=sha(p),parts=len(m['parts']),derived=len(m['derivedParts']),markRegions=len(marks))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use an empty output';print(json.dumps(build(args.output)))
