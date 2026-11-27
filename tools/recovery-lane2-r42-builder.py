#!/usr/bin/env python3
"""Offline, source-gated five-SKU recovery builder; new approximation, not old CAD.

No network. Public retained source bytes must match the prepared plan. Exact
target photographs and independent dimension drawings determine each recipe;
shared primitive code does not transfer board topology, pin1 or fit between SKUs.
Current source-review/calibration is mandatory. Stage0 code is unvalidated until
fresh sources, every-output reproduction, actual Three and new CPU reviews run.
"""
import argparse,importlib.util,json,math
from pathlib import Path
import cadquery as cq
import cv2,numpy as np,trimesh
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('lane2common',Path(__file__).with_name('accessory-model-lane2-common.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
box=c.box;cylinder=c.cylinder
IDS={'M127':'m5stack-module-dual-kmeter-m127','M148':'m5stack-module-lorawan-eu868-m148','A014-C-V13':'m5stack-base-m5go-bottom2-v13-a014-c-v13','M036':'m5stack-module-bldc-driver-m036','M031-B':'m5stack-module-comx-nbiot-m031-b'}
METAL=dict(metalness=.75,roughness=.32)
def group(name,parts,offset,note):return dict(id=name,parts=parts,offsetMm=offset,sourceIds=['docs'],notes=note)
def add(b,name,g,role='component',color='#252b26',src=None,**kw):return b.add(name,g,role,color,src or['docs'],'drawing-photo-reconstruction',**kw)
def axis_cyl(r,h,origin,d=(0,0,1),inner=0):
 g=cylinder(r,h)
 if inner:g=g.cut(cylinder(inner,h+.2,-.1))
 if d==(0,1,0):g=g.rotate((0,0,0),(1,0,0),-90)
 elif d==(0,-1,0):g=g.rotate((0,0,0),(1,0,0),90)
 elif d==(1,0,0):g=g.rotate((0,0,0),(0,1,0),90)
 elif d==(-1,0,0):g=g.rotate((0,0,0),(0,1,0),-90)
 return g.translate(origin)
def screw(b,name,x,y,z,r=1.5):
 return add(b,name,cylinder(r,.5,z,x,y).cut(box(r*1.2,.4,.3,z+.25,y,x)),'fastener','#aeb4ab',['docs'],material=METAL,notes='Observed fitted head; coarse visible diameter/depth only. Hidden thread/shaft unknown, not inferred from loose bundled screws.')
def mbus(b,r):
 p=[];x=r['mbus']['centerXMm'];pitch=r['mbus']['pitchMm'];z=r['pcbTopZ'];p.append(add(b,'mbus-male-insulator',box(5.08,38.1,2.2,z,0,x),'connector','#252923',['docs','mbus-guide'],notes='Own independently measured target pin-block datum; no shared20.9mm default. Footprint profile/height remain bounded estimates, localpin1/mating disabled.'))
 for row,xx in enumerate([x-1.27,x+1.27]):
  feet=[]
  for col in range(15):
   y=(col-7)*pitch;p.append(add(b,f'mbus-male-pin-{row}-{col}',box(.64,.64,r['maleTipZ']-z,z,y,xx),'contact','#b9a66d',['docs','mbus-guide'],material=METAL));feet.append(c.mesh(box(1.6,1.4,.14,z,y,x+(-3 if row==0 else 3))))
  p.append(add(b,f'mbus-smt-feet-row-{row}',trimesh.util.concatenate(feet),'contact','#aeb2a7',['photo-'+str(r['photos']['front'])],material=METAL,sourceVisibleComponentCount=15,notes='All15 separate own visible PCB-level solder feet in this row retained as disconnected mesh islands for draw/group limits. Each1.6x1.4x0.14mm photo-bounded estimate. Raised metal not baked into PCB; hiddenbend geometry unknown.'))
 if r['female']:
  mouth=r['pcbBottomZ']-6.5;g=box(5.08,38.1,6.5,mouth,0,x)
  for xx in [x-1.27,x+1.27]:
   for col in range(15):g=g.cut(box(1.4,1.4,3.85,mouth-.05,(col-7)*pitch,xx))
  p.append(add(b,'mbus-female-housing',g,'connector','#252923',notes='Photo-bounded opposing 2x15 female;6.5mm depth/1.4mm cavities are explicit estimates, not certified mating dimensions.'))
  for row,xx in enumerate([x-1.27,x+1.27]):
   for col in range(15):p.append(add(b,f'mbus-female-contact-{row}-{col}',box(.65,.65,.2,mouth+3.2,(col-7)*pitch,xx),'contact','#b4a16a',material=METAL))
 return p
def board(b,r):
 z=r['pcbBottomZ'];g=box(50.4,50.4,1,z,r=2.4);half=18.2 if r['sku']in['M148','A014-C-V13']else 18
 for x in [-22,22]:
  for y in [-22,22]:g=g.cut(cylinder(1.55,1.3,z-.1,x,y))
 for x in [-half,half]:
  for y in [-22,22]:g=g.cut(cylinder(.9,1.3,z-.1,x,y))
 for h in b.plan['freshMeasurement'].get('holes',[]):g=g.cut(cylinder(h['radiusMm'],1.3,z-.1,*h['centerMm']))
 if r['sku']=='M148':g=g.cut(box(4.3,3.5,1.3,z-.1,24.25,14.35))
 if r['sku']=='A014-C-V13':g=g.cut(box(27,35,1.3,z-.1,r=1))
 if r['sku']in['M036','M031-B']:
  # Own photos show a white printed +Z face and a dark reverse. Partition the
  # EXISTING1mm mesh faces by normal, without adding a fabricated coating layer.
  full=c.mesh(g);top=full.face_normals[:,2]>.95;front=full.submesh([np.flatnonzero(top)],append=True,repair=False);body=full.submesh([np.flatnonzero(~top)],append=True,repair=False)
  name=add(b,'pcb-main',body,'pcb','#1b211d',['docs','photo-1'],notes='Same source-bounded1mm partialcarrier, dark reverse/edges from ownphoto1; original +Z triangles moved to separate whiteface material, no newthickness/PCBvolume or hiddenlayout.')
  p=[name,add(b,'pcb-main-white-front',front,'pcb','#e1e0d0',['docs','photo-'+str(r['photos']['front'])],notes='Original carrier +Z surface triangles only, white soldermask appearance from exactSKU frontphoto. Not paper, secondboard or invented coatingthickness. Both material regions remain same rigidboard.')]
 else:
  name=add(b,'pcb-main',g,'pcb','#e1e0d0'if r.get('printDarkInk')else'#1b211d',['docs'],notes='Partial photo/drawing-bounded UNKNOWN carrier. Thickness/hidden outline/layout/layers are estimates, not board-level CAD. Visible through-holes are freshly source-measured, not painted marks.');p=[name]
 for x in [-half,half]:
  for y in [-22,22]:p.append(screw(b,f'pcb-fitted-head-{x}-{y}',x,y,z+1))
 p+=mbus(b,r);return p
def source_board_print(b,r):
 n=r['photos']['front'];src=Image.open(b.photo_path(n)).convert('RGB');im=np.array(src);half=18.2 if r['sku']in['M148','A014-C-V13']else 18
 world=np.float32([[-half,22],[half,22],[half,-22],[-half,-22]]);heads=np.float32(r['printReferenceHeads']);to_world=cv2.getPerspectiveTransform(heads,world)
 px=np.float32([[0,0],[639,0],[639,639],[0,639]]);dst_world=np.float32([[-25.2,25.2],[25.2,25.2],[25.2,-25.2],[-25.2,-25.2]])
 h=cv2.getPerspectiveTransform(px,dst_world);to_src=np.linalg.inv(to_world)@h;v=cv2.warpPerspective(im,np.linalg.inv(to_src),(640,640),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0))
 gray=cv2.cvtColor(v,cv2.COLOR_RGB2GRAY);a=np.uint8((gray<160 if r.get('printDarkInk')else gray>145)*255);out=Image.fromarray(v).convert('RGBA');alpha=Image.fromarray(a);d=ImageDraw.Draw(alpha)
 def xy(x,y):return((x+25.2)/50.4*639,(25.2-y)/50.4*639)
 def rect(q):
  x0,y1=xy(q[0],q[1]);x1,y0=xy(q[2],q[3]);d.rectangle([x0,y0,x1,y1],fill=0)
 def circle(x,y,rr):
  u,v=xy(x,y);rr=rr/50.4*639;d.ellipse([u-rr,v-rr,u+rr,v+rr],fill=0)
 for q in r.get('printMaskRects',r.get('printedPcbMasks',[])):rect(q)
 for x in [-22,22]:
  for y in [-22,22]:circle(x,y,2)
 for x in [-half,half]:
  for y in [-22,22]:circle(x,y,2.7 if r['sku']=='A014-C-V13'else 2)
 for h in b.plan['freshMeasurement'].get('holes',[]):circle(*h['centerMm'],h['radiusMm']+.15)
 if r['sku']=='A014-C-V13':rect([-14.5,-20,14.5,20])
 if r['sku']=='M148':rect([12.2,22.5,16.5,25.2]);rect([14.8,-20,24.7,20])
 d.rectangle([0,0,639,639],outline=0,width=3);out.putalpha(alpha);file='pcb-own-source-print.webp';out.save(b.out/file,lossless=True)
 b.textures.append(dict(file=file,sourceId='photo-'+str(n),sourceHeadPixels=r['printReferenceHeads'],worldHeadCentersMm=world.tolist(),outputPixelToSourceHomography=to_src.tolist(),outputPixels=[640,640],alphaMask=dict(inkThreshold='L<160'if r.get('printDarkInk')else'L>145',worldMaskRects=r.get('printMaskRects',r.get('printedPcbMasks',[])),sourceHoles=b.plan['freshMeasurement'].get('holes',[]),physicalHeadsBoresMasked=True),method='Exact target calibrated visible ink only; no raised component/background/shadow baked as geometry. Uncalibrated optics/color; not layout verification.'))
 # Surface support is checked from opaque pixels against the final cut carrier.
 b.project('pcb-main-white-front'if r['sku']in['M036','M031-B']else'pcb-main',file,[-25.2,-25.2,25.2,25.2],r['pcbTopZ']);return file
def shell_ring(b,r):
 h=r['caseHeight'];g=box(54,54,h,r=5).cut(box(50.8,50.8,h+.2,-.1,r=3.4))
 # Source-visible corner mounting collars and four inner retaining bosses.
 # Their concealed depth is a photo-bounded estimate, not a generic PCB outline.
 for x in [-22,22]:
  for y in [-22,22]:g=g.union(cylinder(3.1,h,0,x,y)).cut(cylinder(1.55,h+.2,-.1,x,y))
 half=18.2 if r['sku']=='M148'else 18
 for x in [-half,half]:
  for y in [-22,22]:g=g.union(cylinder(2.8,4.5,h-4.5,x,y)).cut(cylinder(.95,4.7,h-4.6,x,y))
 # A later retaining-boss union must not refill the adjacent source bore edge.
 for x in [-22,22]:
  for y in [-22,22]:g=g.cut(cylinder(1.55,h+.2,-.1,x,y))
 if r['sku']=='M127':
  for y in [11.25,-11.25]:g=g.cut(box(5,17,6.7,6.6,y,-26))
  g=g.cut(box(10,5,7.6,6.2,-26,1)).cut(box(10.5,5,5.5,7.8,-26,-9));g=g.cut(axis_cyl(3,4,(11,-28,10.5),(0,1,0))).cut(box(6,4,3,10.5,-26,11))
 elif r['sku']=='M148':g=g.cut(axis_cyl(3.1,5,(7.4,24,3.4),(0,1,0))).cut(axis_cyl(1.7,4,(0,-28,2.7),(0,1,0))).cut(box(3.4,4,2.7,0,-26,0))
 elif r['sku']=='M036':
  for v in r['fittedPorts'].values():
   if isinstance(v,dict)and'count'in v:g=g.cut(box(5,v['count']*v['pitch']+.5,6.6,6.7,v['centerMm'][1],-26))
  g=g.cut(box(10,5,4,9.5,-26,-10.5))
  g=g.cut(axis_cyl(1.5,4,(1.5,-28,1.5),(0,1,0))).cut(box(3,4,1.5,0,-26,1.5))
 elif r['sku']=='M031-B':
  g=g.cut(axis_cyl(3.1,5,(5,24,4.2),(0,1,0))).cut(box(10,5,7.6,.4,-26,-16)).cut(axis_cyl(3,5,(-28,3,10.75),(1,0,0)))
 return add(b,'shell-ring',g,'shell','#e2e0d4'if r['sku']=='A014-C-V13'else'#292e29',['docs'],notes='Exact target own photos +2D dimensions, open-bottom case ring. Wall/corner/depth details bounded estimates; no exact manufacturer3D CAD or borrowed SKU shell.')
def static_dip(b,name,count,center):
 x,y,z=center;p=[add(b,name+'-body',box(5.4,count*1.4+1.4,2,z-2,y,x),'component','#262d27')]
 for i in range(count):p.append(add(b,name+'-lever-'+str(i),box(1.3,.75,.3,z-2.3,y+(i-(count-1)/2)*1.4,x),'component','#deded2',notes='Static observed switch appearance; no input/address state binding.'))
 return p
def dc_socket(b,r):
 x,y,z=r['centerMm'];w,l,h=r['bodyMm'];g=box(w,l,h,z-h/2,y,x).cut(axis_cyl(r['boreRadius'],l+.2,(x,y-l/2-.1,z),(0,1,0)))
 p=[add(b,'dc5521-socket',g,'connector','#232a24',notes='Source identifies DC5521 centerpositive; outerprofile/depth photo estimates; cavity retained, no certified fit.')]
 p.append(add(b,'dc5521-center-contact',axis_cyl(1.05,4,(x,y+1,z),(0,-1,0)),'contact','#b7ad87',material=METAL));return p
def sma(b,r):
 x=r['centerX'];z=r['centerZ'];y0,y1=r['outsideY'];p=[add(b,'sma-sleeve',axis_cyl(r['radius'],y1-y0,(x,y0,z),(0,1,0),r['bore']),'connector','#b29b57',material=METAL,notes='Observed target SMA exterior; threads/fit/insertion unknown, static hollow inspection only.')]
 p.append(add(b,'sma-insulator',axis_cyl(r['radius']-.3,.2,(x,y1-.3,z),(0,1,0),r['bore']),'connector','#e5dcc0'));return p
def finish(b,r,groups):
 u=r['unknown'];p=b.annotation('pcb-unknown-layout',u['sizeMm'],u['centerMm'],u['rotation']);next(g for g in groups if'pcb-main'in g['parts'])['parts'].append(p)
 omitted=[dict(id=x['id'],kind='functional-component',functional=True,excludedAsConsumable=False,sourceIds=['docs'],reason=x['reason'])for x in r.get('functionalGaps',[])]
 if r['sku']=='A014-C-V13':omitted.append(dict(id='loose-fasteners-hex-key',kind='consumable',reason=r['omittedConsumables'],sourceIds=['docs']))
 elif r['sku']=='M036':omitted.append(dict(id='loose-wire-leads',kind='consumable',reason='Only standalone wire leads omitted; all3 supplied functional mating connector bodies retained separately.',sourceIds=['docs']))
 result=b.finish(r['previewMm'],list(r['photos'].items()),groups,omitted,extra=dict(completeness=b.plan['modelCompleteness'],sourceProposal=r['sourceProposal']))
 # Detached resource layout is never labelled as official product dimensions.
 if r['sku']in['M148','M036']:
  m=json.load(open(b.out/'model.json'));m['dimensions']=dict(zip(['width','height','depth'],r['previewMm']),unit='mm',basis='computed inspection layout with separate unmated functional resources',officialSourceId=None);m['presentation']['primaryAssemblyDimensionsMm']=r.get('primaryAssemblyMm',r.get('primaryMm'));c.write(b.out/'model.json',m);v=json.load(open(b.out/'verification.json'));v['modelSha256']=c.digest(b.out/'model.json');c.write(b.out/'verification.json',v)
 return result
def kmeter(b,r):
 case=[shell_ring(b,r)];p=board(b,r);source_board_print(b,r);s=r['socket']
 for n,y in enumerate(s['centersY']):
  g=box(16,16,6.5,6.7,y,-19);metal=box(.35,16,6.5,6.7,y,-26.825)
  for i,(dy,w)in enumerate(zip(s['contactOffsetY'],s['cavityWidthMm'])):
   g=g.cut(box(8,w,1.8,8.4,y+dy,-24));metal=metal.cut(box(.8,w,1.8,8.4,y+dy,-26.825));p.append(add(b,f'k-contact-{n}-{i}',box(2.7,w-.9,.55,8.7,y+dy,-24.2),'contact','#adab8a',material=METAL))
  p.extend([add(b,'k-body-'+str(n),g,'connector','#252c25',notes='Own miniatureK mouth, asymmetric openings; photo-bounded depth/profile±1mm. No certified thermocouple mating geometry.'),add(b,'k-metal-face-'+str(n),metal,'connector','#acb1a8',material=METAL),add(b,'k-metal-wrap-'+str(n),box(5.8,16,.06,6.64,y,-24.1),'connector','#adb2a8',material=METAL)])
  for j,dy in enumerate([-4.6,4.6]):p.append(add(b,f'k-tab-{n}-{j}',box(4.2,4.1,.22,6.65,y+dy,-9.2),'contact','#b4a570',material=METAL))
  file=b.photo(8,'k-white-cover-'+str(n)+'.webp',s['whiteKCoverSourceCrops'][n],mask=c.rounded_mask);p.append(b.label('k-white-cover-'+str(n),file,[10.2,15],[-16.2,y,6.685],[0,math.pi,0],['photo-8'],notes='Actual observed white connector cover, not invented paper/shell. Scale/depth bounded photo estimate.'))
 p+=dc_socket(b,r['dc'])
 for name,v in r['packages'].items():
  if'sizeMm'in v:
   x,y,top=v['centerMm'];w,l,h=v['sizeMm'];p.append(add(b,'back-'+name,box(w,l,h,top-h,y,x),'component','#252c25',['photo-8'],notes='Selected independently source-visible package volume. Hidden full layout and exact package pose uncertain.'))
 cap=r['packages']['capacitor'];p.append(add(b,'back-capacitor',cylinder(cap['radius'],cap['height'],cap['bottomZ'],*cap['centerXY']),'component','#4b5750',['photo-8']))
 p+=static_dip(b,'address-dip',4,r['packages']['addressDip']['centerMm']);f=b.photo(8,'relay-own-print.webp',r['packages']['relay']['sourceCrop'],mask=c.rounded_mask);p.append(b.label('relay-print',f,[10.4,7.2],[-.3,0,7.69],[0,math.pi,0],['photo-8']))
 for label in r['lateCaseCorrection']['paperLabels']:
  f=b.photo(label['photo'],label['id']+'.webp',label['crop'],mask=c.rounded_mask);case.append(b.label(label['id'],f,label['sizeMm'],label['centerMm'],label['rotation'],['photo-'+str(label['photo'])],notes='Target real white case paper on existing flat shell; coplanar loaderpolygonOffset, CPU normaloffset disclosed. New source support/CPU review required.'))
 return finish(b,r,[group('case-assembly',case,[0,0,-20],'Case and source paper rigid; not calibrated teardown.'),group('board-assembly',p,[0,0,22],'Board and all soldered connectors/packages rigid; hidden layout unknown.')])
def lorawan(b,r):
 case=[shell_ring(b,r)];f=b.photo(10,'case-real-lorawan-paper.webp',[426,608,805,674],mask=c.rounded_mask);case.append(b.label('case-real-lorawan-paper',f,[27.9,4.85],[27,6.1,3.25],[math.pi/2,math.pi/2,0],['photo-10'],notes='Actual target white sidepaper from own1200px side view; scale379/734*54 and6.6mmcaseheight, centerY/Z photoestimates. Existing flat shell support, no invented plasticlanding.'))
 p=board(b,r);source_board_print(b,r);rr=r['radio'];p.append(add(b,'radio-partial-pcb',box(15.5,15,1,5.6,3,2.8),'pcb','#386d4d',['photo-8'],notes='Own RAK module visible substrate, bounded estimate; true layout unknown.'))
 shield=box(14.2,13.8,1.6,4,3.4,2.8).cut(box(6.3,3.4,1.8,3.9,9,-1.55));p.append(add(b,'radio-shield',shield,'component','#b5b9ad',['photo-8'],material=METAL));p.append(add(b,'radio-ufl',cylinder(1.35,.8,4.6,-1.6,9).cut(cylinder(.55,1,4.5,-1.6,9)),'connector','#b59b55',['photo-8'],material=METAL))
 def pale_face(im,a,d):
  d.rectangle((0,0,im.width,im.height),fill=0);d.polygon([tuple(p)for p in rr['sourceShieldFaceBoundaryCropPx']],fill=255);d.rectangle((94,0,160,39),fill=0)
 f=b.photo(8,'radio-shield-own-print.webp',rr['sourceShieldCrop'],mask=pale_face,mask_note='Own visible pale L-face polygon, unchanged source RGB including dark RAK3172/CE/UKCA and the three independentprivacy masks. Onlyoutside carrier/UFLopening transparent. Carrier paper/coating/material UNKNOWN; no guessedlayer/landing or luminance threshold.');b.project('radio-shield',f,rr['projectionBoundsMm'],4,'back')
 f=b.photo(8,'pcb-real-redacted-paper.webp',r['paperSticker']['crop'],mask=c.rounded_mask);p.append(b.label('pcb-real-redacted-paper',f,r['paperSticker']['sizeMm'],r['paperSticker']['centerMm'],r['paperSticker']['rotation'],['photo-8'],notes='Actual white sticker boundary retained; only unique printed sampleQR was redacted, not simulator identity.'))
 p+=sma(b,r['sma']);flange=box(15.6,.8,6,.4,27.4,7.4).cut(axis_cyl(2.8,1.2,(7.4,26.8,3.4),(0,1,0)));p.append(add(b,'sma-flange',flange,'connector','#b4a166',['photo-10'],material=METAL))
 for x in [1.9,12.9]:p.append(add(b,'sma-fitted-head-'+str(x),axis_cyl(1.1,.4,(x,27.9,3.4),(0,1,0)),'fastener','#afb3a9',['photo-10'],material=METAL))
 points=r['coax']['pointsMm'];segments=[]
 for a,q in zip(points,points[1:]):
  v=np.array(q)-a;length=np.linalg.norm(v);m=trimesh.creation.cylinder(radius=.55,height=length,sections=12);m.apply_transform(trimesh.geometry.align_vectors([0,0,1],v/length));m.apply_translation((np.array(a)+q)/2);segments.append(m)
 p.append(add(b,'visible-coax-route',trimesh.util.concatenate(segments),'component','#252a25',['photo-8','photo-10'],notes='Own source-visible curve±1.5mm; no RF/hidden-route/impedance or true teardown claim.'));p+=static_dip(b,'routing-dip',12,r['dip']['centerMm'])
 ant=[];ant.append(add(b,'included-antenna-hinge',axis_cyl(6.5,13,(43,-20.5,6.5),(1,0,0)),'component','#252b25',['docs'],notes='Included functional198x13 antenna, detached inspection pose. Profile/taper±1.5mm source estimate; hidden radiator unknown.'))
 ant.append(add(b,'included-antenna-sleeve',axis_cyl(4.5,3,(40,-20.5,6.5),(1,0,0),2.5),'connector','#272e26'))
 rod=cq.Workplane('XY').circle(4.8).workplane(offset=186).circle(3.2).loft().rotate((0,0,0),(1,0,0),-90).translate((50,-15,6.5));ant.append(add(b,'included-antenna-rod',rod,'component','#242a24'))
 return finish(b,r,[group('case-assembly',case,[0,0,-16],'Case only.'),group('board-electrical-assembly',p,[0,0,20],'PCB/radio/SMA/coax kept rigid; viewing separation not physical teardown.'),group('included-unmated-antenna',ant,[10,0,0],'Supplied functional resource, independent viewing layout, not mated or new SKU.')])
def bottom(b,r):
 g=box(54,54,8,r=5).cut(box(50.8,50.8,6.1,2,r=3.4));g=g.cut(box(19.6,20.5,1,-.01,r=1.4)).cut(cylinder(5,1,-.01,0,10.5))
 for x in [-22,22]:
  for y in [-22,22]:g=g.union(cylinder(3.2,8,0,x,y)).cut(cylinder(1.55,8.2,-.1,x,y)).cut(cylinder(2.5,2.2,-.1,x,y))
 for x in [-18.2,18.2]:
  for y in [-22,22]:g=g.union(cylinder(2.8,6,2,x,y)).cut(cylinder(.95,6.2,1.9,x,y))
 for x in [-16,16]:
  for y in [-8,0,8]:g=g.union(cylinder(3.4,3,2,x,y))
 for x in [-4,4]:
  for y in [-4,4]:g=g.union(cylinder(3.3,.9,.1,x,y))
 # Cut AFTER internal bosses/rings: otherwise unions refill blind recesses.
 for x in [-16,16]:
  for y in [-8,0,8]:g=g.cut(cylinder(2.5,4.1,-.1,x,y)).cut(cq.Solid.makeCone(3.2,2.5,.5).translate((x,y,0)))
 for x in [-4,4]:
  for y in [-4,4]:g=g.cut(cylinder(2.49,1.6,-.1,x,y))
 for x in [-7.3,7.3]:g=g.cut(cylinder(1.1,1.9,-.1,x,-23))
 g=g.cut(box(7.8,2.5,1.3,-.1,-16.8)).cut(cylinder(1.3,1.2,-.1,0,22))
 for x in [-9.4,9.4]:g=g.cut(box(10.4,5,5.4,2.4,26,x))
 # Source-visible black caps and contact ends occupy real shallow floor seats.
 # All cuts follow every boss union: no crescent refilling or buried hardware.
 for x in [-14,14]:
  for y in [-18,18]:g=g.cut(cylinder(4.75,.35,-.1,x,y))
 for x in [-3.75,-1.25,1.25,3.75]:g=g.cut(cylinder(.95,2.2,-.1,x,-20.8))
 g=g.cut(cylinder(1.85,1.3,-.1,0,22))
 for x in [-22,22]:
  for y in [-22,22]:g=g.cut(cylinder(1.55,8.2,-.1,x,y)).cut(cylinder(2.5,2.2,-.1,x,y))
 case=[add(b,'shell-base-floor',g,'shell','#e1e0d4',['photo-3'],notes='Own v1.3 floor:6outer+4central BLIND wells with chosen depths±0.8mm, not through-battery holes. Four black roundcaps are separate, hidden magnet/material unknown.')]
 for x in [-14,14]:
  for y in [-18,18]:case.append(add(b,f'black-bottom-cap-{x}-{y}',cylinder(4.7,.2,.02,x,y),'component','#252b25',['photo-3'],notes='Source black diskface retained; no open magnetpocket/material inference.'))
 case.append(add(b,'source-brass-insert',cylinder(1.8,1,.05,0,22).cut(cylinder(1.3,1.2,-.05,0,22)),'fastener','#b59c55',['photo-3'],material=METAL));case.append(add(b,'source-silver-slot-insert',cylinder(1.2,.4,.75,0,-16.8).cut(cylinder(.8,.6,.65,0,-16.8)),'fastener','#b3b7ad',['photo-3'],material=METAL,notes='Actual source metalinsert, not lightpipe/LED.'))
 for x in [-3.75,-1.25,1.25,3.75]:
  case.append(add(b,'floor-charge-contact-'+str(x),cylinder(.7,1.95,.05,x,-20.8),'contact','#b6a15b',['photo-3'],material=METAL,notes='Visible floor-fixed end; actual hidden carrier/leads/solder unknown, no invented long stalk.'));case.append(add(b,'floor-charge-collar-'+str(x),cylinder(.9,1.6,.4,x,-20.8).cut(cylinder(.7,1.8,.3,x,-20.8)),'component','#dedfce',['photo-3']))
 for x in [-26.4,26.4]:case.append(add(b,'side-light-guide-'+str(x),box(1.2,38.4,3.4,3.75,0,x),'component','#c3ccc0',['photo-1'],material=dict(opacity=.72,roughness=.3),notes='Static guide; hidden LED physicalindex/light emission not invented.'))
 p=board(b,r);source_board_print(b,r)
 for port in r['grove']['positions']:p.append(b.grove(port['id'],[port['x'],27,5.1],r['grove']['rotation'],port['color'],['docs']))
 v=r['visiblePackage'];x,y,z=v['centerMm'];w,l,h=v['sizeMm'];p.append(add(b,'source-visible-unidentified-package',box(w,l,h,z,y,x),'component','#252a25',['photo-4'],notes='Own photograph package location, identity unknown; not placed from schematic.'))
 batt=[add(b,'installed-battery',box(25,35,6,2,-.3,r=1.6),'component','#b8b9a9',['photo-4'],notes='602535 printedcellcode/photo bounded25x35x6±0.8mm; installed source state, not certifiedcellCAD.')];batt.append(add(b,'single-yellow-battery-seal',box(24.7,2.7,.15,8,-16.7),'component','#c9ad34',['photo-4']))
 f=b.photo(4,'installed-battery-real-face.webp',quad=r['battery']['whiteFaceSourceQuad'],pixels=r['battery']['outputPx'],mask=c.rounded_mask);batt.append(b.label('battery-real-white-face',f,[24.3,31],[0,.5,8.006],[0,0,math.pi],['photo-4'],notes='Same installed source state and180deg orientation as source PCB. One real seal only; no duplicated yellow strip.'))
 return finish(b,r,[group('case-floor-assembly',case,[0,0,-18],'Floor/guides/caps/chargeends stay rigid; blind-depth estimates explicit.'),group('board-assembly',p,[0,0,24],'Board and soldered right-angle ports rigid.'),group('installed-battery-assembly',batt,[0,0,10],'Installed reference battery, inspection separation only; no invented wiring/connector pose.')])
def terminal_socket(b,name,count,pitch,center,green=False):
 x,y,z=center;width=count*pitch+1.1;h=6.5;g=box(6,width,h,z-h/2,y,x);g=g.cut(box(5.2,width-(1.7 if green else 1),4.6 if green else 4.4,z-2.3,y,x-1))
 if not green:
  for i in range(count):g=g.cut(axis_cyl(1.6,5.2,(x-3.1,y+(i-(count-1)/2)*pitch,z+.8),(1,0,0)))
 p=[add(b,name+'-housing',g,'connector','#53895b'if green else'#d88c39',notes='Own target common open channel/scalloped roof; hiddenprofile/pitch pose±1mm. No keyed fit/localpin1 certification.')]
 for i in range(count):p.append(add(b,name+'-contact-'+str(i),axis_cyl(.35 if green else .55,1.2,(x-1.2,y+(i-(count-1)/2)*pitch,z),(-1,0,0)),'contact','#b3a36f',material=METAL))
 return p
def loose_mate(b,v,green=False):
 name=v['name'];x,y,z=v['centerMm'];count=v['count'];pitch=v['pitch'];w=count*pitch+1.1;depth=6 if green else 10.2;h=6.8 if green else 9
 g=box(depth,w,h if green else 4.7,z,y,x)
 if not green:g=g.union(box(4.6,w,4.3,z+4.7,y,x-2.8))
 sx=x-1.5 if green else x-2.8;radius=.7 if green else 1.1;sy=[]
 for i in range(count):
  yy=y+(i-(count-1)/2)*pitch;sy.append(yy);g=g.cut(axis_cyl(radius,depth+.2,(x+depth/2+.1,yy,z+2.2),(-1,0,0))).cut(cylinder(.55 if green else 1.2,2,z+h-1.7,sx,yy))
 p=[add(b,name+'-housing',g,'connector','#53895b'if green else'#d88c39',notes='Included FUNCTIONAL unmated connector, chosen inspection layout not productdimension/mating pose; own pitch source, hiddenbody depth explicitly photo estimate.')]
 for i,yy in enumerate(sy):
  p.append(add(b,name+'-wire-clamp-'+str(i),axis_cyl(.55 if green else .95,.3,(x-1.5 if green else x-3.6,yy,z+2.2),(1,0,0)),'contact','#b7ab85',material=METAL));p.append(screw(b,name+'-screw-'+str(i),sx,yy,z+h-1.5,.45 if green else 1.05))
 return p
def bldc(b,r):
 case=[shell_ring(b,r)];p=board(b,r);source_board_print(b,r)
 f=b.photo(2,'case-real-usb-paper.webp',[237,457,335,490],mask=c.rounded_mask);case.append(b.label('case-real-usb-paper',f,[9.2,3.1],[-10.5,-27,6.8],[math.pi/2,0,0],['photo-2'],notes='Actual source USB whitepaper, existing shell support; no gray photo background or newlabel text.'))
 f=b.photo(5,'case-real-terminal-pin-paper.webp',[191,530,612,560],mask=c.rounded_mask);case.append(b.label('case-real-terminal-pin-paper',f,[37.9,2.8],[-27,-.6,1.6],[math.pi/2,-math.pi/2,0],['photo-5'],notes='Actual target power/phase/encoder pinstrip, separate nonrecolor sourcepaper. Visual order not certified localpin1.'))
 for x in [-14,-7.6]:
  for y in [4.5,10.4,16.3]:p.append(add(b,f'source-mosfet-{x}-{y}',box(5.2,4.6,1.1,14.2,y,x),'component','#252b25',['photo-3']))
 for name in ['power','phase','encoder']:
  v=r['fittedPorts'][name];p+=terminal_socket(b,name,v['count'],v['pitch'],v['centerMm'],name=='encoder')
 outer=box(8.8,7,3.2,10.2,-23.5,-10.5,r=.9).cut(box(8.1,7.4,2.5,10.55,-23.5,-10.5,r=.7));p.append(add(b,'usb-c-metal-shell',outer,'connector','#b3b8ae',['photo-5'],material=METAL,notes='Own source USB-C true hollow shell, not generic USB/anchor. Exact part/pin count/key/fit unknown.'));p.append(add(b,'usb-c-rear',box(7.7,.25,2.2,10.7,-20.2,-10.5),'connector','#252a24'));p.append(add(b,'usb-c-tongue',box(6.4,4.8,.5,11.55,-24,-10.5),'connector','#242b24'))
 for v in r['backPackages']:
  x,y,top=v['centerMm'];w,l,h=v['sizeMm'];p.append(add(b,'back-'+v['name'],box(w,l,h,top-h,y,x),'component','#252b25',['photo-1']))
 for i,(x,y,rr)in enumerate(r['caps']):p.append(add(b,'back-capacitor-'+str(i),cylinder(rr,5,8.2,x,y),'component','#555f55',['photo-1']))
 mates=[]
 for v in r['looseFunctionalMates']['resources']:mates+=loose_mate(b,v,v['count']==5)
 return finish(b,r,[group('case-assembly',case,[0,0,-20],'Case only.'),group('board-assembly',p,[0,0,22],'PCB/all soldered ports and components rigid; no desoldered explosion.'),group('included-unmated-functional-plugs',mates,[12,0,0],'All3 supplied functional mates retained separately; no wireleads/matingpose invented.')])
def comx(b,r):
 case=[shell_ring(b,r)];p=board(b,r);source_board_print(b,r);p+=dc_socket(b,r['dc']);p+=sma(b,r['sma']);p+=static_dip(b,'uart-routing-dip',6,r['dip']['centerMm'])
 rr=r['radio'];x,y=rr['centerXY'];w,l,h=rr['sizeMm'];radio=[add(b,'sim7020-daughter-carrier',box(w,l,h,rr['bottomZ'],y,x),'pcb','#39734e',['docs'],notes='Own hero/component scale estimate32.5x36.5, partialgreen carrier not true boardlayout. Exact fresh photo calibration required.')]
 x,y=rr['moduleCenterXY'];w,l,h=rr['moduleMm'];radio.append(add(b,'sim7020-radio-module',box(w,l,h,rr['moduleBottomZ'],y,x),'component','#aeb4a8',['docs'],material=METAL,notes='SIM7020G17.6x15.7x2.3 own linked component dimensions; profile/poseestimate, not Zigbee module or borrowed board.'))
 radio.append(b.annotation('radio-unknown-front',[12,2],[-2,0,8.315]));radio.append(b.annotation('radio-unknown-back',[12,2],[-2,-12,7.285],[0,math.pi,0]))
 return finish(b,r,[group('case-assembly',case,[0,0,-16],'Own open-bottom COMX ring, not exactborrowed3DCAD.'),group('board-assembly',p,[0,0,22],'Mainboard/MBUS/DC/routing/SMA rigid; actual coax route omitted as functionalgap.'),group('radio-daughter-assembly',radio,[-35,0,8],'Inspection layout only; hidden connectors/assembly and included antenna remain explicitpartial, not mechanical teardown.')])
def build(sku,source_root,output):
 plan=json.load(open(Path(source_root)/'web/platform/assets'/IDS[sku]/'model-plan.json'))
 for generator in plan['generators']:assert c.digest(ROOT/generator['file'])==generator['sha256'],('Generator identity differs',generator['file'])
 b=c.Builder(source_root,IDS[sku],output);assert b.plan['status']=='fresh-reviewed-source-approximation';r=b.plan['recipe'];assert r['sku']==sku
 return {'M127':kmeter,'M148':lorawan,'A014-C-V13':bottom,'M036':bldc,'M031-B':comx}[sku](b,r)
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('sku',choices=[*IDS,'all']);p.add_argument('--source-root',type=Path,default=ROOT);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
 for s in IDS if a.sku=='all'else[a.sku]:print(build(s,a.source_root,a.output/IDS[s]),flush=True)
