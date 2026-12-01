#!/usr/bin/env python3
"""Own M012 exterior and functional XT30 mate; all local pin1/fit paths disabled."""
import argparse,json,math,pathlib
import cadquery as cq,numpy as np,trimesh,cv2
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-stepmotor-m012'
class ModuleAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**kw):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);removed=int((m.area_faces<=1e-12).sum());m.update_faces(m.area_faces>1e-12);m.remove_unreferenced_vertices();m.merge_vertices();m.fix_normals();assert m.is_watertight and m.volume>0,(name,m.is_watertight,m.volume)
  adjacent=m.vertex_faces[m.faces.reshape(-1)];ok=adjacent>=0;idx=np.maximum(adjacent,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);candidate=fn[idx];ok&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));normals=(candidate*(m.area_faces[idx]*ok)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];assert np.isfinite(normals).all();normals[abs(normals)<1e-12]=0
  values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');actual=values[:,:3];bounds=np.stack([actual.min(axis=0),actual.max(axis=0)]).astype(float).tolist();self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,sourceIds=sourceIds,basis=basis,byteOffset=self.offset,vertexCount=len(values),boundsMm=bounds,**kw));self.offset+=values.nbytes;self.checks.append(dict(part=name,generatedZeroAreaTrianglesRemoved=removed,watertight=True,positiveVolumeMm3=float(m.volume),finiteUnitNormals=True,**{'pass':True}));return m,values
 def photo(self,name,texture,outline,center,uv,refs,holes=None,side='front',notes='Own source PCB face; photo registration estimate, hidden layout not inferred.'):
  self.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,notes=notes);self.derived[-1]['role']='pcb-surface';return name

def compound(items):return cq.Workplane('XY').newObject([cq.Compound.makeCompound([x.val()for x in items])])
def rect(w,h):return[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]
def rounded(w,h,r):
 return[[sx*(w/2-r)+r*math.cos(t),sy*(h/2-r)+r*math.sin(t)]for sx,sy,t0 in[(1,1,0),(-1,1,math.pi/2),(-1,-1,math.pi),(1,-1,math.pi*1.5)]for t in np.linspace(t0,t0+math.pi/2,9)]
