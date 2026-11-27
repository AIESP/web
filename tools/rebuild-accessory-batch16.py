#!/usr/bin/env python3
"""Offline exact-SKU Unit controls reconstruction. Native CAD is never scaled.
Retained source photos supply independent printed surfaces, not flattened controls.
Dependencies numpy2.3.5/trimesh5.2.0/Pillow13.0.0/cadquery2.7.0/OpenCV4.12.0.88.
"""
import argparse,json,hashlib,shutil,math
from pathlib import Path
import numpy as np,trimesh,cadquery as cq,cv2
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-cardkb-u035b-v11','m5stack-unit-bytebutton-u192','m5stack-unit-byteswitch-u191','m5stack-unit-8angle-u154','m5stack-unit-8encoder-u153']
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def put(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,indent=2,ensure_ascii=False)+'\n')
def box(w,h,d,z,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 return (q.edges('|Z').fillet(r)if r else q).translate((0,0,z))
def cyl(r,h,z):return cq.Workplane('XY').circle(r).extrude(h).translate((0,0,z))
def mesh(q):
 v,f=q.val().tessellate(.04,.2);return trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in v]),faces=np.array(f),process=True)
def rect(s,c):return trimesh.creation.box(s,transform=trimesh.transformations.translation_matrix(c))
def texture(src,out,spec):
 image=Image.open(src/spec['sourceFile']).convert('RGBA');quad=np.float32(spec['quadXY']);w,h=spec['outputPixels'];H=cv2.getPerspectiveTransform(quad,np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]]));pixels=cv2.warpPerspective(np.array(image),H,(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT);image=Image.fromarray(pixels);alpha=Image.new('L',(w,h),0);d=ImageDraw.Draw(alpha);d.rounded_rectangle([0,0,w-1,h-1],radius=spec.get('radiusPx',1),fill=255)
 for r in spec.get('excludeRectangles',[]):d.rectangle(r,fill=0)
 for r in spec.get('excludeEllipses',[]):d.ellipse(r,fill=0)
 image.putalpha(alpha)
 if spec.get('rotateDegrees'):image=image.rotate(spec['rotateDegrees'],expand=True)
 image.save(out/spec['file'],lossless=True);return {**spec,'sourceSha256':digest(src/spec['sourceFile']),'homographyOriginalToRectified':H.tolist(),'method':'Explicit source-photo quadrilateral, deterministic OpenCV perspective transform, alpha boundary/exclusions. Original characters preserved; no generated legends. Rotation occurs after rectification.'}
def vertical_hits(m,xy):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2]-a;c=t[:,2,:2]-a;den=b[:,0]*c[:,1]-b[:,1]*c[:,0];good=np.abs(den)>1e-10;tr=t[good];b=b[good];c=c[good];v=np.asarray(xy)-a[good];den=den[good];u=(v[:,0]*c[:,1]-v[:,1]*c[:,0])/den;w=(b[:,0]*v[:,1]-b[:,1]*v[:,0])/den;ok=(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7);return tr[ok,0,2]+u[ok]*(tr[ok,1,2]-tr[ok,0,2])+w[ok]*(tr[ok,2,2]-tr[ok,0,2])
def paper_surface(m,bounds):
 verts=[];faces=[]
 for tri,n in zip(m.triangles,m.face_normals):
  if n[2]>=-.05 or tri[:,2].min()>.501 or tri[:,0].max()<bounds[0]or tri[:,0].min()>bounds[2]or tri[:,1].max()<bounds[1]or tri[:,1].min()>bounds[3]:continue
  poly=[p.copy()for p in tri]
  for ax,lim,sgn in [(0,bounds[0],1),(0,bounds[2],-1),(1,bounds[1],1),(1,bounds[3],-1)]:
   clipped=[]
   for a,b in zip(poly,poly[1:]+poly[:1]):
    da=(a[ax]-lim)*sgn;db=(b[ax]-lim)*sgn
    if da>=-1e-9:clipped.append(a)
    if da*db<0:clipped.append(a+(b-a)*(da/(da-db)))
   poly=clipped
   if len(poly)<3:break
  if len(poly)<3:continue
  z=vertical_hits(m,np.mean(poly,axis=0)[:2])
  if not len(z)or abs(z.min()-np.mean(poly,axis=0)[2])>.003:continue
  for i in range(1,len(poly)-1):
   t=np.array([poly[0],poly[i],poly[i+1]]);t[:,2]-=.015
   if np.linalg.norm(np.cross(t[1]-t[0],t[2]-t[0]))<1e-9:continue
   k=len(verts);verts.extend(t);faces.append([k,k+1,k+2])
 assert faces;return trimesh.Trimesh(vertices=verts,faces=faces,process=False)
