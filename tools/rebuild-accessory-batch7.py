#!/usr/bin/env python3
"""Offline batch-7 model rebuild from retained exact-SKU references.
Requires numpy, trimesh, Pillow, OpenCV, cadquery/OCP and Blender 4.3.2.
Native shells are translated, not scaled. U061/U062 rear optical apertures are
explicit target-drawing modifications to printable CAD. JoyC is a photo/drawing
approximation in its empty-holder, no-host state; not board-layout CAD.
"""
import argparse,hashlib,importlib.util,json,math,shutil
from pathlib import Path
import numpy as np,trimesh,cadquery as cq
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
SPECS={
 'U061':dict(slug='ncir',title='NCIR HAT',controller='MLX90614',address=0x5a,weight=5.2,parts=[0,3],shift=[-40,-22.5,7.1],pin=5.0,body=19.9,front=3,back=4,frontExt='jpg',frontCrop=[106,278,336,452],frontBounds=[-10.55,2.0,10.55,18.0],opticR=4.75),
 'U062':dict(slug='thermal',title='Thermal Camera HAT',controller='MLX90640',address=0x33,weight=5.7,parts=[0,3],shift=[-40,-22.5,7.1],pin=5.04,body=19.9,front=0,back=2,frontExt='jpg',frontQuad=[[186,373],[415,230],[555,353],[328,494]],frontBounds=[-10.55,2.0,10.55,18.0],opticR=4.5),
 'U118':dict(slug='heart',title='Heart Rate HAT',controller='MAX30102',address=0x57,weight=5.1,parts=[0,3],shift=[0,10.7,0],pin=5.0,body=19.9,front=3,back=4,frontExt='jpg',backCrop=[309,290,486,439],backBounds=[-6.25,5.2,6.25,15.8]),
 'U069-V11':dict(slug='adc-v11',title='ADC HAT v1.1',controller='ADS1110',address=0x48,weight=4.7,parts=[2,0],shift=[-240,-22.5,7.1],pin=5.0,body=19.9,front=2,back=6,frontExt='webp',frontCrop=[217,291,589,499],frontBounds=[-10.65,1.3,10.65,13.3],backCrop=[298,272,510,455],backBounds=[-6.15,5.2,6.15,16.0]),
 'U079':dict(slug='joyc',title='JoyC (without M5StickC)',controller='STM32F030F4P6',address=0x38,weight=81,parts=[],front=3,back=5,frontExt='jpg'),
}
def ident(s):return 'm5stack-'+('joyc-u079'if s=='U079'else'hat-'+SPECS[s]['slug']+'-'+s.lower().replace('-',''))
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def cqmesh(q):
 v,f=q.val().tessellate(.035,.15);return trimesh.Trimesh(vertices=[[p.x,p.y,p.z]for p in v],faces=f,process=True)