def xbore(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def ybore(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=ModuleAsset(ID,output);frameParts=[];mainParts=[];cards=[];resource=[];refs=['official-docs','photo-0','photo-1']
 frame=box(54.2,54.2,9.4,r=3.8).cut(box(50.8,50.8,10,z=-.3,r=2.3))
 # Three independent source motor mouths on one side; real lower openings.
 for y in[13.9,-1.6,-16.1]:frame=frame.cut(box(7.0,12.8,7.0,x=-26.5,y=y,z=1.4,r=.3))
 frame=frame.cut(box(13.0,7.0,7.5,x=9.3,y=-26.6,z=1.2,r=.5))
 # Observed latch/window notches; no symmetric invented extra sockets.
 frame=frame.cut(box(4.0,8.0,3.6,x=26.6,y=0,z=5.9,r=.4)).cut(box(8.0,4.0,3.6,x=0,y=26.6,z=5.9,r=.4))
 a.add('case-grey-open-frame',frame,'shell','#818589',refs,notes='Own grey frame photo-bounded within official54.2 square. Hidden snapfits, wall-depth and lower rim estimates, not generic manufacturerCAD.');frameParts.append('case-grey-open-frame')
 for i,(x,y)in enumerate([(-17.6,-21.4),(17.6,-21.4),(-17.6,21.4),(17.6,21.4)]):
  name='case-visible-boss-'+str(i);q=cyl(1.55,7.8,x,y,.4).cut(cyl(.8,8.4,x,y,.1));a.add(name,q,'shell','#818589',['photo-1']);frameParts.append(name)
 # Exactly one observed main PCB, different source surfaces on its two faces.
 holes=[circle(x,y,1.45)for x in[-21.4,21.4]for y in[-21.1,21.1]]+[circle(x,y,.85)for x in[-17.6,17.6]for y in[-21.4,21.4]]
 a.pcb([50.4,50.4,1.2],[0,0,8.8],outline=rounded(50.4,50.4,2.8),holes=holes,labelSide='back',labelSize=[13,3.2],labelOffset=[-3.0,0],color='#d8dccf',notes='One source-visible mainPCB. White external and dark internal faces belong to this same board. Hidden MEGA328P location, routing and occluded components UNKNOWN; label is visualization coverage, not a second board.');mainParts.append('pcb-main')
 # Own source front PCB rectification. Crop is a projective source-derived texture,
 # not a whole-product/gray-plastic photograph. Bus footprint and sample ID omitted by finite face geometry.
 src=np.array(Image.open(a.source_photo(0)).convert('RGBA'));corners=np.float32([[118,351],[410,181],[699,405],[395,641]]);target=np.float32([[0,0],[600,0],[600,600],[0,600]]);H=cv2.getPerspectiveTransform(corners,target);warped=cv2.warpPerspective(src,H,(600,600),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));im=Image.fromarray(warped);alpha=Image.new('L',im.size,255);draw=ImageDraw.Draw(alpha)
 def pix(x,y):return((x+25.2)/50.4*600,(25.2-y)/50.4*600)
 for poly in holes:
  draw.polygon([pix(x,y)for x,y in poly],fill=0)
 # Actual bus footprint, metal heads and source's sample serial paper are separate.
 def blank(x0,y0,x1,y1):
  p0=pix(x0,y1);p1=pix(x1,y0);draw.rectangle([p0,p1],fill=0)
 blank(16.7,-19.6,23.6,19.6);blank(4.2,-24.5,22.8,-18.5)
 for x in[-17.6,17.6]:
  for y in[-21.4,21.4]:
   px,py=pix(x,y);r=1.48/50.4*600;draw.ellipse((px-r,py-r,px+r,py+r),fill=0)
 im.putalpha(alpha);im.save(a.out/'main-front-source.webp',lossless=True);a.textures.append(dict(file='main-front-source.webp',sourceId='photo-0',sourceProjectiveCornersPx=corners.tolist(),physicalSizeMm=[50.4,50.4],method='Own mainPCB face four-point source registration; bus footprint/sample serial paper/mounting holes excluded by finite face geometry; alpha is auxiliary. Photo lighting/metal appearance is uncalibrated. No whole-product stretch or fabricated serial.'))
 from shapely.geometry import Polygon
 from shapely.ops import unary_union
 frontCuts=holes+[[[16.7,-19.6],[23.6,-19.6],[23.6,19.6],[16.7,19.6]],[[4.2,-24.5],[22.8,-24.5],[22.8,-18.5],[4.2,-18.5]]]
 frontMerged=unary_union([Polygon(h).buffer(.02)if i<len(holes)else Polygon(h)for i,h in enumerate(frontCuts)]);frontHoles=[list(poly.exterior.coords)[:-1]for poly in frontMerged.geoms];assert all(not poly.interiors for poly in frontMerged.geoms)
 mainParts.append(a.photo('main-front-ink','main-front-source.webp',rounded(50.3,50.3,2.8),[0,0,9.407],[1/50.4,0,.5,0,1/50.4,.5],['photo-0','official-docs'],holes=frontHoles,notes='Only own source white external PCB surface. Uncalibrated perspective registration approx±2mm, lighting/metalappearance retained. Busfootprint andentiremanufacturer samplepaper excluded byfinitegeometry, not alphaonly. Sourceface excludes0.02mm additionalring at8physicalholes toavoid independentlyrounded f32clip-boundary overhang; no carrier repair/supporttestbuffer. No inventedreplacementidentity.'))
 # Interior source board face, clipped to carrier and with raised parts masked out.
 backHoles=holes.copy()
 def region(x,y,w,h):return[[px+x,py+y]for px,py in rect(w,h)]
 backHoles+=[region(-5.4,y,20.4,14.5)for y in[15.67,.62,-14.69]]+[region(20.3,0,6.0,38.7),region(10.0,.5,10.6,10.0),region(10.6,12.9,7.0,12),region(9.8,-10.2,8.0,7.6)]
 from shapely.geometry import Polygon
 from shapely.ops import unary_union
 merged=unary_union([Polygon(h)for h in backHoles]);backHoles=[list(poly.exterior.coords)[:-1]for poly in(merged.geoms if merged.geom_type=='MultiPolygon'else[merged])];assert all(not poly.interiors for poly in(merged.geoms if merged.geom_type=='MultiPolygon'else[merged]))
 mainParts.append(a.photo('main-back-visible-source',a.source_photo(1).name,rounded(49.8,49.8,2.8),[0,0,8.193],[-9.7/800,0,.5,0,9.7/800,.5],['photo-1','official-docs'],holes=backHoles,side='back',notes='Clipped actual dark internal mainPCB face. Known protrusions excluded, occluded areas not filled with fictional circuitry. UNKNOWN mainboard label independently retained.'))
 for i,(x,y)in enumerate([(-17.6,-21.4),(17.6,-21.4),(-17.6,21.4),(17.6,21.4)]):
  q=cyl(1.2,.35,x,y,9.4).cut(box(1.5,.35,.2,x=x,y=y,z=9.62));name='main-visible-metal-head-'+str(i);a.add(name,q,'fastener','#aeb7b4',['photo-0','photo-1']);mainParts.append(name)
 # Real through-stack bus:30male and30independent female cavities.
 base=box(5.5,38.5,.7,x=20.3,z=9.4,r=.18);lower=box(5.5,38.5,6.35,x=20.3,z=1.85,r=.18);male=[];female=[]
 for row in range(2):
  for j in range(15):
   x=20.3+(row-.5)*2.54;y=(j-7)*2.54
   male.append(box(.62,.62,2.7,x=x,y=y,z=10.1));lower=lower.cut(box(1.25,1.25,4.0,x=x,y=y,z=1.7,r=.1));female.append(box(.52,.52,2.3,x=x,y=y,z=5.4))
 a.add('m5bus-male-carrier',base,'connector','#171e1b',['photo-0']);mainParts.append('m5bus-male-carrier')
 a.add('m5bus-female-housing-30-openings',lower,'connector','#171e1b',['photo-1']);mainParts.append('m5bus-female-housing-30-openings')
 a.add('m5bus-male-contacts-30',compound(male),'contact','#ae9c68',['photo-0','official-docs'],notes='Exactly2rows×15observed contacts.2.54pitch estimate fromown source, local numberedpin1 not certified.');mainParts.append('m5bus-male-contacts-30')
 a.add('m5bus-female-contacts-30',compound(female),'contact','#ad9b69',['photo-1']);mainParts.append('m5bus-female-contacts-30')
 # Three independently visible purple carrier cards and raisedDRV8825 packages.
 for ci,y in enumerate([15.67,.62,-14.69]):
  parts=[];x=-5.4;pid='drv-card-'+str(ci)
  a.pcb([20.0,14.2,.8],[x,y,3.05],id=pid,outline=rounded(20,14.2,.6),labelSide='front',labelSize=[10,2],labelOffset=[0,0],color='#773798',notes='Actual one of3visibleDRV8825 purple daughterPCBs. Backside routing and true standoff depth UNKNOWN; observed board count is separate from unknown layout.');parts.append(pid)
  chipx=-1.5;potx=-12.3;poty=y+2.6
  h=[region(chipx-x,0,5.8,10),region(potx-x,poty-y,4.5,4.5)]
  uv=[-9.7/800,0,.5-9.7*x/800,0,9.7/800,.5+9.7*y/800]
  parts.append(a.photo(pid+'-own-purple-source',a.source_photo(1).name,rounded(19.8,14,.6),[x,y,2.642],uv,['photo-1','official-docs'],holes=h,side='back',notes='Own corresponding purplePCB area only. RaisedDRV8825/pot regions excluded from face, no full board-layout inference.'))
  a.add(pid+'-drv8825-body',box(4.0,9.0,1.05,x=chipx,y=y,z=1.6,r=.1),'ic','#252827',['photo-1','official-docs'],notes='Own actual source-visible driver package estimate; this is not the hidden MEGA328 MCU.');parts.append(pid+'-drv8825-body')
  leads=[]
  for side in[-1,1]:
   for j in range(14):leads.append(box(.78,.27,.28,x=chipx+side*2.3,y=y+(j-6.5)*.6,z=2.26))
  a.add(pid+'-drv8825-metal-leads',compound(leads),'contact','#b6bebc',['photo-1'],notes='28packageleads represented fromsource driver package; geometry thickness estimated, no pin1 routing accepted.');parts.append(pid+'-drv8825-metal-leads')
  a.add(pid+'-trim-base',box(4.0,4.0,1.25,x=potx,y=poty,z=1.4,r=.15),'component','#a7aca6',['photo-1']);parts.append(pid+'-trim-base')
  disk=cyl(1.55,.35,potx,poty,1.05).cut(box(2.25,.32,.25,x=potx,y=poty,z=1.0));a.add(pid+'-trim-metal-face',disk,'fastener','#b4bcb8',['photo-1'],notes='Visible source trimmer face and narrow slot; no guest trimcontrol/currentlimit simulation.');parts.append(pid+'-trim-metal-face')
  hdr=[];pads=[]
  for sy in[-1,1]:
   hdr.append(box(20,2.1,4.7,x=x,y=y+sy*6.0,z=3.45,r=.1))
   for j in range(8):
    px=x+(j-3.5)*2.54;py=y+sy*6.0;pads.append(cyl(.65,.18,px,py,2.47).cut(cyl(.26,.35,px,py,2.4)))
  a.add(pid+'-two-carrier-strips',compound(hdr),'connector','#1b211e',['photo-1']);parts.append(pid+'-two-carrier-strips')
  a.add(pid+'-visible-plated-pads-16',compound(pads),'contact','#aeb7b2',['photo-1']);parts.append(pid+'-visible-plated-pads-16');cards.append((pid,parts))
 # Known visible power conversion, distinct from the hidden MEGA328P.
 a.add('lm2596s-visible-regulator',box(9.0,9.0,3.1,x=10.0,y=.5,z=4.8,r=.2),'regulator','#242927',['photo-1','schematic'],notes='LM2596SX-5.0 regulator visible/source-schematic identified; NEVER a MCU or guest processor.');mainParts.append('lm2596s-visible-regulator')
 a.add('lm2596s-metal-tab',box(1.1,9.4,.7,x=15.05,y=.5,z=6.65),'contact','#a4adab',['photo-1']);mainParts.append('lm2596s-metal-tab')
 a.add('visible-330-inductor',box(7.1,6.6,3.2,x=9.8,y=-10.2,z=4.6,r=.4),'component','#777f7d',['photo-1']);mainParts.append('visible-330-inductor')
 # Electrolytic is source-visible lying parallel toPCB, not a tall invented tower.
 q=ybore(2.65,10.8,10.7,7.5,5.5);a.add('visible-electrolytic-lying-cylinder',q,'component','#17211e',['photo-1'],notes='Own source-visible100uF35V body lies alongboard tofitthinmodule; package curvature approximate, curved printing omitted.');mainParts.append('visible-electrolytic-lying-cylinder')
 a.add('visible-electrolytic-metal-end',ybore(2.4,.2,10.7,7.4,5.5),'contact','#b7beb8',['photo-1']);mainParts.append('visible-electrolytic-metal-end')
 # Three source closed-roof motor sockets, not generalGrove models.
 for i,y in enumerate([13.9,-1.6,-16.1]):
  name='motor-hy4-'+str(i);housing=box(6.7,11.4,6.1,x=-23.55,y=y,z=1.8,r=.25).cut(box(4.8,9.0,3.9,x=-25.0,y=y,z=2.8,r=.12));a.add(name+'-closed-roof-housing',housing,'connector','#e3e5e0',['photo-1','official-docs'],notes='ActualHY2.0-4P motorcoil socket, own closedroof shape. NoGrove orQwiic electrical identity.');mainParts.append(name+'-closed-roof-housing')
  a.add(name+'-dark-rear',box(.25,8.9,3.8,x=-22.5,y=y,z=2.85),'connector','#28312c',['photo-1']);mainParts.append(name+'-dark-rear')
  cs=[box(3.0,.45,.45,x=-24.0,y=y+(j-1.5)*2,z=4.6)for j in range(4)];a.add(name+'-contacts-four',compound(cs),'contact','#b2b8b3',['photo-1']);mainParts.append(name+'-contacts-four')
 # Source XT30 module socket and included functionalmate are distinct resources.
 for name,x,y,z,included in [('xt30-input',9.3,-22.6,2.0,False),('included-xt30-mate',36.0,-10.0,1.0,True)]:
  w=11.4 if not included else 10.2;depth=8.4 if not included else 7.6;h=6.8
  q=box(w,depth,h,x=x,y=y,z=z,r=.8)
  # Source-visible module has one shared keyed opening, not two isolated bores.
  if not included:
   inner=[[-4.75,.85],[4.75,.85],[4.75,5.15],[3.55,5.95],[-4.75,5.95]]
   q=q.cut(cq.Workplane('XZ').polyline(inner).close().extrude(6.8).translate((x,y-depth/2+6.6,z)))
  else:
   # Own hero shows the solder side with two recessed cup exits. Opposite matingface remains unknown.
   for sx in[-1,1]:q=q.cut(cq.Workplane('XZ').rect(3.8,4.5).extrude(depth+.4).edges('|Y').fillet(.5).translate((x+sx*2.6,y+depth/2+.2,z+3.3)))
  a.add(name+'-yellow-keyed-housing',q,'connector','#e3b31e',['photo-0','photo-3'],notes='Own source-visible yellow2polehousing. Maininput hasone sharedkey-shapedmouth; resource showsrecessedsolderside. Exactvendor/mirror/cavitydepth/oppositematingface uncertain; parked resource not fit-certified.');parts=resource if included else mainParts;parts.append(name+'-yellow-keyed-housing')
  rims=[]
  for sx in[-1,1]:
   front=y-depth/2+4.3 if not included else y-depth/2-2.0
   length=2.4 if not included else 3.3
   q=ybore(1.19,length,x+sx*2.6,front,z+3.3).cut(ybore(.82,length+.4,x+sx*2.6,front-.2,z+3.3))
   if included:q=q.cut(box(2.6,1.8,1.2,x=x+sx*2.6,y=front+.7,z=z+3.8))
   rims.append(q)
  contactName=name+('-gold-two-solder-cups'if included else'-gold-two-cavity-contacts')
  a.add(contactName,compound(rims),'contact','#b19b4b',['photo-0','photo-3'],notes='Ownsource2deepinputcontacts or2protrudinghollowsoldercups. Solder-side visualization doesnot establishoppositereal matingcontact geometry/polarity.');parts.append(contactName)
 a.anchors=[dict(id='m5bus-stack',type='M5-Bus-30',centerMm=[20.3,0,12.8],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Logicaltableknown, physical3Dlocalpin1/mirror/hostmapping notcertified',sourceIds=['official-docs','photo-0','photo-1'])]+[dict(id='motor-'+str(i),type='HY2.0-4P-motor',centerMm=[-26.9,y,4.6],rotation=[0,-math.pi/2,0],allowConnections=False,pinOrderStatus='Coilnettable1B/1A/2A/2Bknown; localinsertionpin1notverified, neverGrove/Qwiic',sourceIds=['official-docs','schematic','photo-1'])for i,y in enumerate([13.9,-1.6,-16.1])]+[dict(id='xt30-power',type='XT30-DC-input',centerMm=[9.3,-26.8,5.3],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='9–24Vinputknown,localpolarity/keying/insertionnotverified',sourceIds=['official-docs','schematic','photo-0']),dict(id='included-xt30-mate',type='XT30-functional-mate',centerMm=[36,-13.8,4.3],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='Ownincludedresource solder-side; actualoppositematingface/localpolarity/fitunknown',sourceIds=['photo-3'])]
 groups=[group('case-inspection',frameParts,[0,0,20],refs,'Openframe alone, estimated inspection transform not manufacturing disassembly.'),group('mainboard-inspection',mainParts,[0,0,5],refs,'One double-sidedmainboard andfixedcomponents; hiddenMCU not guessed.')]+[group(pid+'-inspection',parts,[0,0,-18-8*i],['photo-1'],'Source-visible driverdaughtercard inspected separately; hiddenrouting/standoffdepth unknown.')for i,(pid,parts)in enumerate(cards)]+[group('included-mate-inspection',resource,[7,0,4],['photo-3'],'Included functionalmate kept visible; separate parked resource, nophysicalmating certification.')]
 report=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['provenance'].update(cadStatus='OwnM012 photo/officialdimension generated geometry. NoexactnativeCAD accepted fromactualcomplete1002entryhardwaretree.',sourceLicense='Generated geometry inproject; manufacturerphotos retain publisher rights, not relicensedprojectMIT. Firmwarefacts are sourced without copyingGPLcode into model.',reproducer=dict(file='tools/rebuild-m012-stepmotor.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,mainBoardCount=1,driverDaughterBoards=3,hiddenMCULocation='UNKNOWN, neverregulator',guestExecution=False,physicalMating=False);m['presentation']['focusTargets']=[dict(id='unknown',label='主板 UNKNOWN · 展开查看',partId='pcb-main-unknown-back'),dict(id='motor-port',label='电机端口 · 禁连',partId='motor-hy4-0-closed-roof-housing'),dict(id='included-mate',label='随附 XT30 功能件',partId='included-xt30-mate-yellow-keyed-housing')];m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Own-sourceboundedvisiblemainmodule',includedFunctionalResources=[dict(item='M012mainmodule',packageQuantity=1,modeledQuantity=1,hiddenDetail='HiddenMCU/routing/matingunknown'),dict(item='XT30functionalpower-mate',packageQuantity=1,modeledQuantity=1,hiddenDetail='Included perownofficialherophoto; physicalpin1/key/polarity/insertionunverified, parkedseparately')],controllerIncluded=False,noBehaviorImplemented=True);m['dimensionsScope']='Official54.2×54.2×12.8 appliesmainmoduleonly. IncludedXT30functionalresourceparkedbeside; actualcomplete-sceneresourceboundsmustbereportedseparately.';write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Useemptyoutput';print(json.dumps(build(args.output),ensure_ascii=False))
