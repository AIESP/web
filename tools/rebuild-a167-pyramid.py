#!/usr/bin/env python3
"""Own A167 source-bounded exterior; no related Pyramid CAD or guest route."""
import argparse,json,math,pathlib
import cadquery as cq,numpy as np,trimesh
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-voice-pyramid-a167'
class PyramidAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**kw):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q)
  removed=int((m.area_faces<=1e-12).sum());m.update_faces(m.area_faces>1e-12);m.remove_unreferenced_vertices();m.merge_vertices();m.fix_normals();assert m.is_watertight and m.volume>0,(name,m.is_watertight,m.volume);self.checks.append(dict(part=name,generatedZeroAreaTrianglesRemoved=removed,remainingCoordinatesUnscaled=True,watertight=True,positiveVolumeMm3=float(m.volume),**{'pass':True}))
  adjacent=m.vertex_faces[m.faces.reshape(-1)];ok=adjacent>=0;idx=np.maximum(adjacent,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);candidate=fn[idx];ok&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));normals=(candidate*(m.area_faces[idx]*ok)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None]
  assert np.isfinite(normals).all()and np.max(abs(np.linalg.norm(normals,axis=1)-1))<1e-8,name
  normals[abs(normals)<1e-12]=0
  values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');actual=values[:,:3];bounds=np.stack([actual.min(axis=0),actual.max(axis=0)]).astype(float).tolist();self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,sourceIds=sourceIds,basis=basis,byteOffset=self.offset,vertexCount=len(values),boundsMm=bounds,**kw));self.offset+=values.nbytes;return m,values
def loft(w0,w1,z0,z1):return cq.Workplane('XY').workplane(offset=z0).rect(w0,w0).workplane(offset=z1-z0).rect(w1,w1).loft(combine=True)
def tunnelY(w,h,length,x,y,z,r=.3):return box(w,h,length,r=r).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def profile_revolve(points):
 m=trimesh.creation.revolve(np.array(points,dtype=float),sections=96)
 m.update_faces(m.nondegenerate_faces());m.remove_unreferenced_vertices();m.merge_vertices();m.fix_normals();assert m.is_watertight and m.volume>0;return m
