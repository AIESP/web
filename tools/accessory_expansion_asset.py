"""Offline source-locked helper for isolated accessory expansion batches.

Source CAD receives rigid transforms only; no remote downloads or catalog writes.
"""
import hashlib,json,math,shutil
from pathlib import Path
import numpy as np
import trimesh
import cadquery as cq
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def mesh(q):
 v,f=q.val().tessellate(.035,.15);return trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in v]),faces=np.array(f),process=True)
def box(w,h,d,x=0,y=0,z=0,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if r:q=q.edges('|Z').fillet(r)
 return q.translate((x,y,z))
def cyl(r,d,x=0,y=0,z=0):return cq.Workplane('XY').circle(r).extrude(d).translate((x,y,z))
def circle(x,y,r,n=64):return [[x+r*math.cos(2*math.pi*i/n),y+r*math.sin(2*math.pi*i/n)]for i in range(n)]
class Asset:
 def __init__(self,id,out):
  self.id=id;self.src=ROOT/'web/platform/assets'/id;self.plan=json.load(open(self.src/'model-plan.json'));self.out=Path(out);self.out.mkdir(parents=True,exist_ok=True);self.parts=[];self.buffers=[];self.derived=[];self.textures=[];self.anchors=[];self.checks=[];self.offset=0;self.pcbExtras=[];self.transform=None
  for r in self.plan['retainedSources']:
   assert sha(self.src/r['file'])==r['sha256'],'Retained input changed: '+r['file']
   if self.out.resolve()!=self.src.resolve():shutil.copyfile(self.src/r['file'],self.out/r['file'])
  if self.out.resolve()!=self.src.resolve():shutil.copyfile(self.src/'model-plan.json',self.out/'model-plan.json')
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);values=np.concatenate([m.vertices[m.faces],m.vertex_normals[m.faces]],axis=2).reshape(-1,6).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=m.bounds.tolist(),**extra));self.offset+=values.nbytes;return m,values
 def native(self):
  p=self.plan;chunks=trimesh.load(self.src/'source.stl').split(only_watertight=False);assert len(chunks)==p['nativeComponentCount'];M=np.array(p['nativeTransform'],dtype=float);assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3),atol=1e-8)and np.linalg.det(M[:3,:3])>.999
  for item in p['nativeInstalled']:
   m=chunks[item['index']].copy();m.apply_transform(M);_,v=self.add(item['name'],m,item['role'],item['color'],['manufacturer-cad'],'manufacturer-cad',sourceComponent=item['index'],notes=item.get('notes','Exact-SKU native component with rigid transform only; hidden assembly procedure/material tolerances unverified.'));error=float(abs(v[:,:3]-m.vertices[m.faces].reshape(-1,3)).max());self.checks.append(dict(part=item['name'],sourceComponent=item['index'],errorMm=error,toleranceMm=.05,**{'pass':error<=.05}))
  self.transform=dict(matrixRows=M.tolist(),scale=1,selectedComponents=p['nativeInstalled'],omittedComponents=[dict(index=i,reason='Independent print-layout duplicate; not an installed part')for i in range(len(chunks))if i not in[x['index']for x in p['nativeInstalled']]],nativeComponentBounds=[dict(index=i,boundsMm=m.bounds.tolist(),triangles=len(m.faces))for i,m in enumerate(chunks)])
 def source_photo(self,n):return next(self.src.glob('reference-photo-'+str(n)+'.*'))
 def crop(self,name,n,crop,*,radiusMm=0,size=None):
  im=Image.open(self.source_photo(n)).convert('RGBA').crop(crop)
  if radiusMm:
   a=Image.new('L',im.size,0);ImageDraw.Draw(a).rounded_rectangle([0,0,im.width-1,im.height-1],radius=round(radiusMm/size[0]*im.width),fill=255);im.putalpha(a)
  im.save(self.out/(name+'.webp'),lossless=True);self.textures.append(dict(file=name+'.webp',sourceId='photo-'+str(n),cropXYXY=crop,physicalSizeMm=size,alpha='Source paper/surface region only; rounded alpha where noted',method='Deterministic target-specific source crop, no generated printing or full-product stretch'));return name+'.webp'
 def paper(self,name,n,crop,size,center,rotation=(0,0,0),radiusMm=.4,notes='Independent exact-SKU paper region; photo-measured size/placement, hidden adhesive/deformation unverified.'):
  known={source['id']for source in self.plan['sources']};photo='photo-'+str(n);scale_source='manufacturer-cad'if'manufacturer-cad'in known else self.plan['dimensionsSourceId'];assert photo in known and scale_source in known,'Paper requires retained photo and actual size source'
  texture=self.crop(name,n,crop,radiusMm=radiusMm,size=size);self.derived.append(dict(id=name,kind='label',texture=texture,geometry=dict(sizeMm=size,centerMm=center,rotation=list(rotation)),basis='image-measurement',sourceIds=[photo,scale_source],notes=notes));return name
 def pcb(self,size,center,*,id='pcb-main',outline=None,holes=None,labelSide='both',labelSize=None,labelOffset=None,color='#526e5b',notes='Partial UNKNOWN carrier; hidden board outline, components and routing unverified.'):
  g=dict(sizeMm=size,centerMm=center,labelSide=labelSide)
  if outline is not None:g.update(shape='polygon',outlineMm=outline,holesMm=holes or [])
  if labelSize:g['labelSizeMm']=labelSize
  if labelOffset:g['labelOffsetMm']=labelOffset
  self.derived.append(dict(id=id,kind='pcb-placeholder',color=color,geometry=g,basis='image-measurement',sourceIds=['official-docs','photo-0'],notes=notes));return id
 def grove(self,name,center,rotation=(math.pi/2,0,0),color='#a51d2d',photo=0):
  self.derived.append(dict(id=name,kind='connector-visual',connectorType='HY2.0-4P',housingColor=color,allowConnections=False,geometry=dict(centerMm=center,rotation=list(rotation)),basis='image-measurement',sourceIds=['photo-'+str(photo),'official-docs'],notes='Open socket visual estimate. Signal table does not establish local pin1/color insertion mapping; connected cables disabled.'));self.anchors.append(dict(id=name,type='HY2.0-4P',centerMm=center,rotation=list(rotation),allowConnections=False,pinOrderStatus='unknown 3D local pin/color/mating depth',sourceIds=['photo-'+str(photo),'official-docs']));self.pcbExtras.append(name);return name
 def photo_surface(self,name,texture,outline,center,uv,sourceIds,holes=None,rotation=(0,0,0),side='front',notes='Visible source face only; unknown opposite surface retained separately.'):
  uv=[uv[0]*(1-1e-6),uv[1]*(1-1e-6),.5+(uv[2]-.5)*(1-1e-6),uv[3]*(1-1e-6),uv[4]*(1-1e-6),.5+(uv[5]-.5)*(1-1e-6)]
  self.derived.append(dict(id=name,kind='photo-surface',texture=texture,geometry=dict(outlineMm=outline,holesMm=holes or [],depthMm=.001,centerMm=center,uvFromMm=uv,rotation=list(rotation),side=side),basis='image-measurement',sourceIds=sourceIds,notes=notes));return name
 def finish(self,groups):
  p=self.plan;(self.out/'geometry.bin').write_bytes(b''.join(self.buffers));m=dict(schemaVersion='1',id=self.id,unit='mm',binary='geometry.bin',strideFloats=6,parts=self.parts,derivedParts=self.derived,dimensions=dict(zip(['width','height','depth'],p['dimensions']),unit='mm',sourceId=p.get('dimensionsSourceId','official-docs')),sourceTransform=self.transform,presentation=dict(bodySizeMm=p['dimensions'],inspectionGroups=groups),connectorAnchors=self.anchors,textures=self.textures,referencePhotos=[dict(sourceId='photo-'+str(n),file=self.source_photo(n).name,view=v)for v,n in [('front',p['front']),('back',p['back']),('oblique',0)]],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=p['officialHardwareCommit'],cadStatus='exact-SKU native components; remaining target-specific visible parts/photo placement estimated, hidden mechanics and board layout unknown',sources=p['sources'],sourceLicense='MIT source hardware CAD. Official photos have no independently verified open redistribution license and are not relicensed as project MIT.'),limitations=p['limitations']);m['artifacts']={q.name:sha(q)for q in sorted(self.out.iterdir())if q.is_file()and q.name not in['model.json','verification.json']};write(self.out/'model.json',m);return dict(id=self.id,modelSha256=sha(self.out/'model.json'),geometrySha256=sha(self.out/'geometry.bin'),cadFidelity=self.checks,dimensionsScope='Use actual Three.js complete assembly check, including derived terminals/photo surfaces; mesh-only shell bounds are not complete product acceptance.',status='partial source-backed visual-only; no guest/browser/real-hardware verification',limitations=p['limitations'])
def group(id,parts,offset,sourceIds,notes):return dict(id=id,parts=parts,offsetMm=offset,sourceIds=sourceIds,notes=notes)
