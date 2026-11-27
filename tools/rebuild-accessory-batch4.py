#!/usr/bin/env python3
"""Offline source-backed HAT U054/U055/U072/U073/U134 model rebuild.

Manufacturer CAD components keep their native triangles under rigid translation.
U055 and U073 exterior approximation recipes use the retained exact-SKU drawing
and photographs. Requires numpy, trimesh, Pillow and cadquery 2.7.0 / OCP 7.8.1.1.
"""
import argparse,hashlib,json,math,shutil
from pathlib import Path
import numpy as np
import trimesh
import cadquery as cq
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
SPECS={
 'U054':dict(slug='pir',title='PIR HAT',body=19.9,pin=5.1,depth=20.0,shellDepth=13.7,parts=[0,3],shift=[-40,-22.5,7.1],back=4,top=3,crop=[318,298,480,439],labelSize=[10.6,9.2],labelY=10.45,protocol='gpio',controller='AS312',power=3.3,weight=6.2),
 'U055':dict(slug='speaker',title='Speaker HAT (PAM8303)',body=18.63,pin=6.31,depth=13.7,shellDepth=13.7,parts=[],back=4,top=3,crop=[316,282,477,426],labelSize=[10.2,9.2],labelY=10.0,protocol='analog-audio+shutdown',controller='PAM8303',power=5,weight=5.5),
 'U072':dict(slug='tof',title='ToF HAT',body=15.0,pin=5.0,depth=13.7,shellDepth=13.7,parts=[2,0],shift=[-280,-22.5,7.1],back=5,top=4,crop=[292,310,501,403],labelSize=[12.5,5.5],labelY=6.65,protocol='i2c',address=0x29,controller='VL53L0X',power=3.3,weight=4.0),
 'U073':dict(slug='joystick',title='Joystick HAT',body=28.63,pin=6.31,depth=16.7,shellDepth=13.7,parts=[],back=4,top=3,crop=[322,237,481,495],labelSize=[11.5,18.5],labelY=15.0,protocol='i2c',address=0x38,controller='STM32F030F4P6',power=3.3,weight=8.5),
 'U134':dict(slug='dlight',title='Ambient Light HAT',body=19.9,pin=5.0,depth=13.7,shellDepth=13.7,parts=[0,3],shift=[0,10.7,0],back=5,top=4,crop=[288,268,506,449],labelSize=[12.8,10.8],labelY=10.5,protocol='i2c',address=0x23,controller='BH1750FVI',power=3.3,weight=5.3),
}
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def mesh_cq(obj):
 v,f=obj.val().tessellate(.035,.15);return trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in v]),faces=np.array(f),process=True)
