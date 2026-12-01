#!/usr/bin/env python3
"""Exact A134-V2 source-bounded GPS exterior; no nativeCAD or guest GNSS."""
import argparse,json,math,pathlib,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as polygon_box
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-gps-v2-a134-v2'
class GpsAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);adj=m.vertex_faces[m.faces.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);valid&=np.einsum('nkj,nj->nk',fn[idx],own)>math.cos(math.radians(35));normals=(fn[idx]*(m.area_faces[idx]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[np.abs(normals)<1e-12]=0;values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=[values[:,:3].min(axis=0).astype(float).tolist(),values[:,:3].max(axis=0).astype(float).tolist()],**extra));self.offset+=values.nbytes;return m,values
def contour(r):return list(r.exterior.coords)[:-1],[list(h.coords)[:-1]for h in r.interiors]
def build(output):
 a=GpsAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];shell='#a0a49f';top=-1.45
 rear=box(24,48,10,z=-8.75,r=3).cut(box(21.3,45.3,8.6,z=-7.25,r=1.7));front=box(24,24,7.5,y=12,z=1.25,r=3).cut(box(21.3,24,6.3,y=10.9,z=1.2,r=1.7))
 for x in[-8,8]:
  rear=rear.cut(cyl(2.42,15,x,-4,-10));front=front.cut(cyl(3.5,20,x,-4,-10));rear=rear.cut(cyl(1.55,.65,x,4,-8.76))
 rear=rear.cut(cyl(1.6,15,0,-12,-10));rear=rear.cut(cyl(3,4,y=12,z=-10).union(box(3.2,6,4,y=16,z=-10,r=1.5)))
 for x in[-10.3,10.3]:rear=rear.cut(box(1.2,5.5,4,x=x,y=9,z=-10,r=.1))
 for x in[-8,8]:
  for y in[-20,20]:rear=rear.cut(cyl(2.6,.5,x,y,-8.76))
 rear=rear.cut(box(6.3,3,2,y=-24,z=-.05,r=.3));window=box(16.2,6,8.8,y=23,z=-4,r=.5);front=front.cut(window);rear=rear.cut(window)
 a.add('case-rear',rear,'shell',shell,refs);a.add('case-front',front,'shell',shell,refs);rearIds=['case-rear'];frontIds=['case-front']
 for i,x in enumerate([-8,8]):
  n='dock-through-cup-'+str(i);a.add(n,cyl(3.45,9.1,x,-4,-7.25).cut(cyl(2.42,12,x,-4,-8)),'shell',shell,['dimensions','photo-0','photo-3']);rearIds.append(n)
  n='back-visible-gold-insert-'+str(i);a.add(n,cyl(1.35,.28,x,4,-8.73).cut(cyl(.72,.45,x,4,-8.8)),'fastener','#b19750',['photo-1','photo-4']);rearIds.append(n)
 for i,(x,y)in enumerate([(x,y)for x in[-8,8]for y in[-20,20]]):
  n='back-black-visible-inset-'+str(i);a.add(n,cyl(2.45,.23,x,y,-8.73),'source-visible-inset','#171b18',['photo-1','photo-4'],notes='Own visibleblackface only; magnet/material/hiddenpurpose not established.');rearIds.append(n)
 a.add('dock-center-open-post',cyl(2.2,4.4,0,-12,top).cut(cyl(1.35,6,0,-12,-2)),'shell',shell,['photo-0','photo-3']);rearIds.append('dock-center-open-post')
 a.add('dock-front-visible-head',cyl(1.65,1.2,0,-20,top),'fastener','#bac0b8',['photo-0','photo-3']);a.photo_surface('dock-front-head-own-photo',a.source_photo(0).name,circle(0,0,1.35),[0,-20,-.24],[15.875/1200,0,600/1200,0,15.875/1200,1-918/1200],['photo-0','dimensions'],notes='Only ownvisible headpixels, no inventedstandardthread/shank.');a.derived[-1]['role']='fastener'
 board=polygon_box(-10,-22,10,21.7)
 for x in[-8,8]:board=board.difference(Point(x,-4).buffer(3.55,resolution=32))
 board=board.difference(Point(0,-12).buffer(2.3,resolution=32)).difference(Point(0,-20).buffer(.8,resolution=24));outline,holes=contour(board)
 a.pcb([20,43.7,.8],[0,-.15,-1.85],outline=[[x,y+.15]for x,y in outline],holes=[[[x,y+.15]for x,y in h]for h in holes],labelSide='back',labelSize=[10,2.3],labelOffset=[0,.2],color='#23704d',notes='Estimated sourcebounded viewingcoverage only, not relatedCommonAtomic CAD. Actualboardedges/layers/hiddencomponents not established. Keyhole faces source-greenPCB underside; antenna remains aboveboard.')
 visible=board.intersection(polygon_box(-10,-22,10,-.6))
 for x,count,y0 in[(-7.6,4,-12.5),(7.6,5,-9.96)]:visible=visible.difference(polygon_box(x-1.3,y0-(count-1)*2.54-1.2,x+1.3,y0+1.2))
 visible=visible.difference(Point(0,-20).buffer(1.8,resolution=32)).buffer(-.04,join_style=2)
 for i,region in enumerate([visible]if visible.geom_type=='Polygon'else list(visible.geoms)):
  ring,cut=contour(region);a.photo_surface('pcb-known-lower-face-'+str(i),a.source_photo(0).name,ring,[0,0,top+.01],[15.875/1200,0,.5,0,15.875/1200,.5],['photo-0','dimensions'],holes=cut,notes='Own visible lowerPCB only; source15.875px/mm origin600/600px estimate±.8mm. Pinbody/cups/head excluded with finitecarrier margin, no completeproduct shrink.')
 # Rear keyhole source registers separately to back photograph. PCB is the
 # first physical surface from below; beige ceramic cannot occupy this hole.
 key=Point(0,12).buffer(2.85,resolution=32).union(polygon_box(-1.5,12,1.5,16.9)).buffer(-.06)
 ring,cut=contour(key);a.photo_surface('keyhole-known-green-pcb-back',a.source_photo(1).name,[[x,-y]for x,y in ring],[0,0,-2.26],[-15.5/1200,0,.5,0,-15.5/1200,1-600/1200],['photo-1','dimensions'],rotation=[math.pi,0,0],side='front',notes='OwnrearPCBpixels only,15.5px/mm estimate±.8. Reflect localY for rearface orientation; oppositehiddenPCB remainsUNKNOWN, ceramicisaboveboard.')
 for side,x,count,y0 in [('left',-7.6,4,-12.5),('right',7.6,5,-9.96)]:
  a.add('atom-'+side+'-insulator',box(2.05,(count-1)*2.54+2.1,2,x=x,y=y0-(count-1)*2.54/2,z=top,r=.12),'connector','#18251e',['photo-0','photo-5'])
  for i in range(count):a.add('atom-'+side+'-male-pin-'+str(i),box(.55,.55,3.6,x=x,y=y0-i*2.54,z=.55),'contact','#b9bbaa',['photo-0','photo-5'],notes='Own4+5male,2.54mmpitch photo/drawingestimate±.8; localpin1/endview/hostfit unknown.')
 a.add('antenna-ceramic-visible-body',box(15,15,4,y=14.5,z=top,r=.2),'source-visible-antenna','#b8ad76',['photo-2','photo-3','official-docs'],notes='Own frontwindow visiblebeigeceramicedge;15x15x4 estimate±1/1/1. Sourceantenna lies abovePCB; exactRFfeed/internalmetallization unknown.')
 a.add('antenna-own-dark-upper-face',box(14.8,14.8,.18,y=14.5,z=2.55,r=.12),'source-visible-antenna','#343e32',['photo-2'],notes='Own photo darktopsurface aboveceramic, estimated finish, not fictitiousbeigebackkeyhole.')
 tex=a.crop('top-gps-v2-paper',0,[425,235,778,593],size=[22.24,22.55]);rounded=polygon_box(-11.12,-11.275,11.12,11.275).buffer(-2).buffer(2,resolution=24);ring,_=contour(rounded);frontIds.append(a.photo_surface('top-gps-v2-paper',tex,ring,[.1,11.7,8.765],[1/22.24,0,.5,0,1/22.55,.5],['photo-0','dimensions'],notes='Own353x358px exactcurrentGPSV2panel, finite rounded2mmpaperoutline fully supported bycase; photoestimate±.8mm. Currentcontinuouspaper vsdimensionPDFgrille version unresolved; fullsourcepixelcrop, no wholeproductphoto shrink.'))
 a.anchors=[dict(id='atom-dock-nine',type='ATOM-9P',centerMm=[0,-15,4.15],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Own4+5visiblemale; logicaltable not verifiedlocalpin1/endview/fit',sourceIds=['photo-0','official-docs'])]
 groups=[group('front-cover-inspection',frontIds,[0,0,23],refs,'Owncover/papermove rigid ininspection, not hiddenassembly procedure.'),group('rear-case-inspection',rearIds,[-28,0,-16],refs,'Ownrearframe/cups/post/insets remain rigid; no realassembly/magnetclaim.')]
 report=a.finish(groups);path=pathlib.Path(output)/'model.json';m=json.loads(path.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='own visible mainbase exterior only; hiddenPCB/receiver/antenna internals unknown',includedFunctionalResources=[dict(item='AtomicGPSBaseV2 mainbase',packageQuantity=1,modeledQuantity=1)],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='antenna',label='陶瓷天线 · 外观',partId='antenna-ceramic-visible-body')];m['provenance'].update(cadStatus='No exactA134-V2 nativeCAD accepted; ownphoto/dimension bounded currentexterior. Oldgrille drawing revision unresolved.',sourceLicense='Generated geometry projectcode; manufacturer photos/drawing retain publisher rights, not relicensed projectMIT.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN viewingcoverage; actualboardoutline/layers/receiverlayout unknown',guestExecution=False,physicalMating=False);write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Use emptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
