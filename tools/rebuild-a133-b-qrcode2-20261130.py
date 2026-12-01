#!/usr/bin/env python3
"""Exact A133-B source-bounded QRCode2 exterior; no nativeCAD or guest decoder."""
import argparse,json,math,pathlib,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as polygon_box
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-qrcode2-a133-b'
class QRAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);adj=m.vertex_faces[m.faces.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);valid&=np.einsum('nkj,nj->nk',fn[idx],own)>math.cos(math.radians(35));normals=(fn[idx]*(m.area_faces[idx]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[np.abs(normals)<1e-12]=0;values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=[values[:,:3].min(axis=0).astype(float).tolist(),values[:,:3].max(axis=0).astype(float).tolist()],**extra));self.offset+=values.nbytes;return m,values
def contour(r):return list(r.exterior.coords)[:-1],[list(h.coords)[:-1]for h in r.interiors]
def build(output):
 a=QRAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];shell='#ffa817';top=-1.45
 rear=box(24,48,10,z=-8.75,r=3).cut(box(21.3,45.3,8.6,z=-7.25,r=1.7));front=box(24,24,7.5,y=12,z=1.25,r=3).cut(box(21.3,24,6.3,y=10.9,z=1.2,r=1.7))
 for x in[-8,8]:
  rear=rear.cut(cyl(2.42,15,x,-4,-10));front=front.cut(cyl(3.5,20,x,-4,-10))
 rear=rear.cut(cyl(1.6,15,0,-12,-10))
 for y in[-4,4]:rear=rear.cut(cyl(1.55,.65,0,y,-8.76))

 for x in[-8,8]:
  for y in[-20,20]:rear=rear.cut(cyl(2.6,.5,x,y,-8.76))
 rear=rear.cut(box(6.3,3,2,y=-24,z=-.05,r=.3));window=box(21.1,6,9.5,y=23,z=-2.5,r=.5);front=front.cut(window);rear=rear.cut(window)
 for x in[-2.5,0,2.5]:front=front.cut(box(.95,2.9,2,x=x,y=4.3,z=7.4,r=.45))
 a.add('case-rear',rear,'shell',shell,refs);a.add('case-front',front,'shell',shell,refs);rearIds=['case-rear'];frontIds=['case-front']
 for i,x in enumerate([-8,8]):
  n='dock-through-cup-'+str(i);a.add(n,cyl(3.45,9.1,x,-4,-7.25).cut(cyl(2.42,12,x,-4,-8)),'shell',shell,['dimensions','photo-0','photo-3']);rearIds.append(n)
 for i,y in enumerate([-4,4]):
  n='back-visible-gold-insert-'+str(i);a.add(n,cyl(1.35,.28,0,y,-8.73).cut(cyl(.72,.45,0,y,-8.8)),'fastener','#b19750',['photo-1','photo-6','dimensions']);rearIds.append(n)
 for i,(x,y)in enumerate([(x,y)for x in[-8,8]for y in[-20,20]]):
  n='back-black-visible-inset-'+str(i);a.add(n,cyl(2.45,.23,x,y,-8.73),'source-visible-inset','#171b18',['photo-1','photo-4'],notes='Own visibleblackface only; Ownposter labels magnet but exactlocation/material of these four blackfaces is not established.');rearIds.append(n)
 a.add('dock-center-open-post',cyl(2.2,4.4,0,-12,top).cut(cyl(1.35,6,0,-12,-2)),'shell',shell,['photo-0','photo-3']);rearIds.append('dock-center-open-post')
 a.add('dock-front-visible-head',cyl(1.65,1.2,0,-20,top),'fastener','#bac0b8',['photo-0','photo-3']);a.photo_surface('dock-front-head-own-photo',a.source_photo(0).name,circle(0,0,1.35),[0,-20,-.24],[11/800,0,400/800,0,11/800,1-619/800],['photo-0','dimensions'],notes='Only ownvisible headpixels, no inventedstandardthread/shank.');a.derived[-1]['role']='fastener'
 board=polygon_box(-10,-22,10,21.7)
 for x in[-8,8]:board=board.difference(Point(x,-4).buffer(3.55,resolution=32))
 board=board.difference(Point(0,-12).buffer(2.3,resolution=32)).difference(Point(0,-20).buffer(.8,resolution=24));outline,holes=contour(board)
 a.pcb([20,43.7,.8],[0,-.15,-1.85],outline=[[x,y+.15]for x,y in outline],holes=[[[x,y+.15]for x,y in h]for h in holes],labelSide='back',labelSize=[10,2.3],labelOffset=[0,.2],color='#23704d',notes='Estimated sourcebounded viewingcoverage only, not relatedCommonAtomic CAD. Actualboardedges/layers/hiddencomponents not established.')
 visible=board.intersection(polygon_box(-10,-22,10,-.6)).difference(polygon_box(-4.15,-7.8,4.15,-.4))
 for x,count,y0 in[(-7.6,4,-11.7),(7.6,5,-9.16)]:visible=visible.difference(polygon_box(x-1.3,y0-(count-1)*2.54-1.2,x+1.3,y0+1.2))
 visible=visible.difference(Point(0,-20).buffer(1.8,resolution=32)).buffer(-.04,join_style=2)
 for i,region in enumerate([visible]if visible.geom_type=='Polygon'else list(visible.geoms)):
  ring,cut=contour(region);a.photo_surface('pcb-known-lower-face-'+str(i),a.source_photo(0).name,ring,[0,0,top+.01],[11/800,0,.5,0,11/800,.5],['photo-0','dimensions'],holes=cut,notes='Own visible lowerPCB only; source11px/mm origin400/400px estimate±.8mm. Pinbody/cups/head excluded with finitecarrier margin, no completeproduct shrink.')
 for side,x,count,y0 in [('left',-7.6,4,-11.7),('right',7.6,5,-9.16)]:
  a.add('atom-'+side+'-insulator',box(2.05,(count-1)*2.54+2.1,2,x=x,y=y0-(count-1)*2.54/2,z=top,r=.12),'connector','#18251e',['photo-0','photo-5'])
  for i in range(count):a.add('atom-'+side+'-male-pin-'+str(i),box(.55,.55,3.6,x=x,y=y0-i*2.54,z=.55),'contact','#b9bbaa',['photo-0','photo-5'],notes='Own4+5male,2.54mmpitch photo/drawingestimate±.8; localpin1/endview/hostfit unknown.')
 a.add('buzzer-source-visible-body',box(7.6,7,2,x=0,y=-4.2,z=top,r=.45),'source-visible-buzzer','#252e29',['photo-0','photo-3','photo-8'],notes='Own visibleKLJ7525 buzzer7.6x7x2mm estimate±.8/.8/1; no hiddenacousticpackage/guestbeep.')
 ring,_=contour(polygon_box(-3.65,-3.35,3.65,3.35).buffer(-.4).buffer(.4,resolution=20));a.photo_surface('buzzer-own-top',a.source_photo(0).name,ring,[0,-4.2,.56],[11/800,0,.5,0,11/800,1-(400+4.2*11)/800],['photo-0','dimensions'],notes='Only ownactual visiblebuzzerprinting, finiteface supported by own3Dbody.')
 for i,(x,y)in enumerate([(x,y)for x in[-3.7,3.7]for y in[-.7,-7.7]]):a.add('buzzer-visible-metal-'+str(i),box(.8,.8,.3,x=x,y=y,z=top,r=.1),'source-visible-contact','#abb5aa',['photo-0'],notes='Own sourcevisiblebuzzerpad only; leadroute/electricalconnection hidden.')
 # Front panel is separately shaped, with a recessed optical lens. +Y endview
 # reverses worldX: source left aiming optic is +X, source right whiteLED is -X.
 def tube(r,length,x,y,z):return cyl(r,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
 # Build plate directly with XY cross-section rotated to XZ, centred Z2.2.
 panel=box(20.7,8.9,.7,r=.5).rotate((0,0,0),(1,0,0),-90).translate((0,23.3,2.2))
 for x,w,h in [(7.25,5.5,4.3),(-7.25,3.6,3.4)]:panel=panel.cut(box(w,h,2,r=.16).rotate((0,0,0),(1,0,0),-90).translate((x,23,2.2)))
 panel=panel.cut(tube(3.05,2,0,23,2.2));a.add('scanner-front-black-panel',panel,'source-visible-scanner','#121d16',['photo-2','photo-5'],notes='Own black opticalface20.7x8.9mm±.8, localfrontdepthestimate, not nativeM14mechanics.')
 a.add('scanner-camera-barrel',tube(2.95,2.4,0,20.9,2.2).cut(tube(1.2,2.0,0,21.4,2.2)),'source-visible-optic','#1b211c',['photo-5'],notes='Ownvisiblelensbarrel; estimatedviewingrecess1.9mm, not cameraoptics/physicalfit.')
 a.add('scanner-camera-lens',tube(1.17,.13,0,21.4,2.2),'source-visible-optic','#172626',['photo-5'],notes='Sourcevisibledarklens, no generatedimage/decodedQR/opticalsimulation.')
 for name,x,w,h,color in [('aim-window',7.25,5.2,4.0,'#53605a'),('fill-led-window',-7.25,3.3,3.1,'#e5df8b')]:
  a.add('scanner-'+name,box(w,h,.3,r=.12).rotate((0,0,0),(1,0,0),-90).translate((x,23.65,2.2)),'source-visible-optic',color,['photo-5','official-docs'],notes='Ownsourcevisibleaim/fillwindow; source statesredaim/whiteillumination, unlitappearanceonly, no runtimeglow.')
 frontIds.append(a.paper('top-qrcode2-paper-label',0,[282,154,515,321],[20.8,14.9],[0,15,8.765],radiusMm=.8,notes='OwnQR-CODE2 printedpaper, finitecarrier supported; photoestimate±.8, no inventedprinting.'))
 for name,x,px,py,w,h in [('aim-window',7.25,293,373,4.8,3.6),('fill-led-window',-7.25,513,372,3.0,2.8)]:
  ring=[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];a.photo_surface('scanner-'+name+'-own-face',a.source_photo(5).name,ring,[x,23.965,2.2],[-15/800,0,px/800,0,-14.85/800,1-py/800],['photo-5','dimensions'],rotation=[-math.pi/2,0,0],notes='Only ownfrontaloptic pixels; source+Yendview reversesworldX; finiteface supported, no fakeglow/image.')
 a.photo_surface('scanner-camera-own-lens-face',a.source_photo(5).name,circle(0,0,1.1),[0,21.545,2.2],[-15/800,0,404/800,0,-14.85/800,1-373/800],['photo-5','dimensions'],rotation=[-math.pi/2,0,0],notes='Only ownvisiblecentraldarklens pixels, physicalviewingrecess estimate; no cameraimage/decoder simulation.')
 tex=a.crop('back-magnet-own-paper',6,[348,191,452,295],size=[9.4,9.4]);n=a.photo_surface('back-magnet-own-paper',tex,circle(0,0,4.65),[0,14,-8.765],[-1/9.4,0,.5,0,-1/9.4,.5],['photo-6','dimensions'],rotation=[math.pi,0,0],notes='Own whiteMAGNETcircle paper fromexactrearphoto, estimated9.4mm; not proof of hiddenmagnet size/location or fourblackfeetmaterial.');rearIds.append(n)
 a.anchors=[dict(id='atom-dock-nine',type='ATOM-9P',centerMm=[0,-15,4.15],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Own4+5visiblemale; logicaltable not verifiedlocalpin1/endview/fit',sourceIds=['photo-0','official-docs'])]
 groups=[group('front-cover-inspection',frontIds,[0,0,23],refs,'Owncover/papermove rigid ininspection, not hiddenassembly procedure.'),group('rear-case-inspection',rearIds,[-28,0,-16],refs,'Ownrearframe/cups/post/insets remain rigid; no realassembly/magnetclaim.')]
 report=a.finish(groups);path=pathlib.Path(output)/'model.json';m=json.loads(path.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='own visible mainbase exterior only; hiddenPCB/scannerinternals unknown',includedFunctionalResources=[dict(item='AtomicQRCode2 mainbase',packageQuantity=1,modeledQuantity=1)],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='scanner',label='扫码镜头 · 外观',partId='scanner-camera-lens')];m['provenance'].update(cadStatus='No exactA133-B nativeCAD accepted; owncurrentphoto/dimension bounded exterior. Drawingpaneldetails/currentpaper andoldposter8/currentdocs14codeclasses differ.',sourceLicense='Generated geometry projectcode; manufacturer photos/drawing retain publisher rights, not relicensed projectMIT.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN viewingcoverage; actualboardoutline/layers/scannerlayout unknown',guestExecution=False,physicalMating=False);write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Use emptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
