#!/usr/bin/env python3
"""Rebuild Chain U205..U209 from retained CAD, dimensional drawings and photographs.

No network; output is explicit and must be outside published asset folders unless
--publish is requested. Manufacturer CAD triangles are translated, never scaled.
Requires numpy, trimesh, Pillow, cadquery 2.7.0 / OCP 7.8.1.1.
"""
import argparse,hashlib,json,math,shutil
from pathlib import Path
import numpy as np
import trimesh
import cadquery as cq
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
SPECS={
 'U205':dict(slug='joystick',title='Chain Joystick',height=30.4,body=18.5,front=4,bottom=7,top=3,crop=[453,682,747,847],weight=8.6),
 'U206':dict(slug='key',title='Chain Mechanical Key',height=34.35,body=18.5,front=5,bottom=6,top=3,crop=[449,716,744,893],weight=9.1),
 'U207':dict(slug='encoder',title='Chain Encoder',height=29.8,body=16.0,front=2,bottom=6,top=7,crop=[438,678,750,850],weight=10.0),
 'U208':dict(slug='angle',title='Chain Angle',height=28.2,body=16.0,front=3,bottom=4,top=7,crop=[436,656,760,846],weight=8.4),
 'U209':dict(slug='tof',title='Chain ToF',height=16.0,body=16.0,front=4,bottom=6,top=3,crop=[424,520,767,710],weight=5.8),
}
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def mesh_cq(obj):
 v,f=obj.val().tessellate(.035,.15)
 return trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in v]),faces=np.array(f),process=True)
def box(w,h,d,z,fillet=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if fillet:q=q.edges('|Z').fillet(fillet)
 return q.translate((0,0,z))
def cylinder(r,h,z):return cq.Workplane('XY').circle(r).extrude(h).translate((0,0,z))
def vertical_hits(mesh,xy):
 # Independent vertical triangle intersections; no optional rtree dependency.
 t=mesh.triangles;a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2]
 den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=np.abs(den)>1e-8
 u=np.zeros(len(t));v=u.copy()
 u[ok]=((b[ok,1]-c[ok,1])*(xy[0]-c[ok,0])+(c[ok,0]-b[ok,0])*(xy[1]-c[ok,1]))/den[ok]
 v[ok]=((c[ok,1]-a[ok,1])*(xy[0]-c[ok,0])+(a[ok,0]-c[ok,0])*(xy[1]-c[ok,1]))/den[ok]
 hit=ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)
 return np.unique(np.round(t[hit,0,2]*u[hit]+t[hit,1,2]*v[hit]+t[hit,2,2]*(1-u[hit]-v[hit]),6))
def bottom_paper(src,output,plan,lower):
 spec=plan['bottomPaper'];image=Image.open(src/spec['sourceFile']).convert('RGBA')
 assert digest(src/spec['sourceFile'])==spec['sourceSha256']
 normalized=image.rotate(spec['normalizationRotationDegrees'])
 parts=[];textures=[];checks=[]
 for region in spec['regions']:
  crop=region['normalizedCropXYXY'];paper=normalized.crop(crop)
  # Every retained pixel lies within the actual flat paper. The separate
  # printed strips and arrow band exclude the recessed triangle and sockets.
  paper.putalpha(Image.new('L',paper.size,255));paper.save(output/region['file'],lossless=True)
  parts.append(dict(id=region['id'],kind='label',texture=region['file'],geometry=dict(sizeMm=region['sizeMm'],centerMm=region['centerMm'],rotation=[0,math.pi,0]),basis='image-measurement',sourceIds=[spec['sourceId'],'manufacturer-cad'],notes='Independent underside paper plane on manufacturer lower-shell z=2.5 mm; 0.015 mm outward anti-flicker offset. Crop contains paper only, not connectors, holes or the embossed triangle. Photo dimensions/pose ±0.4 mm, not manufacturing calibration.'))
  textures.append(dict(sourceId=spec['sourceId'],sourceSha256=spec['sourceSha256'],file=region['file'],sourceCropXYXY=region['sourceCropXYXY'],normalizedCropXYXY=crop,normalizationRotationDegrees=spec['normalizationRotationDegrees'],alpha='Opaque only within the separately cropped, wholly paper-supported rectangle; no casing or connector pixels retained.',uvCorners=[[0,0],[1,0],[1,1],[0,1]],method='Lossless exact-SKU photo crop; optional 180-degree normalization. Near-normal photo envelope mapping, no fabricated print or hidden geometry.'))
  x,y,z=region['centerMm'];w,h=region['sizeMm'];sample=[]
  for xx in np.linspace(x-w/2,x+w/2,9):
   for yy in np.linspace(y-h/2,y+h/2,17):
    hits=vertical_hits(lower,[xx,yy]);assert len(hits),('Missing paper support',region['id'],xx,yy)
    support=float(hits.min());sample.append(support);assert abs(support-spec['supportPlaneZMm'])<.002,('Noncoplanar paper support',region['id'],xx,yy,support)
  checks.append(dict(id=region['id'],sourceId=spec['sourceId'],supportPart='shell-lower',supportPlaneZMm=spec['supportPlaneZMm'],paperPlaneZMm=z,sampleCount=len(sample),minimumSupportZMm=min(sample),maximumSupportZMm=max(sample),gapMm=spec['supportPlaneZMm']-z,pass_=True))
 for item in checks:item['pass']=item.pop('pass_')
 return parts,textures,checks
