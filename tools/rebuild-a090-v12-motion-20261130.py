#!/usr/bin/env python3
"""Exact A090-V12 exterior and included18350, no hiddencontroller/guestpower."""
import argparse,json,math,pathlib,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as polygon_box
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-motion-v12-a090-v12'
class MotionAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);adj=m.vertex_faces[m.faces.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);valid&=np.einsum('nkj,nj->nk',fn[idx],own)>math.cos(math.radians(35));normals=(fn[idx]*(m.area_faces[idx]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[np.abs(normals)<1e-12]=0;values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=[values[:,:3].min(axis=0).astype(float).tolist(),values[:,:3].max(axis=0).astype(float).tolist()],**extra));self.offset+=values.nbytes;return m,values
def contour(r):return list(r.exterior.coords)[:-1],[list(h.coords)[:-1]for h in r.interiors]
def tubeY(r,length,x,y,z):return cyl(r,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=MotionAsset(ID,output);shell='#656762';refs=['official-docs','dimensions','photo-0','photo-7'];top=.05
 rear=box(24,72,5.15,z=-10.35,r=3).cut(box(21.3,69.3,4.4,z=-9.5,r=1.7));front=box(24,72,5.25,z=-5.2,r=3).cut(box(21.3,69.3,3.9,z=-5.21,r=1.7));front=front.cut(box(20,45,12,y=11.5,z=-8.3,r=.8))
 for x in[-8,8]:
  rear=rear.cut(cyl(2.425,20,x,-16,-12));front=front.cut(cyl(2.425,20,x,-16,-12))
 for part in['rear','front']:
  q=rear if part=='rear'else front;q=q.cut(cyl(1.6,20,0,-24,-12));q=q.cut(box(5.8,5,4.6,y=-36.5,z=-8,r=.25))
  for sign in[-1,1]:
   q=q.cut(box(7,10.6,5.6,x=sign*10,y=-5.2,z=-10.45,r=.2))
   for count,y in[(3,7.2),(3,17.6),(2,26.4)]:q=q.cut(box(7,(count-1)*2.54+3,3.8,x=sign*10,y=y,z=-9.55,r=.1))
  if part=='rear':rear=q
  else:front=q
 pins=[]
 for side,x,count,y0 in [('left',-8,4,-24),('right',8,5,-21.46)]:
  for i in range(count):
   y=y0-i*2.54;front=front.cut(cyl(.42,8,x,y,-6));pins.append((side,x,i,y))
 a.add('case-rear',rear,'shell',shell,refs);a.add('case-front',front,'shell',shell,refs);rearIds=['case-rear'];frontIds=['case-front']
 for i,x in enumerate([-8,8]):
  n='dock-through-cup-'+str(i);a.add(n,cyl(3.3,8.5,x,-16,-8.45).cut(cyl(2.425,12,x,-16,-10)),'shell',shell,['photo-0','dimensions']);frontIds.append(n)
 a.add('dock-source-visible-head',cyl(1.7,.35,0,-16,.05),'fastener','#aab1a8',['photo-0']);a.photo_surface('dock-head-own-face',a.source_photo(0).name,circle(0,0,1.4),[0,-16,.41],[11.1/1200,0,.5,0,11.1/1200,1-764/1200],['photo-0','dimensions'],notes='Own visiblehead only, no inventedthread/shank/drive standard.');frontIds+=['dock-source-visible-head','dock-head-own-face']
 for side,x,i,y in pins:a.add('atom-'+side+'-male-pin-'+str(i),box(.55,.55,4.1,x=x,y=y,z=top),'contact','#b5beb7',['photo-0','photo-3','photo-5'],notes='Ownbarepost throughcase; no inventedvisibleblackheader.4+5pitch2.54mm estimate; physicalpin1/endview/fit unverified.')
 board=polygon_box(-10,-33,10,33)
 for x in[-8,8]:board=board.difference(Point(x,-16).buffer(3.5,resolution=32))
 board=board.difference(Point(0,-24).buffer(1.8,resolution=32));ring,holes=contour(board);a.pcb([20,66,.8],[0,0,-8.8],outline=ring,holes=holes,labelSide='back',labelSize=[10,2.3],labelOffset=[0,0],color='#28573e',notes='UNKNOWN viewingcoverage only. ExactmainPCBoutline/layers/boardcount/driverlayout unverified; owntraywindow smallvisiblePCBpatch retained separately.')
 floor=box(19.6,42,.4,y=10,z=-8.2,r=.5).cut(box(9.1,18.3,1,y=9.5,z=-8.5,r=.15));a.add('battery-holder-source-floor',floor,'source-visible-holder','#171e19',['photo-0','photo-4'],notes='Ownemptyholderfloor, viewingdepth/shape estimate±1mm; not manufacturingbatteryfit. Centralwindow genuinelyopen toPCB.')
 for x in[-9.5,9.5]:a.add('battery-holder-long-rail-'+str(x),box(1.0,42,2,x=x,y=10,z=-1,r=.25),'source-visible-holder','#171e19',['photo-0','photo-4'],notes='Ownsourcevisibleupperrail only, belowcasehiddenmould omitted.2mmheight estimate±.8mm, not hiddenbatteryinterlock.')
 for i,y in enumerate([-10.1,30.1]):
  wall=cq.Workplane('XZ').polyline([[-10,-7.8],[10,-7.8],[7.4,6.4],[-7.4,6.4]]).close().extrude(2.2).translate((0,y+1.1,0));a.add('battery-holder-end-wall-'+str(i),wall,'source-visible-holder','#171e19',['photo-4','photo-6'],notes='Ownemptyholdertrapezoid approximation, height/width±1.2mm; actualmould/cliproute unknown.')
  outward=-1 if i==0 else 1;cy=y+outward*1.28;clip=box(3.2,.35,6.3,y=cy,z=.4,r=.12).cut(box(1.7,1.0,1.8,y=cy,z=3.0,r=.1));a.add('battery-holder-visible-metal-clip-'+str(i),clip,'source-visible-contact','#a9b0a8',['photo-0','photo-4','photo-6'],notes='Ownouter-endface visibleflatclip andcentraldarkwindow, position/size/shape estimate±.8mm; hiddenbent springroute/holdingforce not invented, no electricalinsertion approval.')
 # Only the tiny source-visible central PCB is claimed; the remaining board
 # stays UNKNOWN and is not replaced by a borrowed controller layout.
 a.photo_surface('tray-window-known-pcb',a.source_photo(0).name,[[-4.45,-9.0],[4.45,-9.0],[4.45,9.0],[-4.45,9.0]],[0,9.5,-8.39],[11.1/1200,0,.5,0,11.1/1200,1-(585-9.5*11.1)/1200],['photo-0','dimensions'],notes='OwnfinitewindowPCBpixels only; origin600/585px,11.1px/mm estimate±.8. Sourcewidefloor/hiddenreceiver not painted as completePCB.')
 # Included functional resource: one blue18350cell, onepose, no duplicatedcell.
 cellIds=[]
 for name,q,color in [('included-18350-blue-wrap',tubeY(9,34.4,0,-7.2,1.35),'#0399d6'),('included-18350-negative-visible-cap',tubeY(7.3,.3,0,-7.5,1.35),'#a6aea7'),('included-18350-positive-visible-cap',tubeY(7.3,.3,0,27.2,1.35),'#a6aea7')]:a.add(name,q,'included-functional-resource',color,['official-docs','photo-1','photo-3','photo-5','photo-6'],notes='Oneincluded18350/900mAhcell exterior, nominal18x35mm sourceformat plus ownbluewrap/endface photos; exactcelltolerances/chemistry/hiddenprotection unverified. No inventedprinting or powerstate.');cellIds.append(name)
 a.add('power-switch-source-body',box(5.1,3.4,3.7,y=-37.7,z=-7.2,r=.35),'source-visible-switch','#161e19',['photo-0','photo-5','dimensions'],notes='Ownswitch extension3.4mm: maincase72mm, wholesource75.4mm. Visualonly, no interactivepower or guestbattery.')
 for i in range(5):a.add('power-switch-visible-rib-'+str(i),box(.28,1.0,3.2,x=(i-2)*.8,y=-38.8,z=-6.95,r=.08),'source-visible-switch','#252d26',['photo-6'],notes='Ownvisiblegriprib estimate, not a simulatedswitch state.')
 # HY2.0-4P B and C are ownsource sockets. Neither is inferred to be I2C/Qwiic.
 for sign,name,color in[(1,'port-b','#171d18'),(-1,'port-c','#009ed0')]:a.grove(name,[sign*12,-5.2,-7.65],[math.pi/2,sign*math.pi/2,0],color=color,photo=1 if sign==1 else 5)
 for sign,items in[(1,[('servo4',3,7.2),('servo3',3,17.6),('motor2',2,26.4)]),(-1,[('servo2',3,7.2),('servo1',3,17.6),('motor1',2,26.4)])]:
  for name,count,yc in items:
   body=box(4.8,(count-1)*2.54+2.5,3.2,x=sign*9.6,y=yc,z=-9.05,r=.12)
   for i in range(count):body=body.cut(box(3.6,1.05,1.05,x=sign*10.6,y=yc+(i-(count-1)/2)*2.54,z=-7.975,r=.08))
   a.add(name+'-female-housing',body,'connector','#141d16',['photo-1','photo-5','official-docs'],notes='Own2.54mmfemaleheader and trueindividualcavities; estimatedbody/cavitydepth±.8mm, not matingapproval.')
   for i in range(count):a.add(name+'-visible-contact-'+str(i),box(.3,.42,.42,x=sign*9.4,y=yc+(i-(count-1)/2)*2.54,z=-7.66),'contact','#9fa79c',['photo-1','photo-5'],notes='Onlysourcevisiblecontact approximation, pin1/signals/endview unverified.');
   a.anchors.append(dict(id=name,type='2.54mm-'+str(count)+'P',centerMm=[sign*12,yc,-7.45],rotation=[math.pi/2,sign*math.pi/2,0],allowConnections=False,pinOrderStatus='Localpin1/polarity/endview/matingdepth unverified',sourceIds=['photo-1','photo-5','official-docs']))
 # Exact ownprintedpaper, source-supported faces; front/backview transformations
 # are explicit and each raster stays independent of shellmaterial controls.
 for sign,photo,crop in[(1,1,[205,643,389,738]),(-1,5,[808,642,990,737])]:
  n='side-atom-motion-paper-'+str(sign);frontIds.append(a.paper(n,photo,crop,[14.4,7.05],[sign*12.015,-24.8,-5.6],rotation=[math.pi/2,sign*math.pi/2,0],radiusMm=.3,notes='OwncurrentV1.2 brandpaper; physicalpose estimate±1.2mm, maybridge sourcecaseseam. Inspectiongroup only, no hiddenadhesive/disassembly claim.'))
 for sign,photo,crop in[(1,1,[489,656,981,696]),(-1,5,[219,658,712,698])]:
  n='side-port-labels-paper-'+str(sign);frontIds.append(a.paper(n,photo,crop,[38.5,3.1],[sign*12.015,9.3,-3.25],rotation=[math.pi/2,sign*math.pi/2,0],radiusMm=0,notes='Ownmotor/servo/Groveprintedlabels, poseheightestimate±1.5mm toclearopenmouth. Actualpin1/endview not inferred from these labels; no inventedprinting.'))
 tex=a.crop('rear-technical-own-paper',7,[558,425,644,759],size=[7.7,30.1]);n=a.photo_surface('rear-technical-own-paper',tex,[[-3.8,-15],[3.8,-15],[3.8,15],[-3.8,15]],[0,-.7,-10.365],[-1/7.7,0,.5,0,-1/30.1,.5],['photo-7','dimensions'],rotation=[math.pi,0,0],notes='OwnV1.2technicalpaper, originalchip/rail/classic/S3printing preserved; logicalsourceprinting not a localpin1/route approval.');rearIds.append(n)
 tex=a.crop('rear-m5-switch-own-paper',7,[485,806,719,969],size=[21,14.6]);paper=polygon_box(-10.5,-7.3,10.5,7.3).buffer(-2.3).buffer(2.3,resolution=24).difference(Point(0,-3.3).buffer(1.8,resolution=32));ring,holes=contour(paper);n=a.photo_surface('rear-m5-switch-own-paper',tex,ring,[0,-27.3,-10.365],[-1/21,0,.5,0,-1/14.6,.5],['photo-7','dimensions'],holes=holes,rotation=[math.pi,0,0],notes='OwnwhiteM5STACK/OFF/ONpaper, actualcenterthroughhole remainsopen; roundedfinitepaper not stretched productphoto.');rearIds.append(n)
 a.anchors.append(dict(id='atom-dock-nine',type='ATOM-9P',centerMm=[0,-27,4.15],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Own4+5baremale, logicaltable not verifiedlocalpin1/hostfit',sourceIds=['photo-0','official-docs']))
 groups=[group('front-case-inspection',frontIds,[30,0,23],refs,'Ownsourcecover/sidepaper remain rigid ininspection; paperbridgingcaseseam not a realassemblyprocedure.'),group('rear-case-inspection',rearIds,[-30,0,-20],refs,'Ownrearcase/backpaper move rigid; sourcehiddenmagnet not invented.'),group('included-cell-inspection',cellIds,[0,0,25],['official-docs','photo-1','photo-3'],'Oneincludedbattery exterior moves rigid to expose ownemptytray; no simulatedremoval/powercontact approval.')]
 report=a.finish(groups);path=pathlib.Path(output)/'model.json';m=json.loads(path.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Ownvisiblemainbase andoneincludedcell exterior; hiddenboard/contacts/cliproute unknown',includedFunctionalResources=[dict(item='AtomicMotionV1.2 mainbase',packageQuantity=1,modeledQuantity=1),dict(item='18350/900mAh rechargeablecell',packageQuantity=1,modeledQuantity=1,scope='Nominal18x35mm exterior, exactcelltolerances/chemistry/internalprotection unknown')],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='battery',label='随附18350 · 外观',partId='included-18350-blue-wrap'),dict(id='port-b',label='PORT.B · 禁连',partId='port-b')];m['provenance'].update(cadStatus='No exactA090-V12nativeCAD accepted; ownphoto/currentdimension bounded72mmcase+3.4mmswitch. OwnschematicBT1old16340 vs current18350conflict retained.',sourceLicense='Generatedgeometry projectcode; manufacturerphotos/drawing retainpublisher rights, not projectMIT relicensing.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN coverage plusownsmalltraywindowPCB; actualboardoutline/layers/controlcircuit unknown',guestExecution=False,physicalMating=False);write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Use emptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
