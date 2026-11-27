"""Source-preserving helpers for bounded accessory previews, not physical CAD.
Geometry positions stay in mm, native pieces only receive plan rigid transforms.
No guest input binding or connected cable anchor is authored by these helpers.
"""
import hashlib,json,math,shutil
from pathlib import Path
import cadquery as cq
import numpy as np
import trimesh
from PIL import Image,ImageDraw,ImageFont

def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def box(w,l,h,z=0,y=0,x=0,r=0):
 a=cq.Workplane('XY').box(w,l,h,centered=(True,True,False))
 if r:a=a.edges('|Z').fillet(r)
 return a.translate((x,y,z))
def cylinder(r,h,z=0,x=0,y=0):return cq.Workplane('XY').circle(r).extrude(h).translate((x,y,z))
def mesh(shape):
 v,f=shape.val().tessellate(.04,.15);return trimesh.Trimesh([[p.x,p.y,p.z]for p in v],f,process=True)
def z_hits(m,x,y):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=np.abs(den)>1e-8;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(x-c[ok,0])+(c[ok,0]-b[ok,0])*(y-c[ok,1]))/den[ok];v[ok]=((c[ok,1]-a[ok,1])*(x-c[ok,0])+(a[ok,0]-c[ok,0])*(y-c[ok,1]))/den[ok];ok&=(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6);return np.unique(np.round(t[ok,0,2]*u[ok]+t[ok,1,2]*v[ok]+t[ok,2,2]*(1-u[ok]-v[ok]),6))