def photo_paper_bridge(back):
 #Exact native aperture boundary, not a fabricated landing. The target backside
 #photo independently shows continuous printed paper across this programming opening.
 section=back.section(plane_origin=[0,0,.201],plane_normal=[0,0,1]);loops=[a for a in section.discrete if abs(a[:,0].min()+45)<.05 and abs(a[:,0].max()+31.8)<.05];assert len(loops)==1
 pts=loops[0][:-1,:2].tolist();q=cq.Workplane('XY').polyline(pts).close().extrude(.015).translate((0,0,.185));m=mesh(q);m.update_faces(m.face_normals[:,2]<-.99);m.remove_unreferenced_vertices();assert len(m.faces);return m
def build(id,output):
 src=ROOT/'web/platform/assets'/id;p=json.load(open(src/'model-plan.json'));assert digest(__file__)==p['reproducer']['sha256'];out=Path(output);out.mkdir(parents=True,exist_ok=True)
 for f,sha in p['retainedInputs'].items():
  assert digest(src/f)==sha,f
  if out.resolve()!=src.resolve():shutil.copyfile(src/f,out/f)
 if out.resolve()!=src.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buffers=[];off=0;fidelity=[]
 def add(name,m,role,color,sources,basis='image-measurement',notes='',**extra):
  nonlocal off
  arr=np.concatenate([m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,0)],1).astype('<f4');parts.append(dict(name=name,role=role,color=color,sourceIds=sources,basis=basis,notes=notes,byteOffset=off,vertexCount=len(arr),boundsMm=m.bounds.tolist(),**extra));buffers.append(arr.tobytes());off+=arr.nbytes
 def made(name,q,role,color,sources=['photo-front','dimensions'],**extra):add(name,mesh(q),role,color,sources,notes='Photo/drawing envelope only; local thickness, hidden attachment and detailed package profile are estimates. No input/output behavior.',**extra)
 kind=p['kind'];derived=p['derivedParts'].copy();groups=[]
 if kind!='cardkb':
  native=trimesh.load(src/'source.stl',process=True).split(only_watertight=False);back=None
  for sel in p['nativeCad']['selectedComponents']:
   m=native[sel['index']].copy();m.apply_transform(p['nativeCad']['matrixRows']);add(sel['name'],m,sel['role'],sel['color'],['manufacturer-cad'],'manufacturer-cad','Exact SKU source component retained under rigid millimetre transform. No rescaling/flattening/re-triangulation.');values=np.frombuffer(buffers[-1],'<f4').reshape(-1,6)[:,:3];err=float(np.max(np.abs(values-m.vertices[m.faces].reshape(-1,3))));assert err<.05;fidelity.append(dict(component=sel['index'],name=sel['name'],triangles=len(m.faces),exportFloatMaxErrorMm=err,scale=1,passed=True))
   if sel['name']=='shell-back':back=m
  for paper in p['paperSurfaces']:
   surface=paper_surface(back,paper['boundsMm']);extra={}
   if paper.get('photoSupportedBridge'):
    bridge=photo_paper_bridge(back);extra['paperBridge']=dict(sourceSectionZMm=.201,planeZMm=.185,triangleStart=len(surface.faces),triangleCount=len(bridge.faces),areaMm2=float(bridge.area),basis='Exact SKU photograph shows continuous paper across native programming aperture. Independent thin paper only; no hidden plastic support.');surface=trimesh.util.concatenate([surface,bridge])
   add(paper['id'],surface,'label','#ffffff',['photo-back','manufacturer-cad'],notes='Paper follows existing outward-visible native back surfaces with0.015mm offset and continuous photo UV. Explicit photo-supported bridge spans native programming aperture for8Angle/8Encoder only; no invented plastic backing.',texture=dict(file=paper['texture'],projection='xy',side='back',boundsMm=paper['boundsMm'],mode='decal',minNormalZ=.01),**extra)
  fixed=['pcb-main']+[d['id']for d in derived if d['kind']=='connector-visual'];front=[]
  if kind in ['bytebutton','byteswitch']:
   for i in range(8):
    x=(i-3.5)*6.8
    if kind=='bytebutton':
     made(f'button-{7-i}-body',cyl(2.12,3.7,7.8).translate((x,0,0)),'component','#1b1d1c');made(f'button-{7-i}-cap',cyl(1.88,.5,11.5).translate((x,0,0)),'component','#171b19');fixed +=[f'button-{7-i}-body',f'button-{7-i}-cap']
    else:
     made(f'switch-{7-i}-mount',cyl(2.22,1,11).translate((x,0,0)),'component','#282a27');made(f'switch-{7-i}-bushing',cyl(1.5,1.4,12).cut(cyl(.85,1.6,11.9)).translate((x,0,0)),'metal','#b9bdb7');made(f'switch-{7-i}-lever',cyl(.82,6.2,13.4).cut(cyl(.47,1.8,18.0)).translate((x,0,0)),'metal','#c9cec7');fixed +=[f'switch-{7-i}-mount',f'switch-{7-i}-bushing',f'switch-{7-i}-lever']
   front=['shell-front','native-front-insert','front-paper'];groups=[dict(id='front-cover',label='Front cover / paper',parts=front,offsetMm=[0,0,25],sourceIds=['manufacturer-cad','photo-front']),dict(id='back-cover',label='Back cover / paper',parts=['shell-back','back-paper'],offsetMm=[0,0,-18],sourceIds=['manufacturer-cad','photo-back'])]
  else:
   top=p['dimensions']['depth'];profile=[(3.55,8.2),(3.55,10.0),(4.8,10.0),(5,10.4),(4.75,top-1),(4.1,top-.55),(4.1,top)]
   #72 fixed flute vertices follow the photographed knurled silhouette, not a smooth generic cylinder.
   rings=[]
   for rad,z in profile:
    rings.extend([[rad*(1 if j%3 else .93)*math.cos(j*math.tau/72),rad*(1 if j%3 else .93)*math.sin(j*math.tau/72),z]for j in range(72)])
   faces=[]
   for k in range(len(profile)-1):
    for j in range(72):a=k*72+j;b=k*72+(j+1)%72;c=(k+1)*72+j;d=(k+1)*72+(j+1)%72;faces +=[[a,b,c],[b,d,c]]
   for j in range(1,71):faces +=[[0,j+1,j],[(len(profile)-1)*72,(len(profile)-1)*72+j,(len(profile)-1)*72+j+1]]
   for i in range(8):
    x=-40.6+13*i;m=trimesh.Trimesh(vertices=np.array(rings)+[x,0,0],faces=faces,process=False);add(f'knob-{i+1}-body',m,'component','#191d1b',['photo-front','dimensions'],notes='Photographed fluted knob diameter10mm/pitch13mm; hidden shaft fit and number/shape of fine flutes estimated. Fixed visual pose, not an encoder or potentiometer.');made(f'knob-{i+1}-top',cyl(3.45,.13,top-.10).translate((x,0,0)),'component','#43b6cc'if kind=='angle'else'#e6e7df');made(f'knob-{i+1}-pointer',box(.45,1.8,.04,top+.005).translate((x,-2.65,0)),'component','#353e39');fixed +=[f'knob-{i+1}-body',f'knob-{i+1}-top',f'knob-{i+1}-pointer']
   made('switch-end-body',box(2.0,4.4,2,7.8),'component','#252a26');#move proper slot below
   #The source slot centre isx59; never leave a second component at the board centre.
   last=parts[-1];raw=np.frombuffer(buffers[-1],'<f4').copy().reshape(-1,6);raw[:,0]+=59;buffers[-1]=raw.tobytes();last['boundsMm']=(np.array(last['boundsMm'])+[59,0,0]).tolist()
   made('switch-end-slider',box(1.5,2,1.1,9.8).translate((59,-1,0)),'component','#d7d9d1');fixed +=['switch-end-body','switch-end-slider']
   for i,x in enumerate([-47.1]+[-40.6+13*j for j in range(8)]):made(f'unlit-rgb-window-{i}',box(1.0,2.9,.55,7.55).translate((x,9,0)),'optics','#c5cbbf');fixed.append(f'unlit-rgb-window-{i}')
   groups=[dict(id='front-cover',label='Front native cover',parts=['shell-front'],offsetMm=[0,0,30],sourceIds=['manufacturer-cad','photo-front']),dict(id='back-cover',label='Back native cover / paper',parts=['shell-back','back-paper'],offsetMm=[0,0,-18],sourceIds=['manufacturer-cad','photo-back'])]
 else:
  board=box(84,54,1,0,5).cut(cyl(2.6,1.2,-.1).translate((-37,22.4,0)));made('pcb-main',board,'pcb','#cbd5cf',['dimensions','photo-front','photo-back']);parts[-1]['layoutStatus']='UNKNOWN: visible photo appearance only; no PCB engineering/native board CAD';fixed=['pcb-main','pcb-front-photo','pcb-back-photo','pcb-unknown-back','grove-1']
  keyframe=box(4.2,4.2,1.3,1,.28);metal=box(3.65,3.65,.18,2.3,.25).cut(cyl(1.4,.4,2.2));button=cyl(1.05,.27,2.48)
  for key in p['keyPositions']:
   x,y=key['xyMm'];name='key-'+key['id'];made(name+'-frame',keyframe.translate((x,y,0)),'component','#e4e6dc');made(name+'-metal',metal.translate((x,y,0)),'metal','#b5b5a0');made(name+'-contact',button.translate((x,y,0)),'metal','#b8a458');fixed +=[name+'-frame',name+'-metal',name+'-contact']
   leads=trimesh.util.concatenate([rect([.8,.5,.18],[x+a,y+b,1.09])for a in [-1.6,1.6]for b in [-2.4,2.4]]);add(name+'-leads',leads,'metal','#a2a895',['photo-front'],notes='Visible package terminal envelope, not verified routing.');fixed.append(name+'-leads')
  made('atmega-visible-package',box(7,7,.9,1,.15).translate((-35.5,-2.2,0)),'component','#222d26');fixed.append('atmega-visible-package')
  leads=trimesh.util.concatenate([rect([.65,.32,.18],[-35.5+s*3.8,-2.2+(i-3.5)*.8,1.12])for i in range(8)for s in [-1,1]]+[rect([.32,.65,.18],[-35.5+(i-3.5)*.8,-2.2+s*3.8,1.12])for i in range(8)for s in [-1,1]]);add('atmega-visible-leads',leads,'metal','#929e8b',['photo-front'],notes='32 visible lead envelopes, exact footprint/tolerance remains unverified.');fixed.append('atmega-visible-leads');made('rgb-visible-unlit',box(3,3,.6,1).translate((-26.5,-5.5,0)),'component','#e3e8de');fixed.append('rgb-visible-unlit');groups=[]
 for group in groups:group['notes']='Viewing separation only; source-backed shell and its printed surface stay together. PCB, soldered ports and component envelopes remain fixed. Hidden attachment unverified.'
 (out/'geometry.bin').write_bytes(b''.join(buffers));textures=[texture(src,out,s)for s in p['textures']]
 if kind=='cardkb':
  im=Image.new('RGBA',(512,128));d=ImageDraw.Draw(im);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',100);d.text((256,64),'UNKNOWN',font=font,fill='#415045',anchor='mm');im.save(out/'pcb-unknown.png');textures.append(dict(file='pcb-unknown.png',method='Author annotation, not manufacturer printing. Readable bold100px monospaced512x128 transparent UNKNOWN; physical PCB engineering/layout is unknown despite known photographed appearances.'))
 meta=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=derived,dimensions=p['dimensions'],presentation=dict(bodySizeMm=p['bodySizeMm'],inspectionGroups=groups),referencePhotos=p['referencePhotos'],textures=textures,connectorAnchors=p['connectorAnchors'],sourceTransform=p.get('nativeCad'),omittedComponents=p.get('omittedComponents',[]),reviewViews=p['reviewViews'],provenance=p['provenance'],limitations=p['limitations']);meta['artifacts']={x.name:digest(x)for x in sorted(out.iterdir())if x.is_file()and x.name!='model.json'};put(out/'model.json',meta);return meta,dict(schemaVersion='1',id=id,modelSha256=digest(out/'model.json'),geometrySha256=digest(out/'geometry.bin'),nativeGeometry=fidelity,status='partial',dimensions='Actual Three complete assembly checked separately. Native10mm long-control case retained despite drawing8mm conflict.',limitations=p['limitations'])
def main():
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('--output',type=Path,required=True);a.add_argument('--publish',action='store_true');a.add_argument('ids',nargs='*',choices=IDS);p=a.parse_args()
 for id in p.ids or IDS:
  out=p.output/id
  if not p.publish and(ROOT/'web/platform/assets').resolve()in out.resolve().parents:a.error('Scratch output required unless --publish')
  meta,ver=build(id,out)
  if p.publish:put(ROOT/'docs/platform/evidence'/id/'verification.json',ver)
  old=ROOT/'web/platform/assets'/id/'model.json';same=not old.exists()or old.read_bytes()==(out/'model.json').read_bytes();print(json.dumps(dict(id=id,artifacts=len(meta['artifacts']),modelJsonByteIdentical=same)))
  if not p.publish and not same:raise SystemExit('Rebuild differs')
if __name__=='__main__':main()
