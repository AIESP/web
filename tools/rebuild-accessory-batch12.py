#!/usr/bin/env python3
"""Offline source-backed batch12 rebuild; no network, firmware or connected pins.
Requires numpy, trimesh, Pillow and cadquery/OCP. Native meshes use rigid matrices.
Mini cradles/controls and MIC top are explicit target-specific approximations.
"""
import argparse,hashlib,json,math,shutil
from pathlib import Path
import numpy as np,trimesh,cadquery as cq
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
SPECS={
'U234':dict(id='m5stack-chain-env-u234',family='chain',front=6,back=7,ext='jpg',oblique=1),
'U226':dict(id='m5stack-chain-mic-u226',family='chain',front=4,back=5,ext='webp',oblique=1),
'U053-D':dict(id='m5stack-hat-env-iii-u053d',family='hat',front=4,back=1,ext='webp',oblique=3),
'U156':dict(id='m5stack-hat-mini-joyc-u156',family='mini',front=5,back=6,ext='webp',oblique=3),
'U157':dict(id='m5stack-hat-mini-encoder-u157',family='mini',front=5,back=6,ext='webp',oblique=3),}
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def mesh(q):
 v,f=q.val().tessellate(.04,.15);return trimesh.Trimesh(vertices=[[p.x,p.y,p.z]for p in v],faces=f,process=True)
def box(w,h,d,z=0,cy=0,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if r:q=q.edges('|Z').fillet(r)
 return q.translate((0,cy,z))
def cyl(r,h,z=0,x=0,y=0):return cq.Workplane('XY').circle(r).extrude(h).translate((x,y,z))
def vertical_hits(m,xy):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=abs(den)>1e-8;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(xy[0]-c[ok,0])+(c[ok,0]-b[ok,0])*(xy[1]-c[ok,1]))/den[ok];v[ok]=((c[ok,1]-a[ok,1])*(xy[0]-c[ok,0])+(a[ok,0]-c[ok,0])*(xy[1]-c[ok,1]))/den[ok];hit=ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6);return np.unique(np.round(t[hit,0,2]*u[hit]+t[hit,1,2]*v[hit]+t[hit,2,2]*(1-u[hit]-v[hit]),6))
def mini_outline(start,length=81.05):
 c=length-12
 return cq.Workplane('XY').moveTo(-10.5,start).lineTo(10.5,start).threePointArc((11.56,start+.44),(12,start+1.5)).lineTo(12,c).threePointArc((0,length),(-12,c)).lineTo(-12,start+1.5).threePointArc((-11.56,start+.44),(-10.5,start)).close()