class Builder:
 def __init__(self,root,ident,output):
  self.root=Path(root);self.id=ident;self.source=self.root/'web/platform/assets'/ident;self.out=Path(output);self.plan=json.load(open(self.source/'model-plan.json'));self.out.mkdir(parents=True,exist_ok=True)
  keep={'model-plan.json'}|{s['file']for s in self.plan['retainedSources']}
  for s in self.plan['retainedSources']:
   assert digest(self.source/s['file'])==s['sha256'],s['file']
   if self.source.resolve()!=self.out.resolve():shutil.copyfile(self.source/s['file'],self.out/s['file'])
  if self.source.resolve()!=self.out.resolve():shutil.copyfile(self.source/'model-plan.json',self.out/'model-plan.json')
  #Only this model's generated files are replaced; retained sources are immutable.
  for p in self.out.iterdir():
   if p.is_file()and p.name not in keep:p.unlink()
  self.parts=[];self.chunks=[];self.meshes={};self.derived=[];self.textures=[];self.checks=[];self.offset=0
  self.source_ids={s['id']for s in self.plan['provenance']['sources']}
 def add(self,name,geometry,role,color,source_ids,basis='image-measurement',**kw):
  assert name not in self.meshes,name;assert set(source_ids)<=self.source_ids,(name,source_ids)
  m=geometry if isinstance(geometry,trimesh.Trimesh)else mesh(geometry);v=np.concatenate([m.vertices[m.faces],np.repeat(m.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4');r=dict(name=name,role=role,color=color,sourceIds=source_ids,basis=basis,byteOffset=self.offset,vertexCount=len(v),boundsMm=m.bounds.tolist(),**kw);self.parts.append(r);self.chunks.append(v.tobytes());self.meshes[name]=m;self.offset+=v.nbytes;return name
 def native(self,color='#d5d6cf'):
  native=trimesh.load(self.source/'source.stl').split(only_watertight=False);matrix=np.array(self.plan['sourceTransform']['matrixRows']);indices=self.plan['nativeComponents']
  for name,i in zip(['shell-back','shell-front'],indices):
   m=native[i].copy();m.apply_transform(matrix);self.add(name,m,'shell',color,['manufacturer-cad'],'manufacturer-cad',sourceComponent=i);actual=np.frombuffer(self.chunks[-1],dtype='<f4').reshape(-1,6)[:,:3];error=float(np.abs(actual-m.vertices[m.faces].reshape(-1,3)).max());self.checks.append(dict(name=name+' native export fidelity',sourceComponent=i,errorMm=error,toleranceMm=.005,**{'pass':error<=.005}))
  return len(native)
 def photo_path(self,n):return next(self.source.glob('reference-photo-'+str(n)+'.*'))
 def photo(self,n,file,crop=None,quad=None,pixels=None,mask=None,mask_note=None):
  im=Image.open(self.photo_path(n)).convert('RGBA')
  if quad:im=im.transform(pixels,Image.Transform.QUAD,quad,Image.Resampling.BICUBIC)
  elif crop:im=im.crop(crop)
  alpha=Image.new('L',im.size,255);draw=ImageDraw.Draw(alpha)
  if mask:mask(im,alpha,draw)
  draw.rectangle((0,0,im.width-1,im.height-1),outline=0,width=2);im.putalpha(alpha);im.save(self.out/file,lossless=True);self.textures.append(dict(file=file,sourceId='photo-'+str(n),cropXYXY=crop,perspectiveQuad=quad,outputPixels=pixels,alphaMask=mask_note or'2px transparent external border',method='Unchanged exact-target source pixels with explicit crop/warp/alpha only; uncalibrated color/camera and physical mapping.'));return file
 def project(self,name,file,bounds,z,side='front',verify=True):
  part=next(p for p in self.parts if p['name']==name);part['texture']=dict(file=file,projection='xy',side=side,boundsMm=bounds,mode='decal',minNormalZ=.95,zPlanesMm=[z],zToleranceMm=.004)
  if not verify:return
  image=Image.open(self.out/file);alpha=image.getchannel('A');samples=[]
  for x in np.linspace(bounds[0],bounds[2],25):
   for y in np.linspace(bounds[1],bounds[3],25):
    u=(x-bounds[0])/(bounds[2]-bounds[0]);u=1-u if side=='back'else u;v=(bounds[3]-y)/(bounds[3]-bounds[1]);pixel=(round(u*(image.width-1)),round(v*(image.height-1)))
    if alpha.getpixel(pixel)<128:continue
    hits=z_hits(self.meshes[name],x,y);assert len(hits),(self.id,name,x,y);samples.append(float(min(hits,key=lambda a:abs(a-z))))
  error=max(abs(a-z)for a in samples);self.checks.append(dict(name=file+' modeled support',surfaceBasis=part['basis'],opaqueSampleCount=len(samples),supportZMm=z,measuredZMm=[min(samples),max(samples)],errorMm=error,toleranceMm=.005,**{'pass':error<=.005}));assert error<=.005,(name,file,error)
 def label(self,name,file,size,center,rotation=None,source_ids=None,notes='Source-visible marking appearance only, physical paper/ink pose uncalibrated.'):
  self.derived.append(dict(id=name,kind='label',texture=file,geometry=dict(sizeMm=size,centerMm=center,rotation=rotation or[0,0,0]),sourceIds=source_ids or['docs'],basis='image-measurement',notes=notes));return name
 def unknown(self,size,center,offset=None,label_size=None):
  self.derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#405d49',geometry=dict(sizeMm=size,centerMm=center,labelSide='both',labelSizeMm=label_size or[min(size[0]-.5,12),2.5],labelOffsetMm=offset or[0,0]),sourceIds=['docs'],basis='image-measurement',notes='Partial UNKNOWN carrier; not true fullPCB shape/layers/layout or measured assembly.'));return'pcb-main'
 def annotation(self,name,size,center,rotation=None):
  file=name+'.webp';im=Image.new('RGBA',(640,160),(0,0,0,0));d=ImageDraw.Draw(im);f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',128);d.text((320,80),'UNKNOWN',anchor='mm',font=f,fill='#f1eee0');im.save(self.out/file,lossless=True);self.textures.append(dict(file=file,basis='annotation',method='Explicit UNKNOWN diagnostic, not manufacturer printing. DejaVuSansMono-Bold128 on640x160 transparent canvas.'));self.derived.append(dict(id=name,kind='label',texture=file,geometry=dict(sizeMm=size,centerMm=center,rotation=rotation or[0,0,0]),sourceIds=['docs'],basis='unknown',notes='True boardlayout/stackup/hiddencomponents remain UNKNOWN.'));return name
 def grove(self,name,center,rotation,color='#ac3a32',source_ids=None):
  self.derived.append(dict(id=name,kind='connector-visual',connectorType='HY2.0-4P',housingColor=color,housingVariant='open-roof',allowConnections=False,geometry=dict(centerMm=center,rotation=rotation),sourceIds=source_ids or['docs','schematic'],basis='image-measurement',notes='Targetsource-reviewed open-roof approximation; no measured insertion/keying or local3D pin1. Connectedanchors disabled.'));return name
 def finish(self,size,photos,groups=None,omitted=None,extra=None):
  (self.out/'geometry.bin').write_bytes(b''.join(self.chunks));m=dict(schemaVersion='1',id=self.id,unit='mm',binary='geometry.bin',strideFloats=6,parts=self.parts,derivedParts=self.derived,dimensions=dict(zip(['width','height','depth'],size),unit='mm',sourceId='dimensions'if'dimensions'in self.source_ids else'docs'),sourceTransform=self.plan['sourceTransform'],omittedComponents=omitted or[],referencePhotos=[dict(view=v,sourceId='photo-'+str(n),file=self.photo_path(n).name)for v,n in photos],textures=self.textures,presentation=dict(bodySizeMm=size,inspectionGroups=groups or[]),attachmentPoints=[dict(id='unverified-local-pin-pose',localPin1='unknown',allowConnections=False,sourceIds=['docs','schematic'])],provenance=self.plan['provenance'],interfaceReview=self.plan['interfaceReview'],limitations=self.plan['limitations'])
  if extra:m.update(extra)
  m['artifacts']={p.name:digest(p)for p in sorted(self.out.iterdir())if p.is_file()and p.name not in['model.json','verification.json']};write(self.out/'model.json',m);write(self.out/'verification.json',dict(schemaVersion='1',productId=self.id,modelSha256=digest(self.out/'model.json'),geometrySha256=digest(self.out/'geometry.bin'),status='partial',checks=self.checks,limits=self.plan['limitations']));assert all(c['pass']for c in self.checks);return self.id

def rounded_mask(im,alpha,draw):
 draw.rectangle((0,0,im.width,im.height),fill=0);draw.rounded_rectangle((2,2,im.width-3,im.height-3),radius=5,fill=255)