def build(output):
 a=PyramidAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-7','photo-9'];white='#d9dcda'
 # Own drawing: lowest black foot0, white roof54.7, male tips56.7mm.
 shell=loft(83.6,29.8,5.0,54.7)
 shell=shell.edges().fillet(.6).cut(loft(79.2,25.4,4.9,52.7))
 shell=shell.cut(box(26.4,26.4,12,z=48.7,r=2.4))
 base=box(83.6,83.6,2.2,z=3.8,r=3.5)
 # Visible shallow waist indentations belong to the four lower edges only.
 for angle in [0,90,180,270]:
  notch=cq.Workplane('XY').ellipse(34,6).extrude(12).translate((0,-44.4,-.1)).rotate((0,0,0),(0,0,1),angle)
  shell=shell.cut(notch);base=base.cut(notch)
 # Source-visible front port recess; vertical mounting details remain estimates.
 portWindow=box(16.7,14,17,y=-39,z=3.5,r=1.0);shell=shell.cut(portWindow);base=base.cut(portWindow)
 for x in [-35,35]:
  for y in [-35,35]:base=base.cut(cyl(1.25,8,x,y,1.5))
 for x in [-20.2,20.2]:
  for y in [-29.8,29.8]:base=base.cut(cyl(1.95,.8,x,y,3.5))
 base=base.cut(cyl(17.4,7,z=2))
 # Source microphone aperture; no second hidden microphone is guessed by symmetry.
 shell=shell.cut(cyl(.28,7,y=20.4,z=46))
 guideMeshes=[]
 for i,(sx,sy)in enumerate([(-1,-1),(1,-1),(-1,1),(1,1)]):
  v=np.array([sx*.368,sy*.368,-math.sqrt(1-2*.368**2)]);normal=np.array([sx*.603,sy*.603,.522]);normal/=np.linalg.norm(normal);u=np.cross(v,normal);u/=np.linalg.norm(u)
  center=np.array([sx*27.6,sy*27.6,54.7-(27.6-14.9)*49.7/26.9]);plane=cq.Plane(origin=tuple(center-normal*2.0),xDir=tuple(u),normal=tuple(normal))
  cut=cq.Workplane(plane).slot2D(22.0,2.5,90).extrude(4.0);shell=shell.cut(cut)
  guide=cq.Workplane(cq.Plane(origin=tuple(center-normal*.65),xDir=tuple(u),normal=tuple(normal))).slot2D(21.5,2.1,90).extrude(.7)
  name='rgb-source-visible-guide-'+str(i);a.add(name,guide,'optical-window','#899b97',['photo-0','photo-7','dimensions'],notes='Own four source slots. Neutral unlit guide; no fabricated guest RGB output. Sloped corner pose and hidden depth are estimates±1.5mm.');guideMeshes.append(name)
 # Trace only the molded M5 mark from this exact drawing, not a font or gray photo.
 import fitz,cv2
 page=fitz.open(a.src/'reference-dimensions.pdf')[0];pix=page.get_pixmap(matrix=fitz.Matrix(4,4),alpha=False);drawing=np.frombuffer(pix.samples,dtype=np.uint8).reshape(pix.height,pix.width,3);cut=cv2.cvtColor(drawing[1375:1440,2848:2940],cv2.COLOR_RGB2GRAY);contours,hierarchy=cv2.findContours(np.uint8(cut<120)*255,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE);engraved=0
 for index,c in enumerate(contours):
  if hierarchy[0,index,3]!=-1 or cv2.contourArea(c)<8:continue
  def ring(poly):
   pts=cv2.approxPolyDP(poly,.25,True)[:,0,:];return[(-(float(x)-46)*83.6/668,(32.5-float(y))*83.6/668+28.0)for x,y in pts]
  from shapely.geometry import Polygon
  holes=[ring(contours[j])for j,h in enumerate(hierarchy[0])if h[3]==index and cv2.contourArea(contours[j])>3]
  repaired=Polygon(ring(c),holes).buffer(0)
  for poly in[repaired]if repaired.geom_type=='Polygon'else repaired.geoms:
   if poly.area<.02:continue
   q=cq.Workplane('XY').polyline(list(poly.exterior.coords)[:-1]).close()
   for inner in poly.interiors:q=q.polyline(list(inner.coords)[:-1]).close()
   base=base.cut(q.extrude(.18).translate((0,0,3.79)));engraved+=1
 assert engraved>=2,engraved
 a.add('case-pyramid-cover',shell,'shell',white,refs,notes='Own photo/drawing bounded hollow envelope. Hidden wall thickness/roof underside unverified, not exact manufacturerCAD.')
 a.add('case-base-rim',base,'shell',white,['photo-4','photo-6','photo-8','dimensions'])
 cover=['case-pyramid-cover']+guideMeshes;baseParts=['case-base-rim']
 # Four observed footpods and black pads, not inferred screw multiplicity.
 for i,(sx,sy)in enumerate([(-1,-1),(1,-1),(-1,1),(1,1)]):
  x,y=sx*27,sy*27;angle=-45 if sx==sy else 45
  pod=box(18.0,15.0,3.0,z=1.0,r=4.2).rotate((0,0,0),(0,0,1),angle).translate((x,y,0));pod=pod.cut(cyl(1.95,4.4,sx*20.2,sy*29.8,-.1));name='footpod-'+str(i);a.add(name,pod,'shell',white,['photo-6','photo-8','dimensions'],notes='Visible footpod envelope; attachment/hidden split unverified.');baseParts.append(name)
  pad=box(11.6,4.0,1.0,z=0,r=1.95).rotate((0,0,0),(0,0,1),angle).translate((x,y,0));name='black-footpad-'+str(i);a.add(name,pad,'source-visible-inset','#171b19',['photo-6','photo-8']);baseParts.append(name)
  xg,yg=sx*35,sy*35;name='gold-visible-insert-'+str(i);a.add(name,cyl(2.05,.45,xg,yg,3.75).cut(cyl(1.2,.8,xg,yg,3.6)),'fastener','#b9a14f',['photo-4','photo-6','photo-8'],notes='Visible annular gold surface and actual bore; no hidden thread/fastener length certified.');baseParts.append(name)
  xh,yh=sx*20.2,sy*29.8;name='bottom-visible-head-'+str(i);a.add(name,cyl(1.65,.5,xh,yh,3.6),'fastener','#aeb6b1',['photo-8']);baseParts.append(name)
  # Clip only each own metal face, not surrounding gray plastic or a guessed drive.
  px,py=(421 if sx<0 else 780),(866 if sy<0 else 333);name='bottom-own-metal-face-'+str(i)
  a.photo_surface(name,a.source_photo(8).name,circle(0,0,1.45),[xh,yh,3.59],[8.91/1200,0,px/1200,0,8.91/1200,1-py/1200],['photo-8','dimensions'],side='back',notes='Own photographed metal face only; exact drive geometry/hidden shank unverified.');a.derived[-1]['role']='fastener';baseParts.append(name)
 # Real visible speaker cone/dome volumes; hidden acoustic package remains unknown.
 surround=profile_revolve([[8.0,8.8],[10.2,8.7],[13.2,5.8],[15.2,4.4],[16.7,4.4],[17.1,4.9],[17.1,6.0],[15.2,6.1],[12.8,8.3],[10,10.2],[8.0,10.2],[8.0,8.8]])
 a.add('speaker-visible-cone-surround',surround,'speaker','#111715',['photo-4','photo-6','photo-8'],notes='Own source-visible cone/surround profile approximation; not acoustic compliance or rated power geometry.');baseParts.append('speaker-visible-cone-surround')
 dome=profile_revolve([[0,3.5],[2,3.7],[4,4.3],[6,5.5],[7.5,7.2],[8,8.9],[8,9.5],[0,9.5],[0,3.5]])
 a.add('speaker-visible-dome',dome,'speaker','#0e1412',['photo-8'],notes='Source-visible curved dome; approximate profile, no hidden speaker motor reconstructed.');baseParts.append('speaker-visible-dome')
 # Bottom product printing is on separate source paper, not the gray molded plate.
 p1=a.paper('bottom-voice-paper',8,[301,469,409,733],[12.2,29.6],[-27.6,0,3.785],rotation=(0,math.pi,0),radiusMm=.5,notes='Own bottom paper region only, independently supported by base rim. Source lighting retained; not grayscale molded-plastic texture.');baseParts.append(p1)
 p2=a.paper('bottom-features-paper',8,[792,467,903,731],[12.4,29.6],[27.6,0,3.785],rotation=(0,math.pi,0),radiusMm=.5,notes='Own bottom six printed tiles; rounded-alpha gaps retained by a product-local mask after crop.');baseParts.append(p2)
 # The six separate tile gaps are physical gray plastic, not a white combined sheet.
 from PIL import Image,ImageDraw
 paperPath=a.out/'bottom-features-paper.webp';im=Image.open(paperPath).convert('RGBA');alpha=Image.new('L',im.size,0);draw=ImageDraw.Draw(alpha)
 for x0,x1 in [(1,52),(59,109)]:
  for y0,y1 in [(1,85),(94,169),(178,262)]:draw.rounded_rectangle((x0,y0,x1,y1),radius=5,fill=255)
 im.putalpha(alpha);im.save(paperPath,lossless=True);a.textures[-1]['alpha']='Six own rounded paper tiles; inter-tile gray gaps transparent, no whole plastic photo.'
 # Dock floor is an observed support envelope; uncertain ONLYDATA fold omitted.
 floor=box(25.7,25.7,.6,z=48.6,r=2.0);a.add('dock-visible-floor',floor,'shell',white,['photo-0','photo-7','dimensions'],notes='Own recessed floor support estimate; not a flat white apron over the folded label transition.');cover.append('dock-visible-floor')
 paper=a.paper('dock-rgb-paper',7,[556,514,678,693],[11.7,17.2],[0,0,49.215],radiusMm=.1,notes='Only actual main RGB/pin table on observed dock floor. Own fold tail693..748 remains in original reference only, generated fold/roof transition omitted as unknown.');cover.append(paper)
 for side,x,count,y0 in [('left',-7.62,4,0),('right',7.62,5,2.54)]:
  name='atom-'+side+'-carrier';a.add(name,box(2.25,(count-1)*2.54+2.25,3.0,x=x,y=y0-(count-1)*2.54/2,z=49.2,r=.12),'connector','#161d19',['photo-0','photo-7'],notes='Own4+5 source visible carrier. Pitch/location estimate, physicalpin1/mating not certified.');cover.append(name)
  for j in range(count):
   name='atom-'+side+'-male-'+str(j);a.add(name,box(.55,.55,4.5,x=x,y=y0-j*2.54,z=52.2),'contact','#b3a46a',['photo-0','photo-7','dimensions']);cover.append(name)
 # Unknown coverage layer remains separate from observed floor; no actual PCB count inferred.
 a.pcb([24,24,.8],[0,0,14.0],labelSide='back',labelSize=[17,3.5],color='#405b4b',notes='UNKNOWN visualization coverage layer only; actual board-count/outline/layers/components not established. Its14mm height is chosen solely as an interior UNKNOWN inspection coverage plane, not an actual physical board location/count.')
 # Source-visible closed-roof HY4 and hollow USB power mouths, all no-connect.
 housing=box(13.4,7.4,7.0,y=-34.5,z=5.7,r=.35).cut(box(10.8,6.5,4.5,y=-36.2,z=7.0,r=.2))
 a.add('hy4-source-housing',housing,'connector','#e1e3df',['photo-9','photo-1'],notes='Own closed-roof four-contact housing estimate, not borrowed genericopen-roof variant. Exact vendor/keying/insertion depth unknown.');baseParts.append('hy4-source-housing')
 a.add('hy4-source-dark-rear',box(10.7,.35,4.4,y=-31.4,z=7.05),'connector','#252c29',['photo-9']);baseParts.append('hy4-source-dark-rear')
 for i in range(4):
  name='hy4-visible-contact-'+str(i);a.add(name,box(.45,3.6,.45,x=(i-1.5)*2.0,y=-35.2,z=9.2),'contact','#b9beb9',['photo-9']);baseParts.append(name)
 sleeve=tunnelY(9.1,3.6,3.8,0,-38.3,15.6,r=1.75).cut(tunnelY(8.15,2.55,4.2,0,-38.4,15.6,r=1.24))
 a.add('usb-c-source-sleeve',sleeve,'connector','#aeb9b4',['photo-9'],notes='Own visible power-port sleeve; source-bounded mouth and hidden depth estimate, no USBdata/PD model.');baseParts.append('usb-c-source-sleeve')
 a.add('usb-c-dark-rear',box(8.1,.3,2.5,y=-34.35,z=14.35),'connector','#171d1b',['photo-9']);baseParts.append('usb-c-dark-rear')
 a.add('usb-c-source-tongue',box(6.2,2.9,.55,y=-36.6,z=15.30),'connector','#27312c',['photo-9']);baseParts.append('usb-c-source-tongue')
 a.anchors=[dict(id='atom-dock-nine',type='ATOM9',centerMm=[0,-2.54,56.7],rotation=[0,0,0],allowConnections=False,pinOrderStatus='own4+5 topology; localpin1/hostmirror/mating unverified',sourceIds=['photo-7','official-docs']),dict(id='hy4-input',type='HY2.0-4P',centerMm=[0,-38.25,9.2],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='Source front view SCL/SDA/5V/GND known; physical pin1/keying/insertion unverified',sourceIds=['photo-9','official-docs']),dict(id='usb-power-input',type='USB-C',centerMm=[0,-38.3,15.6],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='Power input only; no data/PD/current or mating approval',sourceIds=['photo-9','official-docs'])]
 groups=[group('cover-inspection',cover,[0,0,38],refs,'Estimated cover/floor/dock hardware inspection group, not a certified disassembly sequence.'),group('bottom-inspection',baseParts,[0,0,-24],['photo-4','photo-6','photo-8'],'Bottom rim/speaker/feet/connectors move together; hidden board arrangement remains unknown.')]
 report=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['provenance'].update(cadStatus='No exactA167 manufacturerCAD accepted in complete1002-entry hardwaretree; own-photo/drawing generated bounded geometry.',sourceLicense='Generated geometry in project; manufacturer photographs/PDF retain publisher rights, not relicensed projectMIT.',reproducer=dict(file='tools/rebuild-a167-pyramid.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN coverage envelope; actual PCB count/layout not inferred',guestExecution=False,physicalMating=False,foldedOnlyDataTailModeled=False);m['presentation']['focusTargets']=[dict(id='unknown',label='内部 UNKNOWN · 展开查看',partId='pcb-main-unknown-back'),dict(id='ports',label='电源/I2C口 · 禁连',partId='hy4-source-housing')];m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='bounded own-source visible exterior',includedFunctionalResources=[dict(item='Voice Pyramid base',packageQuantity=1,modeledQuantity=1,hiddenDetail='internal boards/electronics/ONLYDATA foldedtail/hidden mating unknown')],controllerIncluded=False,noBehaviorImplemented=True);write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output),ensure_ascii=False))