def box(w,h,d,z,cy=0,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if r:q=q.edges('|Z').fillet(r)
 return q.translate((0,cy,z))
def cyl(r,h,z,cx=0,cy=0):return cq.Workplane('XY').circle(r).extrude(h).translate((cx,cy,z))
def build(sku,output):
 c=SPECS[sku];ident=f"m5stack-hat-{c['slug']}-{sku.lower()}";src=ROOT/'web/platform/assets'/ident;p=json.loads((src/'model-plan.json').read_text());out=Path(output);out.mkdir(parents=True,exist_ok=True)
 for x in p['retainedSources']:
  assert digest(src/x['file'])==x['sha256'],'Changed source '+x['file']
  if src.resolve()!=out.resolve():shutil.copyfile(src/x['file'],out/x['file'])
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];meshes=[];chunks=[];offset=0
 def add(name,m,role,color,sourceIds,basis='image-measurement',**extra):
  nonlocal offset
  a=np.concatenate([m.vertices[m.faces],m.vertex_normals[m.faces]],axis=2).reshape(-1,6).astype('<f4');chunks.append(a.tobytes());parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=offset,vertexCount=len(a),boundsMm=m.bounds.tolist(),**extra));meshes.append(m);offset+=a.nbytes
 def made(name,obj,role,color,sourceIds=None,**extra):add(name,mesh_cq(obj),role,color,sourceIds or ['dimensions','photo-0'],**extra)
 fidelity=[]
 if c['parts']:
  native=trimesh.load(src/'source.stl').split(only_watertight=False)
  assert len(native)==4
  for n,idx in zip(['shell-main','shell-back'],c['parts']):
   m=native[idx].copy();m.apply_translation(c['shift']);add(n,m,'shell','#d6d7d2',['manufacturer-cad'],'manufacturer-cad',sourceComponent=idx)
   f=np.frombuffer(chunks[-1],dtype='<f4').reshape(-1,6)[:,:3];err=float(abs(f-m.vertices[m.faces].reshape(-1,3)).max());fidelity.append(dict(name=n+'-export-fidelity',errorMm=err,toleranceMm=.05,sourceId='manufacturer-cad',**{'pass':err<=.05}))
 else:
  b=c['body'];main=box(24,b,13.7,0,b/2,1.5).cut(box(21.65,b-2.4,12.3,-.1,b/2,1)).cut(box(21.65,3,4.5,-.1,.3))
  if sku=='U055':
   for row in range(11):
    xs=np.arange(-7.5,7.51,2.5)if row%2==0 else np.arange(-8.75,8.76,2.5)
    for x in xs:main=main.cut(cyl(.5,3,11.5,float(x),3.1+1.25*row))
  else:main=main.cut(cyl(2,3,12,0,15.97))
  made('shell-main',main,'shell','#d6d7d2')
  cover=box(21.65,b-2.4,3.2,0,b/2,1)
  screwY=10.7 if sku=='U055'else 8.5
  for x in [-8.2,8.2]:cover=cover.cut(cyl(1.95,4,-.1,x,screwY))
  made('shell-back',cover,'shell','#d6d7d2')
 # One physical 1x8 male row. Pin numbers deliberately remain unbound to 3D pose.
 made('hat-header-body',box(20.32,2.54,2.54,0,1.27),'connector','#171a1a',['dimensions','photo-0'])
 for n,x in enumerate(np.linspace(-8.89,8.89,8)):
  made(f'hat-header-pin-{n+1}',box(.64,c['pin']+2.54,.64,.95,(2.54-c['pin'])/2).translate((float(x),0,0)),'connector','#b4b5ac',['dimensions','photo-0'],material={'metalness':.75,'roughness':.32},notes='Visible square pin estimate. 2.54 mm row pitch inferred from eight contacts and 24 mm drawing width; view-local pin numbering not asserted.')
 optics=[]
 if sku=='U054':
  lens=cyl(5.15,1.35,13.5,0,10.45).union(cq.Workplane('XY').sphere(5.15).intersect(box(12,12,6,0,0)).translate((0,10.45,14.85)))
  made('pir-visible-lens',lens,'sensor','#e6e8e2',['dimensions','photo-0'],material={'opacity':.88,'roughness':.35});optics=['pir-visible-lens']
 elif sku=='U055':
  made('speaker-visible-disc',cyl(8.5,.6,11.5,0,9.35),'component','#342a2d',['photo-0','photo-3']);optics=['speaker-visible-disc']
 elif sku=='U072':
  made('tof-visible-window',box(4.8,.5,2.8,5.85,14.75),'sensor','#10191b',['dimensions','photo-3']);optics=['tof-visible-window']
 elif sku=='U073':
  made('joystick-black-ring',cyl(4.05,.18,13.68,0,15.97),'control','#171c1b')
  q=cyl(1.5,3.0,13.7,0,15.97).cut(cyl(.55,.8,16.05,0,15.97))
  made('joystick-brass-stem',q,'control','#b59344',material={'metalness':.55,'roughness':.4});optics=['joystick-black-ring','joystick-brass-stem']
 else:
  made('dlight-visible-board',box(3.0,5.2,.45,12.9,10.7),'sensor','#305344',['dimensions','photo-0'])
  made('dlight-visible-window',box(1.6,2.1,.1,13.35,10.7),'sensor','#131d20',['photo-0']);optics=['dlight-visible-board','dlight-visible-window']
 # Photograph-confirmed pair of countersunk rear screw heads. Hidden threads unknown.
 sy=8.5 if sku=='U073'else 10.7
 screws=[]
 for n,x in enumerate([-8.2,8.2]):
  q=cyl(1.74,.35,.08,x,sy).cut(cq.Workplane('XY').polygon(6,1.4).extrude(.2).translate((x,sy,.07)))
  name=f'rear-screw-head-{n+1}';made(name,q,'fastener','#b9bab6',[f"photo-{c['back']}",'dimensions'],material={'metalness':.8,'roughness':.3},notes='Only visible head; diameter, recess depth and hidden length are estimates. Position from manufacturer bore when available, otherwise drawing/photo.');screws.append(name)
 # Exact-SKU labels, without casing/holes/head photographs baked into the paper.
 original=Image.open(src/f"reference-photo-{c['back']}.jpg").convert('RGBA');im=original.crop(c['crop']);alpha=Image.new('L',im.size,0);ImageDraw.Draw(alpha).rounded_rectangle((0,0,im.width-1,im.height-1),radius=4,fill=255);im.putalpha(alpha);im.save(out/'back-label.webp',lossless=True)
 derived=[dict(id='pcb-main',kind='pcb-placeholder',color='#657d6b',geometry=dict(sizeMm=[20.32,6,1],centerMm=[0,4.8,3.0],labelSide='both',labelSizeMm=[16,3.5]),basis='image-measurement',sourceIds=['photo-0','dimensions'],notes='UNKNOWN partial board placeholder constrained to the header-side cavity; full target PCB outline, routing and components unknown. It is not a complete board model.'),dict(id='back-label',kind='label',texture='back-label.webp',geometry=dict(sizeMm=c['labelSize'],centerMm=[0,c['labelY'],-.015],rotation=[0,math.pi,0]),basis='image-measurement',sourceIds=[f"photo-{c['back']}"],notes='Frontal paper-only crop, not a photo of the complete cover. Size/placement uncertainty ±0.5 mm; fasteners and notches lie outside this small paper rectangle.')]
 textures=[dict(file='back-label.webp',sourceId=f"photo-{c['back']}",cropXYXY=c['crop'],method='Fixed source pixels with a 4 px rounded alpha edge; paper only, no perspective warp.')]
 if sku in ['U072','U073']:
  crop=[118,319,328,425]if sku=='U072'else[116,230,337,504]
  original=Image.open(src/f"reference-photo-{c['top']}.jpg").convert('RGBA');im=original.crop(crop);alpha=Image.new('L',im.size,0);d=ImageDraw.Draw(alpha);d.rounded_rectangle((0,0,im.width-1,im.height-1),radius=8,fill=255)
  if sku=='U073':
   # The shaft/ring are solid geometry, not duplicated as a flattened photograph.
   px=(226-crop[0]);py=(347-crop[1]);radius=43;d.ellipse([px-radius,py-radius,px+radius,py+radius],fill=0)
  im.putalpha(alpha);im.save(out/'front-label.webp',lossless=True)
  size=[21,10.6]if sku=='U072'else[21,26.0];cy=8.0 if sku=='U072'else 14.05
  derived.append(dict(id='front-label',kind='label',texture='front-label.webp',geometry=dict(sizeMm=size,centerMm=[0,cy,13.715]),basis='image-measurement',sourceIds=[f"photo-{c['top']}"],notes='Paper crop from exact SKU frontal photograph; excludes the joystick ring/stem where present. Mapping is a photo-informed approximation, not independent verification.'))
  textures.append(dict(file='front-label.webp',sourceId=f"photo-{c['top']}",cropXYXY=crop,method='Frontal paper crop and rounded alpha; U073 excludes its visible black ring and brass shaft in original crop pixels.'))
 (out/'geometry.bin').write_bytes(b''.join(chunks))
 pcbparts=['pcb-main','hat-header-body']+[f'hat-header-pin-{n}'for n in range(1,9)]+optics
 coverparts=['shell-back','back-label']+screws
 capnames=['shell-main']+(['front-label']if sku in ['U072','U073']else[])
 model=dict(schemaVersion='1',id=ident,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=derived,sourceTransform=p.get('sourceTransform',{'scale':1,'note':'Photo/drawing reconstruction without source CAD'}),omittedComponents=p.get('omittedComponents',[]),textures=textures,referencePhotos=[dict(sourceId=f'photo-{n}',file=f'reference-photo-{n}.jpg',view=view)for view,n in [('front',c['top']),('back',c['back']),('oblique',0)]],dimensions=dict(width=24,height=c['body']+c['pin'],depth=c['depth'],unit='mm',sourceId='dimensions'),presentation=dict(bodySizeMm=[24,c['body'],13.7],inspectionGroups=[dict(id='front-shell',parts=capnames,offsetMm=[0,0,22],sourceIds=['dimensions','photo-0'],notes='Z-axis viewing separation; native assembly and modeled surface attachments retained.'),dict(id='rear-cover',parts=coverparts,offsetMm=[0,0,-16],sourceIds=[f"photo-{c['back']}"],notes='Rear cover, its paper and visible screws remain one inspection group. Hidden fastening lengths unknown.'),dict(id='pcb-assembly',parts=pcbparts,offsetMm=[0,0,8],sourceIds=['dimensions','photo-0'],notes='All eight pins, header body and visible board-mounted components move with the UNKNOWN board placeholder. Board outline and hidden layout not verified.')]),attachmentPoints=[dict(id='hat-header',positionMm=[0,-c['pin']/2,1.27],normal=[0,-1,0],contactCount=8,sourceIds=['dimensions','photo-0'],basis='image-measurement',allowConnections=False,localPinOrderStatus='unverified')],provenance=p['provenance'],limitations=p['limitations'])
 model['artifacts']={f.name:digest(f)for f in sorted(out.iterdir())if f.is_file()and f.name not in ['model.json','verification.json']};write(out/'model.json',model)
 vertices=np.concatenate([m.vertices for m in meshes]);ext=vertices.max(axis=0)-vertices.min(axis=0);checks=[]
 for ax,(name,target)in enumerate(zip(['width','length-with-pins','thickness'],[24,c['body']+c['pin'],c['depth']])):
  error=abs(float(ext[ax])-target);item=dict(name=name,targetMm=target,measuredMm=float(ext[ax]),errorMm=error,toleranceMm=.05,sourceId='dimensions',**{'pass':error<=.05})
  if sku=='U072'and ax==1:item['knownDeviation']='Manufacturer shell CAD body is approximately 15.1 mm while independent drawing says 15.0 mm; visible 5 mm pins retained without shrinking CAD or hiding the difference.'
  checks.append(item)
 checks+=fidelity
 report=dict(schemaVersion='1',productId=ident,modelSha256=digest(out/'model.json'),geometrySha256=digest(out/'geometry.bin'),status='partial',dimensions=checks,scope='Actual exported geometry includes all native/generated solid parts and eight header pins. UNKNOWN board/labels remain within the body except a 0.015 mm paper offset.',photos=[dict(view=x['view'],sourceId=x['sourceId'],status='pending-browser-comparison')for x in model['referencePhotos']],limitations=p['limitations']);write(out/'verification.json',report)
 assert all(x['pass']or'knownDeviation'in x for x in checks),checks
 return ident,checks

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('sku',choices=[*SPECS,'all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--publish',action='store_true');a=p.parse_args()
 for sku in SPECS if a.sku=='all'else[a.sku]:
  ident=f"m5stack-hat-{SPECS[sku]['slug']}-{sku.lower()}";out=a.output/ident
  if not a.publish and (ROOT/'web/platform/assets').resolve()in out.resolve().parents:p.error('Use scratch output or explicitly pass --publish')
  print(*build(sku,out))
if __name__=='__main__':main()
