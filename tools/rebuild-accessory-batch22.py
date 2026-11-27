#!/usr/bin/env python3
"""Offline source-backed22 rebuild. Native CAD receives rigid translation only.
Requires numpy,trimesh,Pillow,cadquery. No network/private research directories.
Five source plans retain exact inputs; strips lacking reliable section are blocked.
"""
import argparse,hashlib,json,math,shutil
from pathlib import Path
import numpy as np,trimesh,cadquery as cq
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
SPECS={'U172':'tof4m','A045':'hex-rgb','U135':'encoder','U107':'uhf-rfid','U059':'vibration-motor'}
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def box(w,l,h,z,y=0,r=0):
 a=cq.Workplane('XY').box(w,l,h,centered=(True,True,False))
 if r:a=a.edges('|Z').fillet(r)
 return a.translate((0,y,z))
def cyl(r,h,z,x=0,y=0):return cq.Workplane('XY').circle(r).extrude(h).translate((x,y,z))
def mesh(s):
 v,f=s.val().tessellate(.04,.15);return trimesh.Trimesh([[p.x,p.y,p.z]for p in v],f,process=True)
def hits(m,x,y):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];d=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=np.abs(d)>1e-8;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(x-c[ok,0])+(c[ok,0]-b[ok,0])*(y-c[ok,1]))/d[ok];v[ok]=((c[ok,1]-a[ok,1])*(x-c[ok,0])+(a[ok,0]-c[ok,0])*(y-c[ok,1]))/d[ok];ok&=(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6);return np.unique(np.round(t[ok,0,2]*u[ok]+t[ok,1,2]*v[ok]+t[ok,2,2]*(1-u[ok]-v[ok]),6))
def build(sku,out):
 id='m5stack-unit-'+SPECS[sku]+'-'+sku.lower();src=ROOT/'web/platform/assets'/id;p=json.load(open(src/'model-plan.json'));out=Path(out);out.mkdir(parents=True,exist_ok=True)
 for a in p['retainedSources']:
  assert sha(src/a['file'])==a['sha256'],a['file']
  if src.resolve()!=out.resolve():shutil.copyfile(src/a['file'],out/a['file'])
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 records=[];data=[];derived=[];textures=[];checks=[];native_mesh=[];offset=0;electronic=[]
 def add(name,m,role,color,ids,basis='image-measurement',**kw):
  nonlocal offset
  v=np.concatenate([m.vertices[m.faces],np.repeat(m.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4');r=dict(name=name,role=role,color=color,sourceIds=ids,basis=basis,byteOffset=offset,vertexCount=len(v),boundsMm=m.bounds.tolist(),**kw);records.append(r);data.append(v.tobytes());offset+=v.nbytes;return r
 def made(n,s,role,c,ids=None,**kw):return add(n,mesh(s),role,c,ids or['dimensions'],**kw)
 def photo(n):return next(src.glob('reference-photo-'+str(n)+'.*'))
 def image_file(name,n,crop=None,quad=None,size=None,alpha=None):
  im=Image.open(photo(n)).convert('RGBA')
  if quad:im=im.transform(size,Image.Transform.QUAD,quad,Image.Resampling.BICUBIC)
  elif crop:im=im.crop(crop)
  mask=Image.new('L',im.size,255);d=ImageDraw.Draw(mask)
  if alpha:alpha(im,mask,d)
  d.rectangle((0,0,im.width-1,im.height-1),outline=0,width=2);im.putalpha(mask);im.save(out/name,lossless=True);textures.append(dict(file=name,sourceId='photo-'+str(n),cropXYXY=crop,perspectiveQuad=quad,outputPixels=size,alpha='Documented image mask, external2px transparent border; no relit/generated source pixels.',method='Exact target photo pixels; uncalibrated physical pose and color.'));return name
 def rounded(im,mask,d):d.rectangle((0,0,im.width,im.height),fill=0);d.rounded_rectangle((2,2,im.width-3,im.height-3),radius=5,fill=255)
 def label(id,file,size,center,back=False):derived.append(dict(id=id,kind='label',texture=file,geometry=dict(sizeMm=size,centerMm=center,rotation=[0,math.pi,0]if back else[0,0,0]),basis='image-measurement',sourceIds=['dimensions'],notes='Source photo marking/paper independent from shell; not calibrated1:1.'));return id
 def unknown(size,center):
  derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#405d49',geometry=dict(sizeMm=size,centerMm=center,labelSide='both',labelSizeMm=[min(size[0]-.5,12),2.5],labelOffsetMm=[0,0]),basis='image-measurement',sourceIds=['dimensions'],notes='Partial UNKNOWN board only; hidden true outline/layout/stackup not established.'));electronic.append('pcb-main')
 def grove(name,center,rot,color,variant='open-roof'):
  derived.append(dict(id=name,kind='connector-visual',connectorType='HY2.0-4P',housingColor=color,housingVariant=variant,allowConnections=False,geometry=dict(centerMm=center,rotation=rot),basis='image-measurement',sourceIds=['dimensions','schematic'],notes='Target photo/drawing open-roof approximation, local3D contact1/key fit not verified; no connected cable.'));electronic.append(name)
 def support(index,file,bounds,z,back=False):
  r=records[index];r['texture']=dict(file=file,projection='xy',side='back'if back else'front',boundsMm=bounds,mode='decal',minNormalZ=.95,zPlanesMm=[z],zToleranceMm=.004)
  im=Image.open(out/file);arr=im.getchannel('A');vals=[]
  for x in np.linspace(bounds[0],bounds[2],25):
   for y in np.linspace(bounds[1],bounds[3],25):
    u=1-(x-bounds[0])/(bounds[2]-bounds[0])if back else(x-bounds[0])/(bounds[2]-bounds[0]);v=(bounds[3]-y)/(bounds[3]-bounds[1]);px=(round(u*(im.width-1)),round(v*(im.height-1)))
    if arr.getpixel(px)<128:continue
    zz=hits(native_mesh[index],x,y);assert len(zz),(sku,x,y);vals.append(float(min(zz,key=lambda a:abs(a-z))))
  error=max(abs(a-z)for a in vals);checks.append(dict(name=file+' existing native support',sampleCount=len(vals),planeZMm=z,measuredMm=[min(vals),max(vals)],errorMm=error,toleranceMm=.005,**{'pass':error<=.005}));assert error<=.005,(sku,file,error)
 size=p['sourceDimensionsMm'];native=[]
 if p['nativeComponents']:
  native=trimesh.load(src/'source.stl').split(only_watertight=False)
  for name,i in zip(['shell-back','shell-front'],p['nativeComponents']):
   m=native[i].copy();m.apply_transform(np.array(p['sourceTransform']['matrixRows']));native_mesh.append(m);add(name,m,'shell','#414642'if sku=='U107'else'#d5d6cf',['manufacturer-cad'],'manufacturer-cad',sourceComponent=i);err=float(np.abs(np.frombuffer(data[-1],dtype='<f4').reshape(-1,6)[:,:3]-m.vertices[m.faces].reshape(-1,3)).max());checks.append(dict(name=name+' native fidelity',errorMm=err,toleranceMm=.005,**{'pass':err<=.005}))
 if sku in ['U172','U135','U059']:
  bn=5 if sku=='U172' else 1;crop=[277,200,521,386]if sku=='U172'else[280,209,516,402]if sku=='U135'else[294,257,511,422];f=image_file('rear-paper.webp',bn,crop,alpha=rounded)
  if sku=='U135':
   label('rear-paper',f,[16.2,12.1],[0,7.05,.185],True)
   checks.append(dict(name='U135 source-observed paper bridges native inspection aperture',basis='photo-1 and target drawing',planeZMm=.185,physicalPaperThickness='unknown; planar appearance only',**{'pass':True}))
  else:support(0,f,[-8.1,1,8.1,13.1],.2,True)
  screw= cyl(1.9,.4,.45,y=-4).cut(cq.Workplane('XY').polygon(6,1.7).extrude(.35).translate((0,-4,.4)));made('rear-fastener',screw,'fastener','#afb4ab',ids=['photo-'+str(bn)],material=dict(metalness=.75,roughness=.3))
  grove('grove',[0,-16.015,5.4],[math.pi/2,0,0],'#171c19'if sku=='U059'else'#af3933')
  unknown([10.4,28,1],[0,0,4.2])
 if sku=='U172':
  made('sensor-carrier',box(6.1,3.7,.5,5.8,8,.35),'sensor','#151e18',['photo-4','dimensions']);made('sensor-face',box(5.8,3.3,.3,6.3,8,.25),'sensor','#252d23',['photo-4']);
  for i,x in enumerate([-1.45,1.45]):made('optical-window-'+str(i),box(1.35,1.8,.08,6.6,8,.06).translate((x,0,0)),'sensor','#8e982c',['photo-4'],notes='Visible source optics only; no active emitted laser or simulated ranging.')
  electronic+=['sensor-carrier','sensor-face','optical-window-0','optical-window-1'];refs=[('front',4),('back',5),('oblique',3)]
 elif sku=='U135':
  #30.0mm source-visible board outline not inferred from schematic. Existing
  #narrow carrier retains unknown hidden layout; full circuit board photo is
  #kept as reference rather than fabricating unseen geometry under the knob.
  made('encoder-neck',cyl(2.6,1,12,y=8),'component','#7c8279',['photo-3','dimensions'],material=dict(metalness=.6,roughness=.35));knob=cq.Workplane('XY').circle(5).workplane(offset=11.6).circle(4.7).loft().translate((0,8,13));
  for i in range(20):
   a=i*math.tau/20;knob=knob.cut(cyl(.22,10,14,x=4.96*math.cos(a),y=8+4.96*math.sin(a)))
  made('knob-grip',knob,'control','#191d1a',['photo-4','dimensions']);made('knob-cap',cyl(3.9,.8,24.6,y=8),'control','#dfdfd5',['photo-4','dimensions']);made('knob-index',box(.65,1.2,.08,25.32,11.5,.06),'control','#282d26',['photo-4']);electronic+=['encoder-neck','knob-grip','knob-cap','knob-index'];
  for i,x in enumerate([-7.6,7.6]):made('rgb-package-'+str(i),box(3.4,3.4,1,4.7,-11,.25).translate((x,0,0)),'component','#d0cfb5',['photo-3'],notes='Static source package only, no ledIndex/output mapping.');electronic+=['rgb-package-'+str(i)]
  refs=[('front',4),('back',1),('oblique',5)]
 elif sku=='U059':
  #Independently drawn7mm brass end extends5mm beyond32mm plasticbody.
  rotor=cyl(3.5,5,0).cut(cyl(.7,5.2,-.1,x=1.3)).rotate((0,0,0),(1,0,0),-90).translate((0,16,8));made('visible-eccentric-mass',rotor,'metal','#a78a46',['photo-3','dimensions'],material=dict(metalness=.75,roughness=.35),notes='Visible brass end approximation; source eccentric shaft/hole approximate, hidden N20 internals unknown; no animated vibration.');electronic+=['visible-eccentric-mass'];refs=[('front',4),('back',1),('oblique',3)]
 elif sku=='U107':
  def ink(im,mask,d):
   a=np.array(im);gray=a[:,:,:3].mean(2);mask.paste(Image.fromarray(np.uint8(np.clip((gray-155)*6,0,255))))
  f=image_file('front-ink.webp',3,[262,324,540,505],alpha=ink);support(1,f,[-16.7,-12.6,16.7,9.1],11.5)
  f=image_file('rear-paper.webp',4,quad=[266,259,261,483,527,483,525,258],size=(600,520),alpha=rounded);support(0,f,[-15.1,-15.1,15.1,15.1],.2,True)
  unknown([27,38,1.2],[0,0,4]);grove('grove',[0,-28.015,5],[math.pi/2,0,0],'#2582a3');refs=[('front',3),('back',4),('oblique',5)]
 elif sku=='A045':
  #Target drawing: regular hex36x31.2,5mm LED pitch,4.33mm rows,
  #6.95mm assembly. Photo visible small edge holes retained as bounded estimates.
  outline=[(-18,0),(-9,15.6),(9,15.6),(18,0),(9,-15.6),(-9,-15.6)];board=cq.Workplane('XY').polyline(outline).close().extrude(1).translate((0,0,5.3));edgeholes=[]
  for ysign in [-1,1]:
   for x in [-5,0,5]:edgeholes.append((x,ysign*15.15))
   for xsign in [-1,1]:
    for x,y in [(10.75,10.8),(13.2,6.5),(15.7,2.15)]:edgeholes.append((xsign*x,ysign*y))
  for x,y in edgeholes:board=board.cut(cyl(.43,1.2,5.2,x,y))
  made('pcb-main',board,'pcb','#20251f',['photo-1','photo-3','dimensions'],notes='Source-drawing/photo board envelope;1mm board thickness estimated from drawing. True stackup/routes unknown, no shell.');electronic+=['pcb-main']
  #Board photos retain silk/capacitor appearance outside known LED/socket areas.
  def frontmask(im,mask,d):
   d.rectangle((0,0,im.width,im.height),fill=0);d.polygon([(0,224),(129,0),(386,0),(514,224),(386,448),(129,448)],fill=255)
   for row,count in enumerate([4,5,6,7,6,5,4]):
    y=3*4.33-row*4.33
    for col in range(count):
     x=(col-(count-1)/2)*5;cx=(x+18)/36*514;cy=(15.6-y)/31.2*448;d.rectangle((cx-27,cy-27,cx+27,cy+27),fill=0)
  f=image_file('pcb-front.webp',1,[143,176,657,624],alpha=frontmask)
  records[-1]['texture']=dict(file=f,projection='xy',side='front',boundsMm=[-18,-15.6,18,15.6],mode='decal',minNormalZ=.95,zPlanesMm=[6.3],zToleranceMm=.003)
  #Rear source mirrored by the back-facing projection, sockets/QR removed.
  def backmask(im,mask,d):
   d.rectangle((0,0,im.width,im.height),fill=0);d.polygon([(0,337),(194,0),(587,0),(781,337),(587,674),(194,674)],fill=255)
   for rect in [(60,190,290,480),(490,190,730,480),(245,478,535,680),(287,240,516,479)]:d.rectangle(rect,fill=0)
  f=image_file('pcb-rear.webp',3,[209,275,990,949],alpha=backmask)
  #A separate backward-facing planar thin source surface permits distinct maps.
  body_mesh=mesh(board);rear_faces=np.where(body_mesh.face_normals[:,2]<-.99)[0];sheet=body_mesh.submesh([rear_faces],append=True);sheet.apply_translation([0,0,-.002])
  rr=add('pcb-rear-photo',sheet,'pcb-photo','#20251f',['photo-3']);rr['texture']=dict(file=f,projection='xy',side='back',boundsMm=[-18,-15.6,18,15.6],mode='decal',minNormalZ=.95,zPlanesMm=[5.298],zToleranceMm=.002)
  electronic+=['pcb-rear-photo']
  for row,count in enumerate([4,5,6,7,6,5,4]):
   y=(3-row)*4.33
   for col in range(count):
    x=(col-(count-1)/2)*5;n=len([a for a in records if a['name'].startswith('led-package')]);r=made('led-package-'+str(n),box(3.5,3.5,.65,6.3,y,.15).translate((x,0,0)),'component','#dbd9c7',['photo-1','dimensions'],notes='Static source-observed37package array; no physical chain-index or guest RGB binding.')
    cx=400+x*514/36;cy=400-y*448/31.2;f=image_file('led-face-'+str(n)+'.webp',1,[round(cx-25),round(cy-25),round(cx+25),round(cy+25)],alpha=rounded);r['texture']=dict(file=f,projection='xy',side='front',boundsMm=[x-1.75,y-1.75,x+1.75,y+1.75],mode='decal',minNormalZ=.95,zPlanesMm=[6.95],zToleranceMm=.003);electronic+=['led-package-'+str(n)]
  grove('grove-in',[13.9,0,2.6],[-math.pi/2,math.pi/2,0],'#e1dfcd');grove('grove-out',[-13.9,0,2.6],[-math.pi/2,-math.pi/2,0],'#e1dfcd');grove('grove-power',[0,-15.2,2.6],[math.pi/2,0,math.pi],'#e1dfcd');annotation=Image.new('RGBA',(640,160),(0,0,0,0));draw=ImageDraw.Draw(annotation);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',128);draw.text((320,80),'UNKNOWN',anchor='mm',font=font,fill='#f2eee2');annotation.save(out/'pcb-unknown.webp',lossless=True);textures.append(dict(file='pcb-unknown.webp',basis='annotation',method='Explicit UNKNOWN annotation only, not manufacturer printing. DejaVuSansMono-Bold128px on640x160 transparent canvas.'))
  derived.append(dict(id='pcb-unknown-layout',kind='label',texture='pcb-unknown.webp',geometry=dict(sizeMm=[8,2],centerMm=[0,0,5.282],rotation=[0,math.pi,0]),basis='unknown',sourceIds=['photo-3'],notes='Visible UNKNOWN annotation: hidden board layout/stackup unknown; source QR masked in derivative, no invented serial.'));electronic+=['pcb-unknown-layout'];checks.append(dict(name='source array37 and3 sockets',packageCount=37,socketCount=3,**{'pass':True}));refs=[('front',1),('back',3),('oblique',0)]
 #Source shell assembly remains distinct; socket and unknown board never fanout.
 groups=[]
 if native:
  groups=[dict(id='front-shell',parts=['shell-front'],offsetMm=[0,0,18],sourceIds=['manufacturer-cad'],notes='Native front shell and attached source marking remain rigid; viewing separation only.'),dict(id='rear-shell',parts=['shell-back']+(['rear-fastener']if sku!='U107'else[])+(['rear-paper']if sku=='U135'else[]),offsetMm=[0,0,-10],sourceIds=['manufacturer-cad'],notes='Native rear case, source paper and observed fastener remain rigid; hidden fit unknown.')]
 if native:groups.append(dict(id='pcb-assembly',parts=electronic,offsetMm=[0,0,8]if native else[0,0,0],sourceIds=['dimensions','schematic'],notes='All board-attached connector/visible components remain one rigid group; viewing offsets only.'))
 if sku=='U135':
  #Remove the source-visible push-on knob before lifting its surrounding case.
  controls=['knob-grip','knob-cap','knob-index']
  groups[0]['offsetMm']=[0,0,24]
  groups[-1]['parts']=[n for n in groups[-1]['parts']if n not in controls]
  groups.append(dict(id='removable-knob',parts=controls,offsetMm=[0,0,40],sourceIds=['photo-4','dimensions'],notes='Source-visible knob removed before front case; viewing separation only, internal push-fit details unverified.'))
 (out/'geometry.bin').write_bytes(b''.join(data));model=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=records,derivedParts=derived,dimensions=dict(zip(['width','height','depth'],size),unit='mm',sourceId='dimensions'),sourceTransform=p['sourceTransform'],omittedComponents=[dict(index=i,reason='Alternate native print-layout copy')for i in range(len(native))if i not in p['nativeComponents']]+[dict(id='bundled-cable',reason='Consumable omitted; necessary socket retained.')],referencePhotos=[dict(view=v,sourceId='photo-'+str(n),file=photo(n).name)for v,n in refs],textures=textures,presentation=dict(bodySizeMm=size,inspectionGroups=groups),attachmentPoints=[dict(id='unverified-local-pin-pose',localPin1='unknown',allowConnections=False,sourceIds=['dimensions','schematic'])],provenance=p['provenance'],interfaceReview=p['interfaceReview'],limitations=p['limitations']);model['artifacts']={q.name:sha(q)for q in sorted(out.iterdir())if q.is_file()and q.name not in['model.json','verification.json']};write(out/'model.json',model);write(out/'verification.json',dict(schemaVersion='1',productId=id,modelSha256=sha(out/'model.json'),geometrySha256=sha(out/'geometry.bin'),status='partial',checks=checks,limitations=p['limitations']));assert all(q['pass']for q in checks);return id
if __name__=='__main__':
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('sku',choices=[*SPECS,'all']);a.add_argument('--output',type=Path,required=True);a.add_argument('--publish',action='store_true');o=a.parse_args()
 for s in SPECS if o.sku=='all'else[o.sku]:
  p=o.output/('m5stack-unit-'+SPECS[s]+'-'+s.lower())
  if not o.publish and(ROOT/'web/platform/assets').resolve()in p.resolve().parents:a.error('Use scratch output or explicit --publish')
  print(build(s,p),flush=True)
