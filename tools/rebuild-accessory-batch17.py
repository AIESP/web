#!/usr/bin/env python3
"""Offline rebuild of five source-backed Unit previews.
Requires numpy, trimesh, Pillow and cadquery/OCP. Native shell triangles are
translated without scale. Source paper, visible optics, selector and partial
UNKNOWN carrier remain distinct; no guest inputs or connected contacts.
"""
import argparse
import hashlib
import json
import math
import shutil
from pathlib import Path
import cadquery as cq
import numpy as np
import trimesh
from PIL import Image, ImageDraw
ROOT=Path(__file__).resolve().parents[1]
SPECS={
 'U230':('dof10',5,6,1),
 'U231':('bmm350',5,6,1),
 'U228':('dof6',5,6,1),
 'U229':('dof9',5,6,1),
 'U185':('tmos-pir',1,4,5)
}
def digest(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def write(path,data):
 path.parent.mkdir(parents=True,exist_ok=True)
 path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def box(width,length,height,z,y=0,radius=0):
 shape=cq.Workplane('XY').box(width,length,height,centered=(True,True,False))
 if radius:shape=shape.edges('|Z').fillet(radius)
 return shape.translate((0,y,z))
def cylinder(radius,height,z,x=0,y=0):
 return cq.Workplane('XY').circle(radius).extrude(height).translate((x,y,z))
def mesh(shape):
 vertices,faces=shape.val().tessellate(.04,.15)
 return trimesh.Trimesh(vertices=[[v.x,v.y,v.z] for v in vertices],faces=faces,process=True)
def vertical_hits(mesh,point):
 t=mesh.triangles;a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2]
 denominator=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1])
 valid=np.abs(denominator)>1e-8
 u=np.zeros(len(t));v=u.copy()
 u[valid]=((b[valid,1]-c[valid,1])*(point[0]-c[valid,0])+(c[valid,0]-b[valid,0])*(point[1]-c[valid,1]))/denominator[valid]
 v[valid]=((c[valid,1]-a[valid,1])*(point[0]-c[valid,0])+(a[valid,0]-c[valid,0])*(point[1]-c[valid,1]))/denominator[valid]
 hit=valid&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)
 return np.unique(np.round(t[hit,0,2]*u[hit]+t[hit,1,2]*v[hit]+t[hit,2,2]*(1-u[hit]-v[hit]),6))