def build(sku,out):
 c=SPECS[sku];id=c['id'];src=ROOT/'web/platform/assets'/id;p=json.load(open(src/'model-plan.json'));out=Path(out);out.mkdir(parents=True,exist_ok=True)
 for f in p['retainedSources']:
  assert sha(src/f['file'])==f['sha256'],f
  if src.resolve()!=out.resolve():shutil.copyfile(src/f['file'],out/f['file'])
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];derived=[];chunks=[];meshes=[];offset=0;textures=[];checks=[];groups=[]
 def add(name,m,role,color,sourceIds,basis='image-measurement',**kw):
  nonlocal offset
  values=np.concatenate([m.vertices[m.faces],np.repeat(m.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4');parts.append(dict(name=name,role=role,color=color,sourceIds=sourceIds,basis=basis,byteOffset=offset,vertexCount=len(values),boundsMm=m.bounds.tolist(),**kw));chunks.append(values.tobytes());meshes.append(m);offset+=values.nbytes;return parts[-1]
 def made(name,q,role='component',color='#343a37',sourceIds=None,**kw):return add(name,mesh(q),role,color,sourceIds or['dimensions','photo-0'],**kw)
 def photo(file,sourceId,crop,rotation=0,polygon=None,exclusions=None,radius=5):
  source=src/next(s['file']for s in p['retainedSources']if s['file'].startswith('reference-'+sourceId+'.'));im=Image.open(source).convert('RGBA').rotate(rotation);im=im.crop(crop);alpha=Image.new('L',im.size,0);d=ImageDraw.Draw(alpha)
  if polygon:d.polygon(polygon,fill=255)
  else:d.rounded_rectangle((3,3,im.width-4,im.height-4),radius=radius,fill=255)
  for ring in exclusions or[]:d.polygon(ring,fill=0)
  # Transparent edge prevents UV clamp from repeating paper pixels onto housing.
  d.rectangle((0,0,im.width-1,im.height-1),outline=0,width=3);im.putalpha(alpha);im.save(out/file,lossless=True);textures.append(dict(file=file,sourceId=sourceId,normalizedCropXYXY=crop,normalizationRotationDegrees=rotation,polygonPixels=polygon,exclusionsPixels=exclusions,alpha='Real support boundary/holes; transparent 3px exterior; no generated source pixels.'));return file
 def label(name,file,size,center,sourceIds,back=False,notes='Source paper/foil only; camera and surface placement remain approximate.'):
  derived.append(dict(id=name,kind='label',texture=file,geometry=dict(sizeMm=size,centerMm=center,rotation=[0,math.pi,0]if back else[0,0,0]),basis='image-measurement',sourceIds=sourceIds,notes=notes))
 native=None
 if c['family']in['chain','hat']:
  native=trimesh.load(src/'source.stl').split(only_watertight=False);assert len(native)==4;transform=np.array(p['sourceTransform']['matrixRows']);indices=[0,2]if c['family']=='chain'else[0,3]
  for name,n in zip(['shell-lower','shell-upper']if c['family']=='chain'else['shell-main','shell-back'],indices):
   if sku=='U226'and n==2:continue
   m=native[n].copy();m.apply_transform(transform);basis='related-manufacturer-cad'if sku=='U226'else'manufacturer-cad';add(name,m,'shell','#d3d5d1',['manufacturer-cad'],basis,sourceComponent=n,sourceSku='U234'if c['family']=='chain'else'U053-D');err=float(abs(np.frombuffer(chunks[-1],dtype='<f4').reshape(-1,6)[:,:3]-m.vertices[m.faces].reshape(-1,3)).max());checks.append(dict(name=name+' native export fidelity',sourceId='manufacturer-cad',errorMm=err,toleranceMm=.05,**{'pass':err<=.05}))
 if c['family']=='chain':
  if sku=='U226':
   q=box(24,24,4.5,11.5,0,.55).edges('>Z').chamfer(.5).cut(box(21.6,21.6,3.4,11.3,0,.5));q=q.cut(box(21.6,4.8,.5,15.8,8.4,.7)).cut(cyl(5.055,6,11));
   for y in[-11.7,11.7]:q=q.cut(box(.8,2.6,3.0,13.2,y,.35))
   made('shell-upper',q,'shell','#d3d5d1')
   disc=cyl(5,1.0,14.65).union(cyl(5,.32,15.65));disc=disc.cut(box(1.2,3.6,3,14,.8,.59))
   # Source-visible embossed microphone pictogram, approximate shallow groove.
   arc=cyl(1.6,.2,15.87,0,-1.15).cut(cyl(1.13,.25,15.85,0,-1.15)).intersect(box(4,2,.3,15.85,-2.15))
   disc=disc.cut(arc).cut(box(.48,1.5,.2,15.87,-3.05,.15)).cut(box(1.9,.45,.2,15.87,-3.8,.2));made('mic-front-panel',disc,'shell','#d3d5d1')
   made('microphone-visible-dark-port',box(2,4,.3,14.0,.8,.5),'sensor','#202924');upper=['shell-upper','mic-front-panel']
  else:
   made('env-visible-window-bezel',box(12,10,1.0,14.8,0,2).cut(box(6.8,4.8,2,14.3,0,.5)),'shell','#d3d5d1',notes='Commercial source shows a white floor/bezel around the6.8x4.8 sensor window. Printable CAD leaves a larger opening; this source-backed visible fill is approximate and does not establish separate-part manufacturing topology.');
   made('env-visible-package-left',box(2.8,3.4,1.0,13.2,0,.2).translate((-1.6,0,0)),'sensor','#a2a99b');made('env-visible-package-right',box(2.8,3.4,1.0,13.2,0,.25).translate((1.6,0,0)),'sensor','#717c76');upper=['shell-upper','env-visible-window-bezel']
  crop=[450,455,1150,613]if sku=='U234'else[453,455,1149,613];f=photo('front-label.webp',f"photo-{c['front']}",crop,polygon=[[45,3],[crop[2]-crop[0]-45,3],[crop[2]-crop[0]-3,45],[crop[2]-crop[0]-3,155],[3,155],[3,45]])
  next(x for x in parts if x['name']=='shell-upper')['texture']=dict(file=f,projection='xy',side='front',boundsMm=[-10.81,6.02,10.81,10.81],mode='decal',minNormalZ=.95,zPlanesMm=[15.8],zToleranceMm=.008)
  # Full raw rear photo is independently normalized180deg with rigid body pose.
  rear=Image.open(src/f"reference-photo-{c['back']}.{c['ext']}");w,h=rear.size;crop=[649,669,953,934]if sku=='U234'else[647,666,954,936];ncrop=[w-crop[2],h-crop[3],w-crop[0],h-crop[1]];tw=ncrop[2]-ncrop[0];th=ncrop[3]-ncrop[1];f=photo('bottom-label.webp',f"photo-{c['back']}",ncrop,rotation=180,exclusions=[[[tw,65],[tw-78,th/2],[tw,th-65]]]);parts[0]['texture']=dict(file=f,projection='xy',side='back',boundsMm=[-4.9,-4.15,4.8,4.25],mode='decal',minNormalZ=.95,zPlanesMm=[2.5],zToleranceMm=.008)
  # Normalize the independent rear reference with the chosen rigid body pose.
  original=Image.open(src/f"reference-photo-{c['back']}.{c['ext']}").convert('RGBA');original.rotate(180).save(out/'reference-back-normalized.webp',lossless=True);textures.append(dict(file='reference-back-normalized.webp',sourceId=f"photo-{c['back']}",normalizationRotationDegrees=180,method='Lossless rigid image orientation only; original retained separately, no camera fit.'))
  # Near-front side paper from exact target side photograph; narrow paper only.
  sideNum=8 if sku=='U234'else 6;sideFile=src/f'reference-photo-{sideNum}.{c["ext"]}';size=Image.open(sideFile).size;sc=[543,680,1054,966]if size[0]==1600 else[407,510,790,724];f=photo('side-label.webp',f'photo-{sideNum}',sc,radius=18);label('side-paper',f,[14.0,7.8],[0,-11.765,7.4],[f'photo-{sideNum}']);derived[-1]['geometry']['rotation']=[math.pi/2,0,0]
  support=meshes[0].copy();support.vertices=support.vertices[:,[0,2,1]];samples=[]
  alpha=Image.open(out/'side-label.webp').getchannel('A');aw,ah=alpha.size
  for x in np.linspace(-7,7,25):
   for z in np.linspace(3.5,11.3,41):
    if alpha.getpixel((round((x+7)/14*(aw-1)),round((11.3-z)/7.8*(ah-1))))<128:continue
    hits=vertical_hits(support,[x,z]);assert len(hits),('No side-paper support',x,z);samples.append(float(hits.min()))
  error=max(abs(y+11.75)for y in samples);checks.append(dict(name='side paper native face support',sourceId='manufacturer-cad',sampleCount=len(samples),minimumSupportY=min(samples),maximumSupportY=max(samples),paperY=-11.765,outwardGapMm=[min(samples)+11.765,max(samples)+11.765],errorMm=error,toleranceMm=.01,**{'pass':error<=.01}))
  derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#4a6654',geometry=dict(sizeMm=[20,20,1],centerMm=[0,0,8],labelSide='both',labelSizeMm=[12,2],labelOffsetMm=[0,-8.8]),basis='image-measurement',sourceIds=[f"photo-{c['back']}",'dimensions'],notes='UNKNOWN neutral carrier spans source-visible board regions behind rear inspection holes; concealed outline/layers and exact placement unknown.'))
  for idPort,x in [('chain-in',-7.5),('chain-out',7.5)]:derived.append(dict(id=idPort,kind='connector-visual',connectorType='HY2.0-4P',allowConnections=False,housingColor='#e4e2dc',geometry=dict(centerMm=[x,0,2.5],rotation=[0,math.pi,-math.copysign(math.pi/2,x)]),basis='image-measurement',sourceIds=[f"photo-{c['back']}",'schematic','dimensions'],notes='Underside insertion normal -Z, long sideY; source normalized180deg with native assembly pose. Local contact pin1 unknown; no inserted Bridge.'))
  sensor=['microphone-visible-dark-port']if sku=='U226'else['env-visible-package-left','env-visible-package-right'];groups=[dict(id='front-case',parts=upper,offsetMm=[0,0,22],sourceIds=['dimensions','photo-0']),dict(id='lower-case',parts=['shell-lower','side-paper'],offsetMm=[0,0,-8],sourceIds=['dimensions','photo-0']),dict(id='pcb-assembly',parts=['pcb-main','chain-in','chain-out']+sensor,offsetMm=[0,0,10],sourceIds=[f"photo-{c['back']}",'schematic'])]
 elif c['family']=='hat':
  f=photo('back-label.webp','photo-1',[309,324,493,405]);parts[1]['texture']=dict(file=f,projection='xy',side='back',boundsMm=[-6.1,3.6,6.1,9.1],mode='decal',minNormalZ=.95,zPlanesMm=[.2],zToleranceMm=.008)
  made('hat-header',box(20.32,2.54,2.54,.05,1.27),'connector','#1b1e1b');pins=[]
  for n,x in enumerate(np.linspace(-8.89,8.89,8)):
   name=f'hat-contact-{n}';made(name,box(.64,7.54,.64,1.0,-1.23).translate((float(x),0,0)),'connector','#aaa986',material={'metalness':.7,'roughness':.4});pins.append(name)
  screws=[]
  for n,x in enumerate([-8.2,8.2]):
   name=f'rear-fastener-{n}';made(name,cyl(1.72,.28,.06,x,10.7).cut(cq.Workplane('XY').polygon(6,1.4).extrude(.18).translate((x,10.7,.04))),'fastener','#acb3a6',material={'metalness':.7,'roughness':.35});screws.append(name)
  derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#714445',geometry=dict(sizeMm=[20.3,10.8,1],centerMm=[0,7.8,3.2],labelSide='both',labelSizeMm=[14,2.8]),basis='image-measurement',sourceIds=['photo-0','photo-4','dimensions'],notes='UNKNOWN board carrier; no BMM150 population or component placement asserted.'))
  groups=[dict(id='main-case',parts=['shell-main'],offsetMm=[0,0,22],sourceIds=['manufacturer-cad']),dict(id='rear-case',parts=['shell-back']+screws,offsetMm=[0,0,-13],sourceIds=['manufacturer-cad']),dict(id='pcb-assembly',parts=['pcb-main','hat-header']+pins,offsetMm=[0,0,8],sourceIds=['dimensions','photo-0'])]
 else:
  length=81.0 if sku=='U156'else 81.05;axis=69.0 if sku=='U156'else 69.05
  cradle=mini_outline(0,length).extrude(7.5).cut(box(20.8,44.5,20,1.2,25.0,.8)).cut(box(12,10,10,-.2,length-2,.5));
  for x in[-8,8]:cradle=cradle.cut(cyl(1.25,9,-.2,x,9.05))
  made('shell-cradle',cradle,'shell','#3e4140')
  inner=box(20,23.5,17.5,1.2,64.0,1.0);innerSlope=cq.Workplane('YZ').polyline([(48,9.5),(58,19.5),(58,25),(48,25)]).close().extrude(15,both=True);inner=inner.cut(innerSlope)
  pod=mini_outline(48,length).extrude(21).cut(inner).cut(box(12,10,10,-.2,length-2,.5)).cut(box(20.8,5.0,5.7,6.8,49.5,.4))
  wedge=cq.Workplane('YZ').polyline([(48,11),(58,21),(58,25),(48,25)]).close().extrude(15,both=True);pod=pod.cut(wedge);made('shell-pod',pod,'shell','#3e4140')
  frontExtras=[];rearExtras=[]
  for n,x in enumerate([-8,8]):
   name=f'front-screw-boss-{n}';made(name,cyl(2.4,2.9,1.2,x,9.05).cut(cyl(1.3,3.2,1.1,x,9.05)),'shell','#3e4140');frontExtras.append(name)
   name=f'rear-fastener-{n}';made(name,cyl(1.65,.35,0,x,56.5).cut(cyl(.7,.4,-.02,x,56.5)),'fastener','#aeb0aa',material={'metalness':.7,'roughness':.4});rearExtras.append(name)
  cellY=27 if sku=='U156'else 25.5;made('cell-foil',box(18.5,27,4,2,cellY,1),'battery','#b0bbb1',notes='Visible source cell/body approximation; chemistry/protection/lead route not independently reconstructed.');made('cell-top-tape',box(18.5,4.3,.1,6.0,cellY+11.35,.2),'battery','#d9bf23')
  crop=[334,442,475,608]if sku=='U156'else[335,455,474,620];f=photo('cell-appearance.webp','photo-5',crop);label('cell-source-print',f,[17.5,21.4],[0,cellY-2.3,6.11],['photo-5'],notes='Exact-SKU visible foil print only. No newly typed capacity/chemistry or battery simulation.')
  crop=[326,307,472,624]if sku=='U156'else[325,305,472,630];f=photo('rear-paper.webp','photo-6',crop);label('rear-paper',f,[17.88 if sku=='U156'else 17.91,40.5 if sku=='U156'else 40.78],[.12 if sku=='U156'else 0,31.49 if sku=='U156'else 31.68,-.015],['photo-6'],back=True)
  derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#314f40',geometry=dict(sizeMm=[20,28,1],centerMm=[0,61.5,8],labelSide='both',labelSizeMm=[16,3],labelOffsetMm=[0,-7]),basis='image-measurement',sourceIds=['photo-0','photo-5','dimensions'],notes='UNKNOWN partial carrier for header, Grove and controller/control approximations; no known outline, layer stack or component placement.'))
  made('hat-header',box(20.32,2.54,2.54,7.8,48.0),'connector','#151b17');electronics=['hat-header'];
  for n,x in enumerate(np.linspace(-8.89,8.89,8)):
   name=f'hat-contact-{n}';made(name,box(.64,7,.64,8.7,44.8).translate((float(x),0,0)),'connector','#b7bbaa',material={'metalness':.65,'roughness':.4});electronics.append(name)
  derived.append(dict(id='grove-branch',kind='connector-visual',connectorType='HY2.0-4P',housingVariant='open-roof',allowConnections=False,geometry=dict(centerMm=[0,length-1.2,5.5],rotation=[-math.pi/2,0,0]),basis='image-measurement',sourceIds=['photo-6','schematic'],notes='Target extra Grove bus branch, approximate mouth at upper end and open rear-facing roof/channel observed in photo6. 5V rail, SDA/SCL shared withHAT; not a Hub, no local contact pin1/connected anchor.'))
  made('control-base',box(16,16,9.5,9.5,axis,.7),'component','#4b504a');electronics.append('control-base')
  if sku=='U156':
   profile=[(0,20),(5,20),(12.5,21.5),(13.25,23),(12.7,25),(10,28),(5,30),(4,31),(4,33),(7.8,33),(8.2,33.8),(8.2,35),(7.6,36),(0,36)]
   q=cq.Workplane('XZ').polyline(profile).close().revolve(360,(0,0),(0,1)).translate((0,axis,0));made('joystick-cap',q,'control','#171d19');electronics.append('joystick-cap')
  else:
   q=cyl(12.3,8,21,0,axis)
   for x,y in[(-8,0),(8,0),(0,-8),(0,8)]:q=q.cut(cyl(2.4,10,20,x,axis+y))
   q=q.cut(box(1.4,5.2,10,20,axis)).cut(box(5.2,1.4,10,20,axis))
   for a in np.arange(8)*math.pi/4+math.pi/8:q=q.cut(cyl(.8,7,21.5,12.5*math.cos(a),axis+12.5*math.sin(a)))
   made('encoder-cap',q,'control','#282d28');electronics.append('encoder-cap')
  groups=[dict(id='cradle',parts=['shell-cradle','rear-paper']+frontExtras+rearExtras,offsetMm=[0,0,-10],sourceIds=['photo-0','photo-6','dimensions']),dict(id='pod-cover',parts=['shell-pod'],offsetMm=[0,0,24],sourceIds=['photo-0','photo-5']),dict(id='pcb-controls',parts=['pcb-main','grove-branch']+electronics,offsetMm=[0,0,10],sourceIds=['photo-0','photo-5','schematic']),dict(id='visible-cell',parts=['cell-foil','cell-top-tape','cell-source-print'],offsetMm=[0,0,4],sourceIds=['photo-5'],notes='Viewing separation only; hidden lead route and teardown fit unknown.')]
 for group in groups:group.setdefault('notes','Rigid source-referenced viewing separation; concealed fasteners and teardown/mating fit remain unverified.')
 (out/'geometry.bin').write_bytes(b''.join(chunks));dims=p['modelEnvelopeMm'];m=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=derived,dimensions=dict(width=dims[0],height=dims[1],depth=dims[2],unit='mm',sourceId='dimensions'),sourceTransform=p['sourceTransform'],sourceNominalMm=p['sourceNominalMm'],referencePhotos=[dict(view=v,sourceId=f'photo-{n}',file='reference-back-normalized.webp'if c['family']=='chain'and v=='back'else f'reference-photo-{n}.{c["ext"]}')for v,n in [('front',c['front']),('back',c['back']),('oblique',c['oblique'])]],textures=textures,presentation=dict(bodySizeMm=dims,inspectionGroups=groups),attachmentPoints=[dict(id='unverified-local-contacts',allowConnections=False,localPin1='unknown',sourceIds=['dimensions','photo-0'])],provenance=p['provenance'],limitations=p['limitations'],omittedComponents=[dict(index=n,reason='Alternate print-layout copy or explicitly replaced target upper shell')for n in range(4)if n not in([0,2]if sku=='U234'else[0]if sku=='U226'else[0,3]) ]if native else[])
 m['artifacts']={x.name:sha(x)for x in sorted(out.iterdir())if x.is_file()and x.name not in['model.json','verification.json']};write(out/'model.json',m);write(out/'verification.json',dict(schemaVersion='1',productId=id,modelSha256=sha(out/'model.json'),geometrySha256=sha(out/'geometry.bin'),status='partial',nativeFidelity=checks,sourceNominalMm=p['sourceNominalMm'],modelEnvelopeMm=dims,sourceDimensionPolicy='No scaling of native/source geometry. Whole assembly bounds require actual Three Box3 including derived paper/connectors; nominal scope/rounding differences retained.',limits=p['limitations']));assert all(x['pass']for x in checks);return id
if __name__=='__main__':
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('sku',choices=[*SPECS,'all']);a.add_argument('--output',type=Path,required=True);a.add_argument('--publish',action='store_true');v=a.parse_args()
 for s in SPECS if v.sku=='all'else[v.sku]:
  out=v.output/SPECS[s]['id']
  if not v.publish and(ROOT/'web/platform/assets').resolve()in out.resolve().parents:a.error('Scratch output or explicit --publish required')
  print(build(s,out),flush=True)
