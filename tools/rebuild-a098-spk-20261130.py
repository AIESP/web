#!/usr/bin/env python3
"""A098 own-photo/drawing bounded speaker base; external included speaker unmodeled."""
import argparse,json,math,pathlib,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as polygon_box
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-spk-a098'
class SpkAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);adj=m.vertex_faces[m.faces.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);valid&=np.einsum('nkj,nj->nk',fn[idx],own)>math.cos(math.radians(35));normals=(fn[idx]*(m.area_faces[idx]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[np.abs(normals)<1e-12]=0;values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=[values[:,:3].min(axis=0).astype(float).tolist(),values[:,:3].max(axis=0).astype(float).tolist()],**extra));self.offset+=values.nbytes;return m,values

def tubeY(r,length,x,y,z):return cyl(r,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def contour(region):return list(region.exterior.coords)[:-1],[list(r.coords)[:-1]for r in region.interiors]
def build(output):
 a=SpkAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];shell='#9da49f';pcbTop=-1.4
 rear=box(24,48,10,z=-9,r=3).cut(box(21.3,45.3,8.6,z=-7.5,r=1.7));front=box(24,24,8,y=12,z=1,r=3).cut(box(21.3,24,6.8,y=10.9,z=.95,r=1.7))
 for x in[-8,8]:
  rear=rear.cut(cyl(2.4,15,x,-4,-10));front=front.cut(cyl(3.5,20,x,-4,-10));rear=rear.cut(cyl(1.55,.65,x,4,-9.01))
 rear=rear.cut(cyl(1.6,15,0,-12,-10));rear=rear.cut(cyl(3.0,4,y=12,z=-10).union(box(3.2,6,4,y=16,z=-10,r=1.5)))
 for x in[-10.3,10.3]:rear=rear.cut(box(1.2,5.5,4,x=x,y=9,z=-10,r=.1))
 for x in[-8,8]:
  for y in[-20,20]:rear=rear.cut(cyl(2.6,.5,x,y,-9.01))
 rear=rear.cut(box(6.3,3,2,y=-24,z=-.3,r=.3));mouth=box(19.6,6,10.8,y=23,z=-4.4,r=.35);front=front.cut(mouth);rear=rear.cut(mouth)
 a.add('case-rear',rear,'shell',shell,refs);a.add('case-front',front,'shell',shell,refs);rearIds=['case-rear'];frontIds=['case-front']
 for i,x in enumerate([-8,8]):
  name='dock-through-cup-'+str(i);a.add(name,cyl(3.45,9.2,x,-4,-7.5).cut(cyl(2.4,12,x,-4,-8)),'shell',shell,['dimensions','photo-0','photo-4']);rearIds.append(name)
  name='back-visible-gold-insert-'+str(i);a.add(name,cyl(1.35,.28,x,4,-8.98).cut(cyl(.72,.45,x,4,-9.05)),'fastener','#b19750',['photo-1','photo-5']);rearIds.append(name)
 for i,(x,y)in enumerate([(x,y)for x in[-8,8]for y in[-20,20]]):
  name='back-black-visible-inset-'+str(i);a.add(name,cyl(2.45,.23,x,y,-8.98),'source-visible-inset','#171b18',['photo-1','photo-5'],notes='Observed black face only; material/magnet/hidden function unknown.');rearIds.append(name)
 a.add('dock-center-open-post',cyl(2.2,4.4,0,-12,pcbTop).cut(cyl(1.35,6,0,-12,-2)),'shell',shell,['photo-0','photo-4']);rearIds.append('dock-center-open-post')
 a.add('dock-front-visible-head',cyl(1.65,1.2,0,-20.5,pcbTop),'fastener','#bac0b8',['photo-0','photo-4']);a.photo_surface('dock-front-head-own-photo',a.source_photo(0).name,circle(0,0,1.35),[0,-20.5,-.19],[12/800,0,400/800,0,12/800,1-651/800],['photo-0','dimensions'],notes='Clipped actual visible metal only; no invented standard drive/shank/thread.');a.derived[-1]['role']='fastener'
 board=polygon_box(-10,-22.1,10,21.7).difference(polygon_box(-8.25,14.1,8.25,23))
 for x in[-8,8]:board=board.difference(Point(x,-4).buffer(3.55,resolution=32))
 board=board.difference(Point(0,-12).buffer(2.3,resolution=32)).difference(Point(0,-20.5).buffer(.78,resolution=24));outline,holes=contour(board)
 a.pcb([20,43.8,.8],[0,-.2,-1.8],outline=[[x,y+.2]for x,y in outline],holes=[[[x,y+.2]for x,y in h]for h in holes],labelSide='back',labelSize=[10,2.3],labelOffset=[0,.2],color='#247052',notes='Estimated viewing coverage envelope, not related CommonPCB CAD. Cut-outs are omission/clearance regions, not measured manufactured board edges. Upperlayout/stack/layers unknown.')
 visible=board.intersection(polygon_box(-10,-22.05,10,-.6))
 for x,count,y0 in[(-8,4,-12.04),(8,5,-9.5)]:visible=visible.difference(polygon_box(x-1.25,y0-(count-1)*2.54-1.2,x+1.25,y0+1.2))
 visible=visible.difference(polygon_box(.25,-4.85,3.25,-2.85)).difference(polygon_box(-4.05,-16.15,-1.25,-14.35)).difference(Point(0,-20.5).buffer(1.8,resolution=32)).buffer(-.035,join_style=2)
 for i,region in enumerate([visible]if visible.geom_type=='Polygon'else list(visible.geoms)):
  ring,cut=contour(region);a.photo_surface('pcb-known-lower-face-'+str(i),a.source_photo(0).name,ring,[0,0,pcbTop+.01],[12/800,0,400/800,0,12/800,1-405/800],['photo-0','dimensions'],holes=cut,notes='Own visible lowerPCB face only; UVapprox12px/mm, origin400/405px, uncertainty±.8mm. Components/cups/pins/head excluded; finite .035mm carrier edge margin, not whole-photo shrinking.')
 for index,(x,y,px,py,width,height)in enumerate([(1.75,-3.85,421,451.2,2.4,1.3),(-2.65,-15.25,368.2,588,2.1,1.2)]):
  name='source-visible-passive-'+str(index);a.add(name,box(width,height,.75,x=x,y=y,z=pcbTop,r=.12),'component','#9ca792',['photo-0','photo-3'],notes='Own source-visible rectangularpassive, photo position/size/height estimate±.6/.4/.6mm; exact electricalpart identity unknown.')
  a.photo_surface(name+'-own-top',a.source_photo(0).name,[[-width*.43,-height*.4],[width*.43,-height*.4],[width*.43,height*.4],[-width*.43,height*.4]],[x,y,-.64],[12/800,0,px/800,0,12/800,1-py/800],['photo-0'],notes='Own source component top pixels only; no generated markings or duplicated board face.')
 for side,x,count,y0 in [('left',-8,4,-12.04),('right',8,5,-9.5)]:
  a.add('atom-'+side+'-insulator',box(2.05,(count-1)*2.54+2.1,2,x=x,y=y0-(count-1)*2.54/2,z=pcbTop,r=.12),'connector','#18251e',['photo-0','photo-4'])
  for i in range(count):a.add('atom-'+side+'-male-pin-'+str(i),box(.55,.55,3.6,x=x,y=y0-i*2.54,z=.6),'contact','#c0ac65',['photo-0','photo-4'],notes='Own4+5 male arrangement; pose/pitchphotoestimate±.8mm, localpin1/host fit unknown.')
 # Three independently visible/estimated board fragments do not establish a real
 # boardcount or hidden interconnect. The mainUNKNOWN carrier clears the TFbody.
 a.add('port-upper-visible-pcb-edge',box(19.2,.8,.8,y=23.3,z=-1.0),'visible-board-fragment','#247052',['photo-2','photo-4'],notes='Own frontal visible greenboardedge only; exact boardoutline/count/route hidden, not a second completePCB claim.')
 a.add('tf-under-visible-pcb-carrier',box(16.4,10.0,.5,y=19,z=-4.25),'visible-board-fragment','#247052',['photo-2','photo-4'],notes='Photo-bounded strip supporting visibleTFhousing. Hiddenboardcontinuity and layer count unknown.')
 jack=box(6.2,8,6.2,x=3.5,y=20,z=-.2,r=.35).cut(tubeY(1.75,3.6,3.5,20.5,3.0));a.add('audio-35-jack-body',jack,'connector','#141f19',['photo-2','photo-4'],notes='Own3.5mm opening. Hidden insertion depth3.5mm±1.5 is an estimated viewing cavity, not a manufacturer depth or mating approval.')
 a.add('audio-35-visible-rim',tubeY(2.35,.22,3.5,23.78,3.0).cut(tubeY(1.75,.3,3.5,23.75,3.0)),'connector','#252b25',['photo-2','photo-4'])
 white=box(5.4,5.2,4.2,x=-5.1,y=21.4,z=-.2,r=.15).cut(box(3.7,3.0,2.7,x=-5.1,y=23.0,z=.75,r=.12));a.add('speaker-125-two-pin-housing',white,'connector','#dbdfd6',['photo-2','photo-4','official-docs'],notes='Exactarticle1.25mm2P interface; own visible whitehousing; manufacturer connector model/keying/mating depth unknown.')
 for i,x in enumerate([-5.1-.625,-5.1+.625]):a.add('speaker-125-visible-contact-'+str(i),box(.32,1.35,.45,x=x,y=22.825,z=1.4),'contact','#b7baad',['photo-2','official-docs'])
 tf=box(16,9.7,1.8,y=19.15,z=-3.75,r=.12).cut(box(13.5,9.6,.85,y=19.3,z=-3.35,r=.07));a.add('tf-card-slot-metal-housing',tf,'connector','#a3ada6',['photo-2','photo-4'],notes='Own visibleTFslot rim/roof,16x9.7x1.8mm estimate±.8/1.5/.5; hiddencontact/spring/SD electrically unknown. Viewing cavity9.5mm estimate, not insertion approval.')
 a.add('tf-card-dark-lower-floor',box(13.3,9.45,.1,y=19.225,z=-3.35),'connector','#17251f',['photo-2','photo-4'])
 frontIds.append(a.paper('top-spk-paper',0,[265,128,539,391],[22.2,21.4],[0,11.75,9.015],radiusMm=.7,notes='Own274x263px printedpanel crop,22.2x21.4mm±.8, own-source paper edges; currentcontinuouspaper/oldgrille relationship unknown.'))
 a.anchors=[dict(id='audio-35-mouth',type='AUDIO-3.5',centerMm=[3.5,24,3],rotation=[-math.pi/2,0,0],allowConnections=False,pinOrderStatus='Own visiblemouth, hiddencontact map/mating unknown',sourceIds=['photo-2','official-docs']),dict(id='tf-mouth',type='microSD',centerMm=[0,24,-2.925],rotation=[-math.pi/2,0,0],allowConnections=False,pinOrderStatus='Own visibleTFslot, no guestSD bus/contact map or mating approval',sourceIds=['photo-2','official-docs']),dict(id='speaker-125-mouth',type='1.25mm-2P',centerMm=[-5.1,24,2],rotation=[-math.pi/2,0,0],allowConnections=False,pinOrderStatus='No verifiedlocalpin1/endview/connector model',sourceIds=['photo-2','official-docs']),dict(id='atom-dock-nine',type='ATOM-9P',centerMm=[0,-15,4.2],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Own4+5 visiblemale, no3Dpin1/hostmating approval',sourceIds=['photo-0','photo-3'])]
 groups=[group('front-cover-inspection',frontIds,[0,0,23],refs,'Own cover and printedpanel move rigid together, inspection only.'),group('rear-case-inspection',rearIds,[-28,0,-16],refs,'Own rearframe/cups/post/insets remain rigid in inspection; no real hiddenassembly procedure claimed.')]
 report=a.finish(groups);path=pathlib.Path(output)/'model.json';m=json.loads(path.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='own visible exterior and ports only',includedFunctionalResources=[dict(item='AtomicSPK mainbase',packageQuantity=1,modeledQuantity=1),dict(item='1W8ohm external speaker',packageQuantity=1,modeledQuantity=0,reason='Exact independentdimensions/depth/connection lead geometry not established; functional resource omitted, not consumable')],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='audio',label='3.5mm · 禁连',partId='audio-35-jack-body'),dict(id='tf',label='TF · 尚未接入客体',partId='tf-card-slot-metal-housing')];m['provenance'].update(cadStatus='No exactA098 CAD accepted; own-photo/drawing bounded exterior. CommonAtomicTypeA is related only and not used as exactboard.',sourceLicense='Generated geometry project code; manufacturer photos/drawing retain publisher rights, not relicensed projectMIT.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN coverage envelope plus source-visible port-edge fragments; actualPCBcount/continuity/layers unknown',guestExecution=False,physicalMating=False);write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir()),'Use empty directory';print(json.dumps(build(a.output),ensure_ascii=False))