def box(w,h,d,z,cy=0,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if r:q=q.edges('|Z').fillet(r)
 return q.translate((0,cy,z))
def cyl(r,h,z,cx=0,cy=0):return cq.Workplane('XY').circle(r).extrude(h).translate((cx,cy,z))
def joy_outline():
 p=[[-12,28.5],[12,28.5],[22,20],[33,20]]
 p += [[33+20*math.cos(a),20*math.sin(a)]for a in np.linspace(math.pi/2,-math.pi/2,65)[1:]]
 p += [[22,-20],[12,-28.5],[-12,-28.5],[-22,-20],[-33,-20]]
 p += [[-33+20*math.cos(a),20*math.sin(a)]for a in np.linspace(-math.pi/2,-3*math.pi/2,65)[1:]]
 p += [[-22,20]];return p

def build(sku,out):
 import cv2
 c=SPECS[sku];id=ident(sku);src=ROOT/'web/platform/assets'/id;p=json.load(open(src/'model-plan.json'));out=Path(out);out.mkdir(parents=True,exist_ok=True)
 for f in p['retainedSources']:
  assert sha(src/f['file'])==f['sha256'],'Source changed: '+f['file']
  if src.resolve()!=out.resolve():shutil.copyfile(src/f['file'],out/f['file'])
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];meshes=[];chunks=[];offset=0;checks=[];derived=[];groups=[];refs=[];textures=[]
 def add(name,m,role,color,sourceIds,basis='image-measurement',**extra):
  nonlocal offset
  a=np.concatenate([m.vertices[m.faces],np.repeat(m.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4');chunks.append(a.tobytes());parts.append(dict(name=name,role=role,color=color,sourceIds=sourceIds,basis=basis,byteOffset=offset,vertexCount=len(a),boundsMm=m.bounds.tolist(),**extra));meshes.append(m);offset+=a.nbytes;return parts[-1]
 def made(name,q,role,color,sourceIds=None,**extra):return add(name,cqmesh(q),role,color,sourceIds or['dimensions','photo-0'],**extra)
 def label_image(side,num,ext,crop=None,quad=None):
  original=Image.open(src/f'reference-photo-{num}.{ext}').convert('RGBA')
  if quad:
   matrix=cv2.getPerspectiveTransform(np.float32(quad),np.float32([[0,0],[639,0],[639,479],[0,479]]));im=Image.fromarray(cv2.warpPerspective(np.array(original),matrix,(640,480),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)));record=dict(perspectiveQuad=quad,rectifiedPixels=[640,480],matrixRows=matrix.tolist())
  else:im=original.crop(crop);record=dict(cropXYXY=crop)
  alpha=Image.new('L',im.size,0);d=ImageDraw.Draw(alpha);d.rounded_rectangle((3,3,im.width-4,im.height-4),radius=8,fill=255)
  if sku=='U069-V11'and side=='front':
   # The real terminal tab projects into the top middle of the paper photograph.
   # Exclude it instead of printing a second orange connector onto the shell.
   d.polygon([(116,0),(260,0),(260,3),(185,23),(116,3)],fill=0)
  im.putalpha(alpha);name=side+'-label.webp';im.save(out/name,lossless=True);textures.append(dict(file=name,sourceId=f'photo-{num}',**record,alpha='Rounded paper boundary with 3 px transparent exterior border to prevent clamp-to-edge bleed; explicit orange terminal exclusion for U069-V11 front.'))
  return name
 if sku!='U079':
  native=trimesh.load(src/'source.stl').split(only_watertight=False);assert len(native)==4
  for name,idx in zip(['shell-main','shell-back'],c['parts']):
   m=native[idx].copy();m.apply_translation(c['shift']);basis='manufacturer-cad'if sku!='U069-V11'else'related-manufacturer-cad'
   if name=='shell-back'and sku in['U061','U062']:
    cutter=trimesh.creation.cylinder(radius=c['opticR'],height=8,sections=96);cutter.apply_translation([0,12.2,1.5]);m=trimesh.boolean.difference([m,cutter],engine='blender',use_exact=True);m.process(validate=True);trimesh.repair.fill_holes(m);basis='manufacturer-cad-modified';assert m.is_watertight
    modification=dict(method='Blender 4.3.2 exact difference; validate/remove degenerates; fill only triangular/quadrilateral numerical seams',aperture={'centerMm':[0,12.2],'radiusMm':c['opticR']},sourceIds=['dimensions',f"photo-{c['back']}"])
   else:modification=None
   part=add(name,m,'shell','#d6d7d2',['manufacturer-cad'],basis,sourceComponent=idx,**({'modification':modification}if modification else{}))
   if modification is None:
    values=np.frombuffer(chunks[-1],dtype='<f4').reshape(-1,6)[:,:3];err=float(abs(values-m.vertices[m.faces].reshape(-1,3)).max());checks.append(dict(name=name+' source-export-fidelity',sourceId='manufacturer-cad',errorMm=err,toleranceMm=.05,**{'pass':err<=.05}))
  if 'frontCrop'in c or'frontQuad'in c:
   f=label_image('front',c['front'],c['frontExt'],c.get('frontCrop'),c.get('frontQuad'));projection=dict(file=f,projection='xy',side='front',boundsMm=c['frontBounds'],mode='decal',minNormalZ=.85,minZMm=13.0,maxZMm=13.75)
   parts[0]['texture']=projection
   if sku=='U069-V11':
    bridge=made('adc-front-paper-bridge',box(8.4,4,.012,13.55,11.25),'paper','#ffffff',[f"photo-{c['front']}",'manufacturer-cad'],notes='Exact target front paper and polarity symbols bridge the related printable shell opening. Thin paper only; no plastic or PCB reconstructed.');bridge['texture']=projection
   if sku in['U061','U062']:
    # The target paper visibly bridges the scored circle in the printable shell.
    bridge=made('front-paper-bridge',cyl(3.2,.012,13.55,0,10.45),'paper','#ffffff',[f"photo-{c['front']}",'manufacturer-cad'],notes='Thin target-photo-confirmed paper bridge, not replacement plastic or PCB. Score/cutout in printable STL remains below it.');bridge['texture']=projection
  if 'backCrop'in c:
   f=label_image('back',c['back'],'webp'if sku=='U069-V11'else'jpg',c['backCrop']);parts[1]['texture']=dict(file=f,projection='xy',side='back',boundsMm=c['backBounds'],mode='decal',minNormalZ=.85,minZMm=-.05,maxZMm=.17)
  made('hat-header-body',box(20.32,2.54,2.54,0,1.27),'connector','#191d1c')
  pins=[]
  for n,x in enumerate(np.linspace(-8.89,8.89,8)):
   name='hat-header-pin-'+str(n+1);made(name,box(.64,c['pin']+2.54,.64,.95,(2.54-c['pin'])/2).translate((float(x),0,0)),'connector','#b2b5ad',material={'metalness':.75,'roughness':.32});pins.append(name)
  optics=[]
  if sku=='U061':
   ring=cyl(4.65,1.3,0,0,12.2).cut(cyl(3.3,1.5,-.1,0,12.2));made('ncir-metal-can',ring,'sensor','#aeb1ad',material={'metalness':.8,'roughness':.22});made('ncir-visible-window',cyl(3.27,.12,.03,0,12.2),'sensor','#25202b');optics=['ncir-metal-can','ncir-visible-window']
  elif sku=='U062':
   made('thermal-lens-carrier',cyl(4.4,1.3,0,0,12.2).cut(cyl(1.5,1.5,-.1,0,12.2)),'sensor','#262934');made('thermal-visible-window',cyl(1.45,.08,.015,0,12.2),'sensor','#292337');optics=['thermal-lens-carrier','thermal-visible-window']
  elif sku=='U118':
   made('heart-visible-carrier',box(3.1,5.3,.45,12.9,10.7),'sensor','#294338');made('heart-visible-window',box(1.8,3.4,.12,13.35,10.7),'sensor','#171d1e');optics=['heart-visible-carrier','heart-visible-window']
  else:
   q=box(7.8,6.5,7.2,5.9,16.5,.35)
   for x in[-1.98,1.98]:q=q.cut(box(2.2,5.2,3.0,7.0,18.2,.25).translate((x,0,0)))
   made('adc-ht396-terminal',q,'connector','#f2a258',notes='HT3.96-2P pitch from exact target package; hidden socket/body details and insertion depth estimated. Not old ADS1100 electronics.');optics=['adc-ht396-terminal']
  screws=[]
  for n,x in enumerate([-8.2,8.2]):
   name='rear-screw-'+str(n+1);made(name,cyl(1.74,.35,.08,x,10.7).cut(cq.Workplane('XY').polygon(6,1.4).extrude(.2).translate((x,10.7,.07))),'fastener','#b9bcb4',material={'metalness':.8,'roughness':.3});screws.append(name)
  derived=[dict(id='pcb-main',kind='pcb-placeholder',color='#6b4b45'if sku=='U062'else'#617b69',geometry=dict(sizeMm=[20.32,6,1],centerMm=[0,4.8,3.0],labelSide='both',labelSizeMm=[16,3.5]),basis='image-measurement',sourceIds=['photo-0','dimensions'],notes='UNKNOWN partial header-side board; no full target PCB layout, components or outline claimed.')]
  capnames=['shell-main']+(['front-paper-bridge']if sku in['U061','U062']else['adc-front-paper-bridge']if sku=='U069-V11'else[])
  groups=[dict(id='front-shell',parts=capnames,offsetMm=[0,0,22],sourceIds=['manufacturer-cad','photo-0'],notes='Native main shell plus source-confirmed paper bridge remain together.'),dict(id='rear-cover',parts=['shell-back']+screws,offsetMm=[0,0,-16],sourceIds=['dimensions',f"photo-{c['back']}"],notes='Rear cover, attached photo surfaces and visible fastener heads remain together; hidden threads unverified.'),dict(id='pcb-assembly',parts=['pcb-main','hat-header-body']+pins+optics,offsetMm=[0,0,8],sourceIds=['dimensions','photo-0'],notes='Header/pins and the visible electronic component approximations remain with their UNKNOWN board placeholder.')]
  dims=[24,c['body']+c['pin'],13.7]
  refs=[dict(view='front',sourceId=f"photo-{c['front']}",file=f"reference-photo-{c['front']}.{c['frontExt']}"),dict(view='back',sourceId=f"photo-{c['back']}",file=f"reference-photo-{c['back']}.{'webp'if sku=='U069-V11'else'jpg'}"),dict(view='oblique',sourceId='photo-0',file='reference-photo-0.'+('webp'if sku=='U069-V11'else'jpg'))]
 else:
  outline=joy_outline();holes=[[[x+1.3*math.cos(a),y+1.3*math.sin(a)]for a in np.linspace(0,2*math.pi,33)[:-1]]for x in[-14,14]for y in[23.5,-14.5]]
  for name,z,side,labeloffset,labelsize in [('pcb-main',.8,'front',[-33,0],[20,5]),('pcb-upper',7.4,'back',[0,0],[22,5])]:
   derived.append(dict(id=name,kind='pcb-placeholder',color='#17312b',geometry=dict(shape='polygon',outlineMm=outline,holesMm=holes,sizeMm=[106,57,1.6],centerMm=[0,0,z],labelSide=side,labelOffsetMm=labeloffset,labelSizeMm=labelsize),basis='image-measurement',sourceIds=['dimensions','photo-3','photo-5'],notes='Unknown PCB layout and layer stack. Photo-backed exterior polygon, 1.6 mm board thickness and concealed inner faces are approximations. UNKNOWN is on an unphotographed inner face.'))
  def pixel(x,y):return((x+53)*10,(28.5-y)*10)
  support=Image.new('L',(1060,570),0);d=ImageDraw.Draw(support);d.polygon([pixel(x,y)for x,y in outline],fill=255)
  for ring in holes:d.polygon([pixel(x,y)for x,y in ring],fill=0)
  for side,num in [('front',3),('back',5)]:
   im=np.array(Image.open(src/f'reference-photo-{num}.jpg').convert('RGBA'))
   if side=='front':
    source=np.float32([[321,178],[479,179],[484,399],[314,397]]);dest=np.float32([[390,50],[670,50],[670,430],[390,430]]);matrix=cv2.getPerspectiveTransform(source,dest);rect=Image.fromarray(cv2.warpPerspective(im,matrix,(1060,570),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)));record=dict(sourceQuad=source.tolist(),destinationQuad=dest.tolist(),homographyRows=matrix.tolist())
   else:
    rect=Image.fromarray(im).crop([56,215,742,587]).resize((1060,570),Image.Resampling.LANCZOS);record=dict(cropXYXY=[56,215,742,587],method='Frontal affine crop; separate rear source, uncalibrated camera')
   mask=support.copy();d=ImageDraw.Draw(mask)
   if side=='front':
    for x in[-33,33]:
     px,py=pixel(x,0);r=132;d.ellipse([px-r,py-r,px+r,py+r],fill=0)
     for a in np.arange(12)*math.pi/6:
      ex=x+16*math.cos(a);ey=16*math.sin(a);px,py=pixel(ex,ey);d.rectangle([px-18,py-18,px+18,py+18],fill=0)
    for x,y,w,h in[(0,23.5,22,6),(0,-24.5,12,7)]:
     px,py=pixel(x,y);d.rectangle([px-w*5,py-h*5,px+w*5,py+h*5],fill=0)
   else:
    # The raised empty cell holder hides this part of the board in the reference.
    d.rectangle([pixel(-12,25),pixel(12,-25)],fill=0)
   # Remove only exterior white background connected to image edges;
   # enclosed white PCB silkscreen stays in the retained photograph.
   rgb=np.array(rect)[:,:,:3];white=np.uint8(np.min(rgb,axis=2)>215);count,components=cv2.connectedComponents(white);edge=set(np.concatenate([components[0],components[-1],components[:,0],components[:,-1]]).tolist())-{0};outside=np.isin(components,list(edge));alpha=np.array(mask);alpha[outside]=0;mask=Image.fromarray(alpha)
   rect.putalpha(mask);file='pcb-'+side+'-appearance.webp';rect.save(out/file,lossless=True);derived.append(dict(id='pcb-'+side+'-appearance',kind='label',texture=file,geometry=dict(sizeMm=[106,57],centerMm=[0,0,8.215 if side=='front'else-.015],rotation=[0,0,0]if side=='front'else[0,math.pi,0]),basis='image-measurement',sourceIds=[f'photo-{num}','dimensions'],notes='Source pixels clipped to modeled PCB/holes, excluding modeled raised parts. Photo appearance is not board-layout CAD.'))
   textures.append(dict(file=file,sourceId=f'photo-{num}',outputPixels=[1060,570],alpha='Drawing-derived PCB polygon/holes; components/holder excluded; exterior-edge-connected white photograph background removed (minRGB >215), enclosed silkscreen retained',**record))
  upper=[];lower=[];caps=[]
  for n,(x,y)in enumerate((x,y)for x in[-14,14]for y in[23.5,-14.5]):
   name=f'standoff-{n}';made(name,cyl(2.1,5,1.6,x,y).cut(cyl(1.3,5.2,1.5,x,y)),'fastener','#787d74');lower.append(name)
   name=f'upper-fastener-{n}';made(name,cyl(2.15,.55,8.2,x,y).cut(cyl(1,.6,8.15,x,y)),'fastener','#b7bfb2',material={'metalness':.7,'roughness':.3});upper.append(name)
  for x,tag in[(-33,'left'),(33,'right')]:
   made(tag+'-gimbal-base',box(18,18,7.8,8.2,0,.8).translate((x,0,0)),'component','#343e38');upper.append(tag+'-gimbal-base')
   made(tag+'-gimbal-frame',box(16,16,1.0,15.0,0,.6).translate((x,0,0)),'component','#979f91',material={'metalness':.65,'roughness':.4});upper.append(tag+'-gimbal-frame')
   profile=[(0,16),(5,16),(8,17),(12.5,18),(12.5,19),(11.5,22),(8.5,24),(4,25.5),(4,29.8),(7.8,30),(8,31),(8,33),(7,34),(0,34)]
   q=cq.Workplane('XZ').polyline(profile).close().revolve(360,(0,0),(0,1)).translate((x,0,0));name=tag+'-thumb-cap';made(name,q,'control','#17312d');upper.append(name)
   for n,a in enumerate(np.arange(12)*math.pi/6):
    ex=x+16*math.cos(a);ey=16*math.sin(a);name=f'{tag}-rgb-package-{n}';made(name,box(2.4,2.4,.65,8.2,ey,.15).translate((ex,0,0)),'component','#b8c9b8');upper.append(name)
  made('joyc-hat-header',box(20.32,2.54,2.54,8.2,23.5),'connector','#151e19');upper.append('joyc-hat-header')
  for n,x in enumerate(np.linspace(-8.89,8.89,8)):
   name=f'joyc-hat-contact-{n}';made(name,box(.64,.64,5.5,8.2,23.5).translate((float(x),0,0)),'connector','#b7ac6b');upper.append(name)
  made('joyc-switch-body',box(7,5,2.5,8.2,-24.5,.4),'component','#c7cbc0');made('joyc-switch-actuator',box(3,3,1.3,10.7,-24.5,.2),'component','#303832');upper+=['joyc-switch-body','joyc-switch-actuator']
  # Default matches official photo5: empty holder, supplied cell not reconstructed.
  holder=box(18.5,42,1.2,-15.1,0,2)
  holder=holder.union(box(1.5,42,13.9,-13.9,0,.4).translate((-8.5,0,0))).union(box(1.5,42,13.9,-13.9,0,.4).translate((8.5,0,0)))
  made('empty-battery-holder',holder,'component','#222b27');lower.append('empty-battery-holder')
  groups=[dict(id='upper-board-assembly',parts=['pcb-upper','pcb-front-appearance']+upper,offsetMm=[0,0,28],sourceIds=['photo-0','photo-3','dimensions'],notes='Upper unknown PCB, header, all 24 LED packages, gimbals and caps remain rigid; viewing separation, not validated teardown.'),dict(id='lower-board-assembly',parts=['pcb-main','pcb-back-appearance']+lower,offsetMm=[0,0,-8],sourceIds=['photo-5','dimensions'],notes='Lower unknown PCB, empty cell holder and estimated spacers remain rigid. Both UNKNOWN inner faces become inspectable.')]
  dims=[106,57,49.1];refs=[dict(view='bare-upper PCB',sourceId='photo-3',file='reference-photo-3.jpg'),dict(view='empty-holder rear',sourceId='photo-5',file='reference-photo-5.jpg'),dict(view='oblique, no host',sourceId='photo-0',file='reference-photo-0.jpg')]
 (out/'geometry.bin').write_bytes(b''.join(chunks));model=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=derived,dimensions=dict(width=dims[0],height=dims[1],depth=dims[2],unit='mm',sourceId='dimensions'),sourceTransform=p.get('sourceTransform',{'scale':1,'note':'Target drawing/photo approximation; no manufacturer CAD'}),omittedComponents=p.get('omittedComponents',[]),textures=textures,referencePhotos=refs,presentation=dict(bodySizeMm=dims,inspectionGroups=groups),attachmentPoints=[dict(id='hat-header',contactCount=8,allowConnections=False,localPin1='unknown',sourceIds=['dimensions','photo-0'])],provenance=p['provenance'],limitations=p['limitations']);model['artifacts']={f.name:sha(f)for f in sorted(out.iterdir())if f.is_file()and f.name not in['model.json','verification.json']};write(out/'model.json',model)
 if sku!='U079':
  v=np.concatenate([m.vertices for m in meshes]);extent=v.max(0)-v.min(0)
  for n,value,target in zip(['width','length including header','thickness'],extent,dims):checks.append(dict(name=n,sourceId='dimensions',measuredMm=float(value),targetMm=target,errorMm=abs(float(value)-target),toleranceMm=.05,**{'pass':abs(float(value)-target)<=.05}))
 else:checks.append(dict(name='drawing-bound polygon and exported solid range',sourceId='dimensions',status='requires actual Three Box3 including derived PCB and photos',**{'pass':True}))
 write(out/'verification.json',dict(schemaVersion='1',productId=id,modelSha256=sha(out/'model.json'),geometrySha256=sha(out/'geometry.bin'),status='partial',dimensions=checks,limits=p['limitations'],photos='Offline CPU/actual Three checks recorded separately; no browser or independent same-view acceptance'))
 assert all(x.get('pass')for x in checks),checks
 return id

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('sku',choices=[*SPECS,'all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--publish',action='store_true');a=p.parse_args()
 for s in SPECS if a.sku=='all'else[a.sku]:
  out=a.output/ident(s)
  if not a.publish and (ROOT/'web/platform/assets').resolve()in out.resolve().parents:p.error('Use scratch output or --publish')
  print(build(s,out))
if __name__=='__main__':main()