def build(sku,output):
 slug,front,back,oblique=SPECS[sku]
 ident='m5stack-unit-'+slug+'-'+sku.lower()
 source=ROOT/'web/platform/assets'/ident
 plan=json.load(open(source/'model-plan.json'))
 output=Path(output);output.mkdir(parents=True,exist_ok=True)
 for item in plan['retainedSources']:
  assert digest(source/item['file'])==item['sha256'],item['file']
  if source.resolve()!=output.resolve():shutil.copyfile(source/item['file'],output/item['file'])
 if source.resolve()!=output.resolve():shutil.copyfile(source/'model-plan.json',output/'model-plan.json')
 records=[];chunks=[];meshes=[];derived=[];textures=[];checks=[];offset=0
 def add(name,part,role,color,ids,basis='image-measurement',**extra):
  nonlocal offset
  values=np.concatenate([part.vertices[part.faces],np.repeat(part.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4')
  record=dict(name=name,role=role,color=color,basis=basis,sourceIds=ids,byteOffset=offset,vertexCount=len(values),boundsMm=part.bounds.tolist(),**extra)
  records.append(record);chunks.append(values.tobytes());meshes.append(part);offset+=values.nbytes
  return record
 def made(name,shape,role,color,ids=None,**extra):
  return add(name,mesh(shape),role,color,ids or['dimensions','photo-0'],**extra)
 def photograph(file,number,crop,shape='rounded',radius=5,polygon=None):
  im=Image.open(source/f'reference-photo-{number}.webp').convert('RGBA').crop(crop)
  alpha=Image.new('L',im.size,0);draw=ImageDraw.Draw(alpha)
  if polygon:draw.polygon(polygon,fill=255)
  elif shape=='circle':draw.ellipse((3,3,im.width-4,im.height-4),fill=255)
  else:draw.rounded_rectangle((3,3,im.width-4,im.height-4),radius=radius,fill=255)
  draw.rectangle((0,0,im.width-1,im.height-1),outline=0,width=3)
  im.putalpha(alpha);im.save(output/file,lossless=True)
  textures.append(dict(file=file,sourceId=f'photo-{number}',cropXYXY=crop,alphaShape=shape,polygonPixels=polygon,cornerRadiusPixels=radius,transparentExteriorPixels=3,method='Lossless unchanged source pixels in actual marking/paper region; near-normal crop, uncalibrated physical mapping ±0.4mm.'))
  return file
 native=trimesh.load(source/'source.stl').split(only_watertight=False)
 assert len(native)==4
 matrix=np.array(plan['sourceTransform']['matrixRows'])
 for name,index in zip(['shell-back','shell-front'],plan['nativeComponents']):
  part=native[index].copy();part.apply_transform(matrix)
  add(name,part,'shell','#d4d6d0',['manufacturer-cad'],'manufacturer-cad',sourceComponent=index)
  exported=np.frombuffer(chunks[-1],dtype='<f4').reshape(-1,6)[:,:3]
  error=float(np.abs(exported-part.vertices[part.faces].reshape(-1,3)).max())
  checks.append(dict(name=name+' native export fidelity',sourceId='manufacturer-cad',errorMm=error,toleranceMm=.005,**{'pass':error<=.005}))
 tmos=sku=='U185'
 if tmos:
  front_file=photograph('front-mark.webp',1,[281,164,520,224],shape='polygon',polygon=[[3,3],[235,3],[225,57],[18,57]])
  front_bounds=[-8,12,8,15.8];front_plane=8
  rear_file=photograph('rear-paper.webp',4,[280,204,520,387])
  rear_bounds=[-8.1,.9,8.1,13.1]
 else:
  front_file=photograph('front-paper.webp',5,[518,516,1077,634],radius=28)
  front_bounds=[-9,5.1,9,9];front_plane=7.8
  rear_file=photograph('rear-paper.webp',6,[545,509,1056,642],radius=3)
  rear_bounds=[-8.1,4.9,8.1,9.1]
  axis_file=photograph('axis-paper.webp',5,[695,695,890,891],shape='circle')
  derived.append(dict(id='axis-paper',kind='label',texture=axis_file,geometry=dict(sizeMm=[6.3,6.3],centerMm=[0,0,8.015]),basis='image-measurement',sourceIds=['photo-5','manufacturer-cad'],notes='Source-visible circular printed-axis paper on the native flat8mm front face,0.015mm outward. Printed axes do not install guest sensor/world-pose mapping.'))
  samples=[]
  for x in np.linspace(-3,3,13):
   for y in np.linspace(-3,3,13):
    if x*x+y*y>9:continue
    hits=vertical_hits(meshes[1],[x,y]);assert len(hits),'Axis paper lacks native support'
    samples.append(float(hits.max()))
  error=max(abs(z-8) for z in samples)
  checks.append(dict(name='axis-paper native support',sourceId='manufacturer-cad',sampleCount=len(samples),supportZMm=[min(samples),max(samples)],paperZMm=8.015,errorMm=error,toleranceMm=.003,**{'pass':error<=.003}))
 records[1]['texture']=dict(file=front_file,projection='xy',side='front',boundsMm=front_bounds,mode='decal',minNormalZ=.95,zPlanesMm=[front_plane],zToleranceMm=.003)
 if tmos:
  # This exterior marking reaches the existing rounded crown. Follow those
  # native triangles rather than inventing a flat raised paper landing.
  records[1]['texture']=dict(file=front_file,projection='xy',side='front',boundsMm=front_bounds,mode='decal',minNormalZ=.5,minZMm=7.4,maxZMm=8.003)
 records[0]['texture']=dict(file=rear_file,projection='xy',side='back',boundsMm=rear_bounds,mode='decal',minNormalZ=.95,zPlanesMm=[.2],zToleranceMm=.003)
 # Validate opaque texture samples on actual native shell, not invented landing.
 for label,part,bounds,plane,side in [('front',meshes[1],front_bounds,front_plane,1),('rear',meshes[0],rear_bounds,.2,-1)]:
  file=front_file if side==1 else rear_file
  alpha=Image.open(output/file).getchannel('A');width,height=alpha.size
  xmin,ymin,xmax,ymax=bounds;samples=[]
  for x in np.linspace(xmin,xmax,25):
   for y in np.linspace(ymin,ymax,25):
    pixel=(round((x-xmin)/(xmax-xmin)*(width-1)),round((ymax-y)/(ymax-ymin)*(height-1)))
    if alpha.getpixel(pixel)<128:continue
    hits=vertical_hits(part,[x,y]);assert len(hits),(label,x,y)
    closest=min(hits,key=lambda z:abs(z-plane));samples.append(float(closest))
  curved=tmos and label=='front'
  error=max(max(7.4-z,z-8.003,0) for z in samples) if curved else max(abs(z-plane) for z in samples)
  checks.append(dict(name=label+' source-mark native support',sourceId='manufacturer-cad',opaqueMaskSampleCount=len(samples),supportPlaneZMm=None if curved else plane,supportSurface='existing native rounded crown' if curved else 'native plane',acceptedZRangeMm=[7.4,8.003] if curved else None,measuredRangeMm=[min(samples),max(samples)],errorMeasure='range violation' if curved else 'plane deviation',errorMm=error,toleranceMm=.005,**{'pass':error<=.005}))
 size=plan['sourceDimensionsMm'];length=size[1]
 carrier=plan['unknownCarrier']
 derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#405d49',geometry=dict(sizeMm=carrier['sizeMm'],centerMm=carrier['centerMm'],labelSide='both',labelSizeMm=[9,2.5],labelOffsetMm=[0,5]),basis='image-measurement',sourceIds=['dimensions','photo-0'],notes=carrier['notes']+' Position/layers/solder fit unverified.'))
 derived.append(dict(id='grove',kind='connector-visual',connectorType='HY2.0-4P',housingColor='#ad3731',housingVariant='open-roof',allowConnections=False,geometry=dict(centerMm=[0,-length/2-.015,5.4],rotation=[math.pi/2,0,0]),basis='image-measurement',sourceIds=['dimensions','photo-0','schematic'],notes='Source front end mouth normal-Y, open roof faces+Z; nominal2mm contact pitch. Source rails/pin labels do not prove local contact pin1 or insertion/key fit. No connected cable.'))
 fastener_y=-4 if tmos else 0
 screw=cylinder(1.9,.4,.45,y=fastener_y).cut(cq.Workplane('XY').polygon(6,1.7).extrude(.35).translate((0,fastener_y,.4)))
 made('rear-fastener',screw,'fastener','#afb5a9',[f'photo-{back}','dimensions'],material=dict(metalness=.75,roughness=.3))
 electronics=[]
 if sku in ['U228','U229','U230']:
  made('selector-frame',box(6.9,2.3,2.7,2.3,10.6,.15),'component','#8b8f88',['photo-9','address-switch','dimensions'],material=dict(metalness=.5,roughness=.45))
  made('selector-body',box(6.3,2.4,2.2,2.55,10.6,.15),'component','#202721',['photo-9','address-switch'])
  made('selector-lever',box(1.55,.35,1.45,3.0,11.78,.1).translate((-1.7,0,0)),'component','#cbc9b7',['photo-9','address-switch'],notes='Static source-observed lever appearance only; actual user switch state/address not assigned and no controlId.')
  electronics+=['selector-frame','selector-body','selector-lever']
 if tmos:
  made('optical-carrier',box(12,6,.35,6.2,8,2.99),'sensor','#1c2520',['photo-1','dimensions'],notes='Visible black oval region approximated; not a full PCB layout.')
  made('visible-sensor-frame',box(4.7,3.5,.6,6.55,8,.12),'sensor','#9ca49b',['photo-1','dimensions'],material=dict(metalness=.65,roughness=.35))
  made('visible-sensor-cap',box(4.3,3.1,.2,7.15,8,.1),'sensor','#353d37',['photo-1'])
  made('visible-optical-window',box(1.5,1.5,.08,7.35,7.8,.05).translate((-.75,0,0)),'sensor','#8a9084',['photo-1'],notes='Uncalibrated visible window only; no infrared optics, FOV/ray or presence response.')
  electronics+=['optical-carrier','visible-sensor-frame','visible-sensor-cap','visible-optical-window']
 groups=[dict(id='front-shell',parts=['shell-front']+([] if tmos else ['axis-paper']),offsetMm=[0,0,18],sourceIds=['manufacturer-cad',f'photo-{front}'],notes='Native upper shell and attached source marking/paper stay together; viewing separation only.'),dict(id='rear-shell',parts=['shell-back','rear-fastener'],offsetMm=[0,0,-10],sourceIds=['manufacturer-cad',f'photo-{back}'],notes='Native rear case, its actual paper surface and visible screw remain together; hidden fastener fit unknown.'),dict(id='pcb-assembly',parts=['pcb-main','grove']+electronics,offsetMm=[0,0,8],sourceIds=['dimensions','schematic','photo-0'],notes='Partial UNKNOWN board, socket, optional selector and visible sensor approximations remain rigid. No validated internal teardown/placement claim.')]
 (output/'geometry.bin').write_bytes(b''.join(chunks))
 model=dict(schemaVersion='1',id=ident,unit='mm',binary='geometry.bin',strideFloats=6,parts=records,derivedParts=derived,dimensions=dict(zip(['width','height','depth'],size),unit='mm',sourceId='dimensions'),sourceTransform=plan['sourceTransform'],omittedComponents=[dict(index=n,reason='Alternate native print-layout copy') for n in range(4) if n not in plan['nativeComponents']]+[dict(id='bundled-cable',reason='Consumable omitted as standalone model; unit connector retained.')],referencePhotos=[dict(view=view,sourceId=f'photo-{n}',file=f'reference-photo-{n}.webp') for view,n in [('front',front),('back',back),('oblique',oblique)]],textures=textures,presentation=dict(bodySizeMm=size,inspectionGroups=groups),attachmentPoints=[dict(id='unverified-grove-pin-pose',contactCount=4,localPin1='unknown',allowConnections=False,sourceIds=['dimensions','schematic'])],provenance=plan['provenance'],interfaceReview=plan['interfaceReview'],limitations=plan['limitations'])
 model['artifacts']={p.name:digest(p) for p in sorted(output.iterdir()) if p.is_file() and p.name not in ['model.json','verification.json']}
 write(output/'model.json',model)
 write(output/'verification.json',dict(schemaVersion='1',productId=ident,modelSha256=digest(output/'model.json'),geometrySha256=digest(output/'geometry.bin'),status='partial',nativeAndPaperChecks=checks,sourceEnvelopeMm=size,scope='Native source fidelity and paper-support samples. Complete Box3 with derived carrier/connector is checked separately in actual Three. No browser, calibrated photo or physical-fit claim.',limitations=plan['limitations']))
 assert all(c['pass'] for c in checks),checks
 return ident
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('sku',choices=[*SPECS,'all']);parser.add_argument('--output',type=Path,required=True);parser.add_argument('--publish',action='store_true')
 args=parser.parse_args()
 for sku in SPECS if args.sku=='all' else [args.sku]:
  out=args.output/('m5stack-unit-'+SPECS[sku][0]+'-'+sku.lower())
  if not args.publish and (ROOT/'web/platform/assets').resolve() in out.resolve().parents:parser.error('Use scratch output or explicit --publish')
  print(build(sku,out),flush=True)
