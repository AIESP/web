#!/usr/bin/env python3
"""A114 own-photo/drawing bounded appearance and one supplied terminal; no route."""
import argparse,json,math,pathlib,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as polygon_box
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-pwm-a114'
class PwmAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);adj=m.vertex_faces[m.faces.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);valid&=np.einsum('nkj,nj->nk',fn[idx],own)>math.cos(math.radians(35));normals=(fn[idx]*(m.area_faces[idx]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[np.abs(normals)<1e-12]=0;values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=[values[:,:3].min(axis=0).astype(float).tolist(),values[:,:3].max(axis=0).astype(float).tolist()],**extra));self.offset+=values.nbytes;return m,values

def tubeY(r,length,x,y,z):return cyl(r,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def contour(region):return list(region.exterior.coords)[:-1],[list(r.coords)[:-1]for r in region.interiors]
def build(output):
 a=PwmAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];shell='#9da49f';pcbTop=-1.4
 rear=box(24,48,10,z=-9,r=3).cut(box(21.3,45.3,8.6,z=-7.5,r=1.7));front=box(24,24,8,y=12,z=1,r=3).cut(box(21.3,24,6.8,y=10.9,z=.95,r=1.7))
 for x in[-8,8]:
  rear=rear.cut(cyl(2.4,15,x,-4,-10));front=front.cut(cyl(3.5,20,x,-4,-10));rear=rear.cut(cyl(1.55,.65,x,4,-9.01))
 rear=rear.cut(cyl(1.6,15,0,-12,-10));rear=rear.cut(cyl(3.0,4,y=12,z=-10).union(box(3.2,6,4,y=16,z=-10,r=1.5)))
 for x in[-10.3,10.3]:rear=rear.cut(box(1.2,5.5,4,x=x,y=9,z=-10,r=.1))
 for x in[-8,8]:
  for y in[-20,20]:rear=rear.cut(cyl(2.6,.5,x,y,-9.01))
 rear=rear.cut(box(6.3,3,2,y=-24,z=-.3,r=.3));mouth=box(19.4,6,8.3,y=23,z=-1.2,r=.35);front=front.cut(mouth);rear=rear.cut(mouth)
 a.add('case-rear',rear,'shell',shell,refs);a.add('case-front',front,'shell',shell,refs);rearIds=['case-rear'];frontIds=['case-front']
 for i,x in enumerate([-8,8]):
  name='dock-through-cup-'+str(i);a.add(name,cyl(3.45,9.2,x,-4,-7.5).cut(cyl(2.4,12,x,-4,-8)),'shell',shell,['dimensions','photo-0','photo-4']);rearIds.append(name)
  name='back-visible-gold-insert-'+str(i);a.add(name,cyl(1.35,.28,x,4,-8.98).cut(cyl(.72,.45,x,4,-9.05)),'fastener','#b19750',['photo-1','photo-5']);rearIds.append(name)
 for i,(x,y)in enumerate([(x,y)for x in[-8,8]for y in[-20,20]]):
  name='back-black-visible-inset-'+str(i);a.add(name,cyl(2.45,.23,x,y,-8.98),'source-visible-inset','#171b18',['photo-1','photo-5'],notes='Observed black face only; material/magnet/hidden function unknown.');rearIds.append(name)
 a.add('dock-center-open-post',cyl(2.2,4.4,0,-12,pcbTop).cut(cyl(1.35,6,0,-12,-2)),'shell',shell,['photo-0','photo-4']);rearIds.append('dock-center-open-post')
 a.add('dock-front-visible-head',cyl(1.65,1.2,0,-20.5,pcbTop),'fastener','#bac0b8',['photo-0','photo-4']);a.photo_surface('dock-front-head-own-photo',a.source_photo(0).name,circle(0,0,1.35),[0,-20.5,-.19],[11/800,0,399/800,0,11/800,1-619/800],['photo-0','dimensions'],notes='Clipped actual visible metal only; no invented standard drive/shank/thread.');a.derived[-1]['role']='fastener'
 board=polygon_box(-10,-22.1,10,21.7)
 for x in[-8,8]:board=board.difference(Point(x,-4).buffer(3.55,resolution=32))
 board=board.difference(Point(0,-12).buffer(2.3,resolution=32)).difference(Point(0,-20.5).buffer(.78,resolution=24));outline,holes=contour(board)
 a.pcb([20,43.8,.8],[0,-.2,-1.8],outline=[[x,y+.2]for x,y in outline],holes=[[[x,y+.2]for x,y in h]for h in holes],labelSide='back',labelSize=[10,2.3],labelOffset=[0,.2],color='#247052',notes='Estimated viewing coverage envelope, not related CommonPCB CAD. Cut-outs are omission/clearance regions, not measured manufactured board edges. Upperlayout/stack/layers unknown.')
 visible=board.intersection(polygon_box(-10,-22.05,10,-.6))
 for x,count,y0 in[(-8,4,-12.04),(8,5,-9.5)]:visible=visible.difference(polygon_box(x-1.25,y0-(count-1)*2.54-1.2,x+1.25,y0+1.2))
 visible=visible.difference(polygon_box(-4.15,-6.15,.15,-1.85)).difference(Point(0,-20.5).buffer(1.8,resolution=32)).buffer(-.035,join_style=2)
 for i,region in enumerate([visible]if visible.geom_type=='Polygon'else list(visible.geoms)):
  ring,cut=contour(region);a.photo_surface('pcb-known-lower-face-'+str(i),a.source_photo(0).name,ring,[0,0,pcbTop+.01],[11/800,0,399/800,0,11/800,1-400/800],['photo-0','dimensions'],holes=cut,notes='Own visible lowerPCB face only; UVapprox11px/mm, origin399/400px, uncertainty±.8mm. Components/cups/pins/head excluded; finite .035mm carrier edge margin, not whole-photo shrinking.')
 a.add('inductor-visible-body',box(4.1,4.1,2,x=-2,y=-4,z=pcbTop,r=.25),'component','#8c9588',['photo-0','photo-4']);a.photo_surface('inductor-own-top-face',a.source_photo(0).name,[[-1.9,-1.9],[1.9,-1.9],[1.9,1.9],[-1.9,1.9]],[-2,-4,.61],[11/800,0,376/800,0,11/800,1-447/800],['photo-0'],notes='Own visible component top; no regenerated marking, exact package/heights unknown.')
 a.add('capacitor-visible-can',cyl(2.65,6.5,6,2.3,pcbTop),'component','#a9b4aa',['photo-0','photo-4'],notes='Photo estimated diameter/height±.7/1.5mm, XY±1.2; source0 thinlip/oblique4 can, exact part unknown.');a.add('capacitor-visible-dark-top',cyl(2.52,.04,6,2.3,5.1),'component','#202a24',['photo-0','photo-4'])
 a.add('mosfet-visible-black-body',box(5.2,6,1.8,x=-5.7,y=4.8,z=pcbTop,r=.18),'component','#17201a',['photo-4','schematic']);a.add('mosfet-visible-neutral-flange',box(5.5,2.5,.28,x=-5.7,y=.65,z=pcbTop),'component','#b1b8af',['photo-4'])
 for side,x,count,y0 in [('left',-8,4,-12.04),('right',8,5,-9.5)]:
  a.add('atom-'+side+'-insulator',box(2.05,(count-1)*2.54+2.1,2,x=x,y=y0-(count-1)*2.54/2,z=pcbTop,r=.12),'connector','#18251e',['photo-0','photo-4'])
  for i in range(count):a.add('atom-'+side+'-male-pin-'+str(i),box(.55,.55,3.6,x=x,y=y0-i*2.54,z=.6),'contact','#c0ac65',['photo-0','photo-4'],notes='Own4+5 male arrangement; pose/pitchphotoestimate±.8mm, localpin1/host fit unknown.')
 housing=box(19,8,7.8,y=20,z=-1.2,r=.3)
 for i in range(4):housing=housing.cut(tubeY(1.48,5.2,(i-1.5)*3.96,19,2.5))
 a.add('ht396-main-housing',housing,'connector','#c08b44',['photo-2','photo-3','photo-6'])
 for i in range(4):a.add('ht396-main-contact-'+str(i),tubeY(.43,3.3,(i-1.5)*3.96,19,2.5),'contact','#c5ad67',['photo-2','photo-3'])
 a.add('ht396-top-neutral-bar',box(18,.75,.35,y=23.6,z=6.6),'connector','#b3b9ae',['photo-2','photo-3'],notes='Observed top bar only, hidden retaining geometry/material unknown.')
 frontIds.append(a.paper('top-pwm-paper',0,[276,150,519,392],[22,22],[0,12,9.015],radiusMm=.7,notes='Own near-square243x242px printed region;22x22mm±.6 appearance estimate, not exact CAD/photogrammetry. Oldgrille/currentcontinuouspaper revision relationship unknown.'))
 mx,my,mz=32,22,-1.5;mate=box(16.9,14,2,x=mx,y=my,z=mz-5.5,r=.35).union(box(16.9,7.2,9,x=mx,y=my+3.4,z=mz-3.5,r=.3)).union(box(16.9,3.3,4,x=mx,y=my-5.35,z=mz-5.5,r=.25))
 for dx in[-3.96,3.96]:mate=mate.union(cq.Workplane('YZ').polyline([(my-4.7,mz-3.5),(my+3,mz-3.5),(my+3,mz+5.5),(my+1,mz+5.5),(my-4.7,mz-.3)]).close().extrude(.75).translate((mx+dx-.375,0,0)))
 for i in range(4):
  x=mx+(i-1.5)*3.96;mate=mate.cut(cyl(1.30,3.6,x,my+3.4,.7)).cut(tubeY(1.15,3.4,x,my-7.1,mz-3.6))
 a.add('included-ht396-mate-visible-body',mate,'connector','#d7a265',['photo-6','official-docs'],notes='Own poster two sloped webs/four wire cavities/four screw wells.16.9x14x11mm estimate±1.5/2/2.5; separate inspection pose. Hidden jaws/contact routes/mating unknown.');mateIds=['included-ht396-mate-visible-body']
 for i,(px,py)in enumerate([(138,281),(158,273),(179,265),(197,257)]):
  x=mx+(i-1.5)*3.96;name='included-mate-visible-metal-'+str(i);a.add(name,cyl(.84,.25,x,my+3.4,.7),'fastener','#b9bdb5',['photo-6']);mateIds.append(name);name='included-mate-own-metal-face-'+str(i);a.photo_surface(name,a.source_photo(6).name,circle(0,0,.64),[x,my+3.4,.96],[5.4/800,0,px/800,0,5.4/800,1-py/800],['photo-6','official-docs'],notes='Own visible metal face crop only; drive standard/shank/clamp unknown.');a.derived[-1]['role']='fastener';mateIds.append(name)
 a.anchors=[dict(id='ht396-main',type='HT3.96-4P',centerMm=[0,24,2.5],rotation=[-math.pi/2,0,0],allowConnections=False,pinOrderStatus='schematic logicalnet known; localpin1/face mirror/depth unknown',sourceIds=['photo-2','schematic']),dict(id='atom-dock-nine',type='ATOM-9P',centerMm=[0,-15,4.2],rotation=[0,0,0],allowConnections=False,pinOrderStatus='4+5 visibleposts; localpin1/hostmating unknown',sourceIds=['photo-0','photo-4']),dict(id='included-mate-pose',type='HT3.96-4P-mate',centerMm=[mx,my-7,mz-3.6],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='Separate inspection; no localmapping/insertion approval',sourceIds=['photo-6'])]
 groups=[group('front-cover-inspection',frontIds,[0,0,23],refs,'Own cover and printedpanel rigid together; hidden disassembly unknown.'),group('rear-case-inspection',rearIds,[-28,0,-16],refs,'Own rear frame/cups/post/insets rigid together; inspection arrangement only.'),group('included-mate-inspection',mateIds,[15,12,8],['photo-6'],'Included functional terminal, not consumable or independentSKU.')]
 report=a.finish(groups);path=pathlib.Path(output)/'model.json';m=json.loads(path.read_text());m['manufacturerModuleDimensions']=m['dimensions'];m['dimensions']=dict(width=52.45,height=53,depth=18.015,unit='mm',scope='inspection-layout',notes='Includes suppliedmate in separate inspection pose; mainnominal24x48x18 remains manufacturerModuleDimensions.');m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='bounded visible exterior only',includedFunctionalResources=[dict(item='HT3.96-4P suppliedmate',packageQuantity=1,modeledQuantity=1,hiddenDetail='clamp/contact paths and mating tolerance unknown')],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='terminal',label='HT3.96 · 禁连',partId='ht396-main-housing'),dict(id='mate',label='随附端子 · 分离检查',partId='included-ht396-mate-visible-body')];m['provenance'].update(cadStatus='No exactA114 CAD accepted; generated own-photo/drawing bounded exterior, no relatedCommonPCB geometry used.',sourceLicense='Generated geometry project code; manufacturer photos/PDF retain publisher rights, not relicensed projectMIT.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN estimated coverage envelope, not true layout',guestExecution=False,physicalMating=False);write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir()),'Use empty directory';print(json.dumps(build(a.output),ensure_ascii=False))