def new_cap(sku):
 # Outer roof, underside lip and front/back key slots follow the target photos.
 # Hidden wall thickness/chamfer values remain estimates, never manufacturer CAD.
 body=SPECS[sku]['body'];d=body-11.5
 q=box(23.9,23.9,d,11.5,1.2).edges('>Z').chamfer(.7)
 floor=13.3 if sku=='U209' else body-1.2
 q=q.cut(box(21.5,21.5,floor-10,10,1.0))
 for sign in [-1,1]:q=q.cut(box(.8,2.6,2.8,body-2.6).translate((0,sign*11.7,0)))
 if sku=='U209':
  q=q.cut(box(12,10,2.0,14.2,2.0)).cut(box(6.8,4.8,6,11,0.6))
 elif sku=='U206':q=q.cut(box(12.1,12.1,10,11.0,.8))
 else:q=q.cut(cylinder(3.2,10,11))
 return mesh_cq(q)
def build(sku,output):
 cfg=SPECS[sku];ident=f"m5stack-chain-{cfg['slug']}-{sku.lower()}";src=ROOT/'web/platform/assets'/ident;plan=json.loads((src/'model-plan.json').read_text())
 for item in plan['retainedSources']:
  assert digest(src/item['file'])==item['sha256'],'Retained source changed: '+item['file']
 output=Path(output);output.mkdir(parents=True,exist_ok=True)
 if output.resolve()!=src.resolve():
  for f in plan['retainedSources']:shutil.copyfile(src/f['file'],output/f['file'])
  shutil.copyfile(src/'model-plan.json',output/'model-plan.json')
 source=trimesh.load(src/'source.stl');components=source.split(only_watertight=False)
 assert len(components)==4
 shift=np.array(plan['sourceTransform']['translationMm']);records=[];chunks=[];meshes=[];offset=0
 def add(name,mesh,role,color,basis,sourceids,**extra):
  nonlocal offset
  m=mesh.copy();normal=m.vertex_normals
  data=np.concatenate([m.vertices[m.faces],normal[m.faces]],axis=2).reshape(-1,6).astype('<f4')
  chunks.append(data.tobytes());records.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceids,byteOffset=offset,vertexCount=len(data),boundsMm=m.bounds.tolist(),**extra));meshes.append(m);offset+=data.nbytes
 lower=components[0].copy();lower.apply_translation(shift)
 add('shell-lower',lower,'shell','#d1d1ce','manufacturer-cad' if sku=='U205' else 'related-manufacturer-cad',['manufacturer-cad'],sourceComponent=0,sourceSku='U205',notes='U205 lower shell, unchanged triangles and common translation. Related-shell reuse for other SKUs is explicit and remains unverified against target CAD.')
 if sku=='U205':
  cap=components[2].copy();cap.apply_translation(shift);add('shell-upper',cap,'shell','#d1d1ce','manufacturer-cad',['manufacturer-cad'],sourceComponent=2,sourceSku='U205')
 else:add('shell-upper',new_cap(sku),'shell','#d1d1ce','image-measurement',['dimensions','photo-0'],notes='Target-specific approximate cap reconstructed from drawing envelope and photos; hidden walls/chamfers estimated. No nonuniform scaling of related CAD.')
 topnames=['shell-upper']
 def top(name,obj,color,role='control',material=None):
  add(name,mesh_cq(obj),role,color,'image-measurement',['dimensions','photo-0',f"photo-{cfg['front']}"],**({'material':material}if material else {}));topnames.append(name)
 if sku=='U205':
  top('joystick-pivot',cylinder(5.8,2.2,18.5),'#17191a')
  top('joystick-shaft',cylinder(1.3,4.3,20.7),'#55595a')
  top('joystick-neck',cylinder(3.8,4.5,21.4).edges('>Z').fillet(.8),'#dc2145')
  cap=cylinder(10,5,25.4).edges().fillet(1.6)
  cap=cap.cut(cq.Workplane('XY').sphere(8.0).translate((0,0,37.2)))
  top('joystick-red-cap',cap,'#e32d4b')
 elif sku=='U206':
  top('key-switch-stem',box(12.1,12.1,5.5,18.5,.8),'#b6d6d5',material={'opacity':.55,'roughness':.3})
  q=cq.Workplane('XY').workplane(offset=24).rect(18.5,18.5).workplane(offset=8.6).rect(17.2,17.2).loft(combine=True)
  top('key-red-cap',q,'#ce3149')
  top('key-clear-top',box(17.2,17.2,1.75,32.6,1.0),'#d8d9d9',material={'opacity':.6,'roughness':.25})
 elif sku=='U207':
  top('encoder-metal-shaft',cylinder(4.2,2.0,16),'#9a9d9c')
  q=cylinder(11.75,11.8,18).edges('>Z').fillet(.9)
  # The exact-SKU top photo sees the lower gray cover through all four holes.
  # These cuts pass the complete red knob, unlike the previous blind pockets.
  for x in [-5.3,5.3]:
   for y in [-5.3,5.3]:q=q.cut(cylinder(2.5,14,17).translate((x,y,0)))
  for angle in [45,135,225,315]:
   relief=cq.Workplane('XY').polyline([(6.8,-2.7),(14,-4.6),(14,4.6),(6.8,2.7)]).close().extrude(.9).translate((0,0,29.15)).rotate((0,0,0),(0,0,1),angle)
   q=q.cut(relief)
  top('encoder-red-knob',q,'#df2949')
 elif sku=='U208':
  top('angle-shaft',cylinder(2.8,.5,16),'#6c7371')
  q=cylinder(9.759,11.7,16.5).edges('>Z').fillet(.7)
  for a in range(0,360,45):q=q.cut(cylinder(1.1,14,15.5).translate((10*math.cos(math.radians(a)),10*math.sin(math.radians(a)),0)))
  top('angle-red-knob',q,'#dd2947')
  top('angle-pointer',box(3.6,.5,.06,28.14,.2).translate((-4.2,0,0)),'#b51e38')
 else:
  top('tof-window',box(6.6,4.6,.8,13.6,.5),'#111719',role='sensor')
  top('tof-window-aperture',box(3.8,2.6,.08,14.4,.25),'#303738',role='sensor')
 # Front paper is independent of shell recoloring and clipped to its real extent.
 original=Image.open(src/f"reference-photo-{cfg['front']}.webp").convert('RGBA');label=original.crop(cfg['crop']);alpha=Image.new('L',label.size,0);ImageDraw.Draw(alpha).rounded_rectangle((0,0,label.width-1,label.height-1),radius=6,fill=255);label.putalpha(alpha);label.save(output/'front-label.webp',lossless=True)
 bottomparts,bottomtextures,bottomchecks=bottom_paper(src,output,plan,lower)
 (output/'geometry.bin').write_bytes(b''.join(chunks))
 derived=[dict(id='pcb-main',kind='pcb-placeholder',color='#6c7f72',geometry=dict(sizeMm=plan['bottomSocketReview']['pcbSizeMm'],centerMm=[0,0,plan['bottomSocketReview']['pcbCenterZMm']],labelSide='both',labelSizeMm=[10,1.5],labelOffsetMm=[0,-5]),basis='image-measurement',sourceIds=['manufacturer-cad',f"photo-{cfg['bottom']}"],notes='Unknown PCB outline, layout and component heights. Placeholder fits lower shell cavity; estimated 20×20×1 mm carrier spanning the photographed rear inspection windows at the explicitly estimated socket-rear height, not a board reproduction. UNKNOWN stays on both board faces in an edge strip outside the new underside-paper projection and moves with the PCB inspection assembly.'),dict(id='front-label',kind='label',texture='front-label.webp',geometry=dict(sizeMm=[14,8],centerMm=[0,-11.965,7.45],rotation=[math.pi/2,0,0]),basis='image-measurement',sourceIds=[f"photo-{cfg['front']}"],notes='Frontal photo crop of paper only; rounded alpha boundary. Surface size/position estimates ±0.5 mm; no casing photo projected onto holes.'),*bottomparts]
 for port in plan['bottomSocketReview']['ports']:
  derived.append(dict(id=port['id'],kind='connector-visual',connectorType='HY2.0-4P',housingColor='#e4e1d8',allowConnections=False,geometry=dict(centerMm=port['centerMm'],rotation=port['rotationRadians']),basis='image-measurement',sourceIds=[f"photo-{cfg['bottom']}",'dimensions','schematic'],notes='Source-confirmed underside insertion: mouth normal -Z, long side along Y. Socket rim estimated from this SKU underside photo at ±0.4mm; rear extends into case toward UNKNOWN board. Photograph-facing IN/OUT label association is retained, but local contact pin1 and exact insertion/keying fit remain unverified; no connected cable or Chain Bridge is enabled.'))
 model=dict(schemaVersion='1',id=ident,unit='mm',binary='geometry.bin',strideFloats=6,parts=records,sourceTransform=plan['sourceTransform'],omittedComponents=[dict(index=1,reason='Duplicate lower shell in print layout'),dict(index=3,reason='Duplicate upper shell in print layout')],dimensions=dict(width=23.9,height=23.9,depth=cfg['height'],unit='mm',sourceId='dimensions'),derivedParts=derived,referencePhotos=[dict(sourceId=f'photo-{n}',file=f'reference-photo-{n}.webp',view=view)for view,n in [('front',cfg['front']),('top',cfg['top']),('underside',cfg['bottom']),('oblique',0)]],textures=[dict(sourceId=f"photo-{cfg['front']}",file='front-label.webp',cropXYXY=cfg['crop'],method='Fixed frontal crop; 6 px rounded alpha corners. No generated pixels, no perspective warp.')],presentation=dict(bodySizeMm=[23.9,23.9,cfg['body']],inspectionGroups=[dict(id='top-assembly',parts=topnames,offsetMm=[0,0,28],sourceIds=['dimensions','photo-0'],notes='Viewing separation along assembly Z; retains cap and visible mechanical control together. Hidden assembly remains approximate.'),dict(id='pcb-assembly',parts=['pcb-main','chain-in','chain-out'],offsetMm=[0,0,15],sourceIds=[f"photo-{cfg['bottom']}",'schematic'],notes='UNKNOWN board and its two modeled sockets remain one rigid assembly. Estimated viewing separation, not an internal teardown validation.')]),provenance=plan['provenance'],limitations=plan['limitations'])
 model['textures']+=bottomtextures;model['bottomPaper']=plan['bottomPaper'];model['bottomSocketReview']=plan['bottomSocketReview']
 model['artifacts']={p.name:digest(p)for p in sorted(output.iterdir())if p.is_file() and p.name not in ['model.json','verification.json']}
 write(output/'model.json',model)
 joined=np.concatenate([x.vertices for x in meshes]);extent=joined.max(axis=0)-joined.min(axis=0)
 checks=[]
 for axis,(name,target) in enumerate(zip(['width','height','depth'],[23.9,23.9,cfg['height']])):
  measured=float(extent[axis]);checks.append(dict(name=name,sourceId='dimensions',targetMm=target,measuredMm=measured,errorMm=abs(target-measured),toleranceMm=.05,pass_=bool(abs(target-measured)<=.05)))
 for x in checks:x['pass']=x.pop('pass_')
 fidelity=float(np.max(np.abs(np.frombuffer(chunks[0],dtype='<f4').reshape(-1,6)[:,:3]-lower.vertices[lower.faces].reshape(-1,3))))
 checks.append(dict(name='lower-shell-export-fidelity',sourceId='manufacturer-cad',errorMm=fidelity,toleranceMm=.05,**{'pass':fidelity<=.05}))
 report=dict(schemaVersion='1',productId=ident,modelSha256=digest(output/'model.json'),geometrySha256=digest(output/'geometry.bin'),status='partial',dimensions=checks,scope='Includes all exported native/generated meshes. PCB, labels and connector approximations are inside the shell envelope. Export dimension agreement is not independent manufacturing validation.',photos=[dict(view=x['view'],sourceId=x['sourceId'],status='pending-browser-comparison')for x in model['referencePhotos']],limitations=plan['limitations'])
 report['bottomPaperSupport']=bottomchecks
 if sku=='U207':
  knob=next(m for record,m in zip(records,meshes)if record['name']=='encoder-red-knob')
  holes=[dict(centerMm=[x,y],redKnobVerticalIntersections=vertical_hits(knob,[x,y]).tolist())for x in [-5.3,5.3]for y in [-5.3,5.3]]
  assert all(not x['redKnobVerticalIntersections']for x in holes),'Encoder holes must be through the full red knob'
  report['encoderThroughHoles']=dict(sourceIds=['photo-7','photo-0'],holes=holes,pass_=True,limitations='Four upper radial reliefs are photo approximations: 0.65 mm estimated depth, not target CAD. Visible metal details beneath the holes remain simplified.')
  report['encoderThroughHoles']['pass']=report['encoderThroughHoles'].pop('pass_')
 write(output/'verification.json',report)
 assert all(x['pass']for x in checks),checks
 return ident,report

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('sku',choices=[*SPECS,'all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--publish',action='store_true');a=p.parse_args()
 for sku in SPECS if a.sku=='all' else [a.sku]:
  ident=f"m5stack-chain-{SPECS[sku]['slug']}-{sku.lower()}";out=a.output/ident
  if not a.publish and (ROOT/'web/platform/assets').resolve() in out.resolve().parents:p.error('Use scratch output or explicitly pass --publish')
  ident,report=build(sku,out);print(ident,report['dimensions'])
if __name__=='__main__':main()
