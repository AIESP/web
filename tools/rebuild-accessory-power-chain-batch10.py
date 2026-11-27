#!/usr/bin/env python3
"""Offline rebuild of five source-backed Chain/passive/power accessories.

Only retained model-plan.json inputs are read; no network and no shared catalogs.
Original CAD receives rigid transforms only. Photo geometry and hidden internals
are estimates, with explicit UNKNOWN and disabled connected-cable anchors.
"""
import argparse,hashlib,json,math,shutil
from pathlib import Path
import numpy as np
import trimesh
import cadquery as cq
from PIL import Image,ImageDraw
import cv2
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-chain-blank-u210','m5stack-chain-mount-u211','m5stack-chain-return-a154','m5stack-unit-grove2grove-u148','m5stack-unit-typec2grove-u151']
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def mesh(q):
 v,f=q.val().tessellate(.035,.15);return trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in v]),faces=np.array(f),process=True)
def box(w,h,d,x=0,y=0,z=0,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if r:q=q.edges('|Z').fillet(r)
 return q.translate((x,y,z))
def cyl(r,d,x=0,y=0,z=0):return cq.Workplane('XY').circle(r).extrude(d).translate((x,y,z))
def circle(x,y,r,n=32):return [[x+r*math.cos(2*math.pi*i/n),y+r*math.sin(2*math.pi*i/n)]for i in range(n)]
def native(src,sku):
 chunks=trimesh.load(src/'source.stl').split(only_watertight=False);assert len(chunks)==4
 if sku in ['U210','U211']:
  selected=[0];M=np.eye(4);M[:3,3]=[-90.49045104980469,-12,14.300000190734863]
 elif sku=='U148':
  selected=[0,2];M=np.array([[-1,0,0,95.45685577392578],[0,0,-1,-20],[0,-1,0,17.5],[0,0,0,1]],dtype=float)
 else:
  selected=[0,3];M=np.eye(4);M[:3,3]=[-265.2688293457031,-269.2234802246094,2]
 result=[]
 for i in selected:m=chunks[i].copy();m.apply_transform(M);result.append((i,m))
 return result,dict(matrixRows=M.tolist(),scale=1,selectedComponents=selected,omittedComponents=[dict(index=i,reason='Separate print-layout backup copy; not installed in this assembly')for i in range(4)if i not in selected],nativeComponentBounds=[dict(index=i,boundsMm=m.bounds.tolist(),triangles=len(m.faces))for i,m in enumerate(chunks)])
def build(id,out):
 src=ROOT/'web/platform/assets'/id;plan=json.load(open(src/'model-plan.json'));sku=plan['sku'];out=Path(out);out.mkdir(parents=True,exist_ok=True)
 for r in plan['retainedSources']:
  assert sha(src/r['file'])==r['sha256'],'Retained input changed: '+r['file']
  if out.resolve()!=src.resolve():shutil.copyfile(src/r['file'],out/r['file'])
 if out.resolve()!=src.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buffers=[];derived=[];textures=[];anchors=[];cadchecks=[];offset=0;cadTransform=None;shellNames=[];pcbExtras=[];frontCover=[];backCover=[]
 def add(name,obj,role,color,sourceIds,basis='image-measurement',**extra):
  nonlocal offset
  m=obj if isinstance(obj,trimesh.Trimesh) else mesh(obj);n=m.vertex_normals
  b=np.concatenate([m.vertices[m.faces],n[m.faces]],axis=2).reshape(-1,6).astype('<f4');buffers.append(b.tobytes());parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=offset,vertexCount=len(b),boundsMm=m.bounds.tolist(),**extra));offset+=b.nbytes
  if role=='shell':shellNames.append(name)
  return m
 def label(name,photo,crop,size,center,rotation=(0,0,0),rounded=4,mask=None,notes='Paper-only source crop; position/size estimated, no generated print or full-product projection.'):
  file='reference-photo-'+str(photo)+('.webp'if (src/f'reference-photo-{photo}.webp').exists()else'.jpg');im=Image.open(src/file).convert('RGBA').crop(crop);alpha=Image.new('L',im.size,0 if rounded else 255)
  if rounded:ImageDraw.Draw(alpha).rounded_rectangle([0,0,im.width-1,im.height-1],radius=rounded,fill=255)
  if name=='front-port-paper':
   alpha=Image.new('L',im.size,0);ImageDraw.Draw(alpha).polygon([(0,73),(0,49),(5,27),(17,10),(40,0),(279,0),(302,6),(321,24),(330,50),(330,73)],fill=255)
  if mask:
   d=ImageDraw.Draw(alpha)
   for q in mask:d.polygon(q,fill=0)
  im.putalpha(alpha);dest=name+'.webp';im.save(out/dest,lossless=True)
  derived.append(dict(id=name,kind='label',texture=dest,geometry=dict(sizeMm=size,centerMm=center,rotation=list(rotation)),basis='image-measurement',sourceIds=['photo-'+str(photo)],notes=notes))
  textures.append(dict(file=dest,sourceId='photo-'+str(photo),cropXYXY=crop,physicalSizeMm=size,centerMm=center,rotation=list(rotation),alpha='paper region only; front-port-paper uses photo-traced top-corner contour, other source-edge alpha where applicable',method='Deterministic original-photo crop; no generated pixels or whole-photo stretch'))
 def socket(name,center,rotation=(0,0,0),color='#e5e3dc',photo=0):
  derived.append(dict(id=name,kind='connector-visual',connectorType='HY2.0-4P',housingColor=color,allowConnections=False,geometry=dict(centerMm=center,rotation=list(rotation)),basis='image-measurement',sourceIds=['photo-'+str(photo),'schematic'],notes='Mating lip and orientation are visual estimates. Actual local pin1/line colors and insertion depth remain unverified; connected cables disabled.'))
  anchors.append(dict(id=name,type='HY2.0-4P',centerMm=center,rotation=list(rotation),allowConnections=False,pinOrderStatus='unknown',sourceIds=['photo-'+str(photo),'schematic']));pcbExtras.append(name)
 def pcb(size,center,*,color='#748078',outline=None,holes=None,labelSide='both',labelSize=None,labelOffset=None,notes='Bounded UNKNOWN board placeholder, not a reproduced full PCB layout.'):
  g=dict(sizeMm=size,centerMm=center,labelSide=labelSide)
  if outline is not None:g.update(shape='polygon',outlineMm=outline,holesMm=holes or [])
  if labelSize:g['labelSizeMm']=labelSize
  if labelOffset:g['labelOffsetMm']=labelOffset
  derived.append(dict(id='pcb-main',kind='pcb-placeholder',color=color,geometry=g,basis='image-measurement',sourceIds=['official-docs','photo-0'],notes=notes))
 if plan['cad']!='none':
  nativeParts,cadTransform=native(src,sku)
  for k,(idx,m)in enumerate(nativeParts):
   name=('shell-lower'if sku in ['U210','U211']else('shell-back'if k==0 else'shell-front')if sku=='U148'else('shell-front'if k==0 else'shell-back'));sid='manufacturer-related-cad'if plan['cad']=='related'else'manufacturer-cad'
   before=offset;add(name,m,'shell','#cfd1cc'if sku in ['U210','U211']else'#ededdf',[sid],'related-manufacturer-cad'if plan['cad']=='related'else'manufacturer-cad',sourceComponent=idx,sourceSku='U205'if plan['cad']=='related'else sku)
   b=np.frombuffer(buffers[-1],dtype='<f4').reshape(-1,6)[:,:3];error=float(abs(b-m.vertices[m.faces].reshape(-1,3)).max());cadchecks.append(dict(part=name,sourceComponent=idx,errorMm=error,toleranceMm=.05,**{'pass':error<=.05}))
 if sku in ['U210','U211']:
  cap=box(23.9,23.9,4.5,z=11.5,r=1.2).edges('>Z').chamfer(.7);cap=cap.cut(box(21.5,21.5,3.1,z=10.5,r=1.0))
  for sign in [-1,1]:cap=cap.cut(box(.8,2.6,2.8,y=sign*11.7,z=13.4))
  if sku=='U210':cap=cap.cut(box(18,18,6,z=11,r=.5))
  else:
   for y in [-8,8]:cap=cap.cut(cyl(2.425,6,y=y,z=11)).cut(cyl(3.0,.45,y=y,z=15.6))
  add('shell-upper',cap,'shell','#cfd1cc',['dimensions','photo-3'],'image-measurement',notes='Target-specific cap from official dimensions/photographs; hidden lip thickness and chamfers estimated. No uniform scaling of U205 lower shell.')
  photo=plan['front'];label('front-paper',photo,[426,514,777,710],[14,7.8],[0,-11.965,7.45],(math.pi/2,0,0))
  # Three separate paper bands exclude the embossed triangle and socket cavities.
  for name,crop in [('bottom-pin-in',[551,506,607,693]),('bottom-direction',[607,506,661,693]),('bottom-pin-out',[661,506,713,693])]:
   scale=23.9/591.;cx=(crop[0]+crop[2])/2;cy=(crop[1]+crop[3])/2
   label(name,plan['back'],crop,[(crop[2]-crop[0])*scale,(crop[3]-crop[1])*scale],[-(cx-599.5)*scale,-(cy-601)*scale,2.485],(0,math.pi,0),rounded=0,notes='Independent paper-only band on the unchanged U205 lower-shell underside plane; actual target photo, ±0.4 mm envelope mapping. Does not cover embossed triangle or socket.')
  for port in plan['bottomSocketReview']['ports']:
   socket(port['id'],port['centerMm'],tuple(port['rotationRadians']),photo=plan['back'])
   derived[-1]['notes']='Target underside-photo confirmed mouth direction -Z and long side Y. Native underside recess and image rim fit define approximate placement; local pin1, keying and hidden solder mounting unknown, no connected cable.'
   anchors[-1]['outwardNormal']=[0,0,-1]
  if sku=='U210':
   holes=[circle(float(x),float(y),.45)for x in np.linspace(-6.35,6.35,6)for y in (np.linspace(-3.81,3.81,4)-.06)]
   outline=[[-9,-9],[9,-9],[9,9],[-9,9]];pcb([18,18,1],[0,0,14],color='#151b18',outline=outline,holes=holes,labelSide='back',labelSize=[14,1.2],labelOffset=[0,-8.1],notes='Visible target proto board surface follows photo and 18×18 mm official window. Twenty-four drilling positions follow the photo-confirmed six columns by four rows at 2.54 mm pitch; 0.9 mm drill diameter, thickness and hidden connector mounting are estimates. No invented traces/components or second board.')
   im=Image.open(src/'reference-photo-3.webp').convert('RGB');corners=np.array([[380,382],[818,382],[818,821],[382,818]],dtype=np.float32);dst=np.array([[0,0],[512,0],[512,512],[0,512]],dtype=np.float32);H=cv2.getPerspectiveTransform(corners,dst);arr=cv2.warpPerspective(np.asarray(im),H,(512,512),flags=cv2.INTER_CUBIC);Image.fromarray(arr).save(out/'proto-face.webp',lossless=True)
   derived.append(dict(id='pcb-photo-front',kind='photo-surface',texture='proto-face.webp',geometry=dict(outlineMm=outline,holesMm=holes,depthMm=.001,centerMm=[0,0,14.505],uvFromMm=[1/18,0,.5,0,1/18,.5],side='front'),basis='image-measurement',sourceIds=['photo-3','dimensions'],notes='Exact target visible board-face photograph; geometry holes clip photo; unknown backside retains UNKNOWN. Photo does not establish copper layout or connector mount geometry.'))
   textures.append(dict(file='proto-face.webp',sourceId='photo-3',sourceCornersXY=corners.tolist(),homographyTo512=H.tolist(),outputSizePixels=[512,512],geometryWindowMm=[18,18],method='Fixed 4-corner homography, visible board face only; through-hole geometry clips projection.'))
   pcbExtras.append('pcb-photo-front')
  else:pcb([15,10,1],[0,0,8],labelSize=[12,2.5],notes='Partial unknown internal board placeholder between the LEGO bores; no hidden components or full board outline inferred.')
  frontCover=['shell-upper'];backCover=['shell-lower','front-paper','bottom-pin-in','bottom-direction','bottom-pin-out']
 elif sku=='A154':
  def beam(z,d):
   q=box(40,8,d,y=-3.45,z=z).union(cyl(4,d,-20,-3.45,z)).union(cyl(4,d,20,-3.45,z)).clean()
   for x in [-20,20]:q=q.cut(cyl(2.425,d+2,x,-3.45,z-1))
   return q
  lower=beam(0,3.3);upper=beam(3.3,4.7)
  for x in [-20,20]:upper=upper.cut(cyl(3.1,.55,x,-3.45,7.55));lower=lower.cut(cyl(3.1,.55,x,-3.45,-.1))
  for x in [-12,12]:lower=lower.union(box(10,6.9,2.2,x,4.0,0,r=.45))
  for x in [-15,15]:lower=lower.cut(cyl(1.8,1.0,x,-3.45,-.1))
  add('shell-back',lower,'shell','#d0d1cc',['dimensions','photo-6','photo-8']);add('shell-front',upper,'shell','#d0d1cc',['dimensions','photo-6'])
  outline=[[-17,-5.9],[17,-5.9],[17,5.8],[7,5.8],[7,-1],[-7,-1],[-7,5.8],[-17,5.8]]
  pcb([34,12,.6],[0,0,2.8],color='#29302c',outline=outline,labelSide='both',labelSize=[14,1.2],labelOffset=[0,-3.4],notes='UNKNOWN partial carrier outline estimated from official exploded photo and visible board edge; not a PCB layout or exact internal outline. No chip or traces invented.')
  for n,x in enumerate([-12,12]):
   add(f'contact-spacer-{n}',box(8.8,3.7,.7,x,4.2,3.1,r=.15),'connector','#e5e7df',['photo-6'],notes='Visible white spacer estimate, separate connector material.')
   q=box(8.2,2.7,5.5,x,4.2,3.8,r=.10)
   for xx in [-3,-1,1,3]:q=q.cut(box(.85,.85,5.8,x+xx,4.2,3.7))
   add(f'four-contact-header-{n}',q,'connector','#161b19',['dimensions','photo-6','photo-7'],notes='Four 2mm-pitch open contact wells from visible header, not a solid plug cap. Hidden contact depth estimated; mating numbering unknown.')
   for pin,xx in enumerate([-3,-1,1,3]):
    add(f'contact-{n}-{pin}',box(.10,.50,1.5,x+xx+.3,4.2,5.8),'contact','#b5b6a4',['photo-6'],material=dict(metalness=.7,roughness=.35))
   anchors.append(dict(id=f'chain-return-{n}',type='HY2.0-4P-interconnect',centerMm=[x,4.2,9.3],outwardNormal=[0,0,1],allowConnections=False,sourceIds=['dimensions','photo-6'],pinOrderStatus='unknown; exposed 1x4 wells and bracket orientation do not prove target Chain socket insertion mapping'))
   pcbExtras += [f'contact-spacer-{n}',f'four-contact-header-{n}']+[f'contact-{n}-{pin}'for pin in range(4)]
  for i,x in enumerate([-15,15]):
   head=cyl(1.6,.45,x,-3.45,.05).cut(cq.Workplane('XY').polygon(6,1.2).extrude(.25).translate((x,-3.45,.04)));add(f'rear-screw-head-{i}',head,'fastener','#b9bbb3',['photo-8'],material=dict(metalness=.75,roughness=.3),notes='Two visible screw heads; hidden threads and exact head specification unknown.')
  label('return-label-left',8,[361,497,476,591],[7.0,5.8],[-12,4.0,-.015],(0,math.pi,0),rounded=4);label('return-label-right',8,[736,497,851,591],[7.0,5.8],[12,4.0,-.015],(0,math.pi,0),rounded=4)
  frontCover=['shell-front'];backCover=['shell-back','return-label-left','return-label-right','rear-screw-head-0','rear-screw-head-1']
 else:
  pcb([19,12,1],[0,7,3.4 if sku=='U148'else 5.3],labelSize=[15,3],notes='Partial UNKNOWN board region bounded to upper cavity, not the full hidden board outline or component layout. Internal connector mounting/routing outside this region remains unknown.')
  if sku=='U148':
   socket('grove-left',[-8,9.7,8.1],(0,0,math.pi/2),photo=6);socket('grove-right',[8,9.7,8.1],(0,0,math.pi/2),photo=6);socket('grove-host',[0,-16,4.05],(math.pi/2,0,0),color='#171c19',photo=6)
   label('front-paper',6,[363,170,437,340],[4.9,10.7],[0,9.4,7.815],rounded=8)
   # The printed strip crosses the native end recess. Preserve the case and
   # project ink to its exterior rather than spanning the notch with a plane.
   atlas=Image.new('RGBA',(1024,1365),(0,0,0,0));im=Image.open(out/'front-paper.webp').convert('RGBA');im=im.resize((round(4.9/24*1024),round(10.7/32*1365)),Image.Resampling.LANCZOS);atlas.alpha_composite(im,(round((12-4.9/2)/24*1024),round((16-9.4-10.7/2)/32*1365)));atlas.save(out/'front-print-atlas.webp',lossless=True)
   next(q for q in parts if q['name']=='shell-front')['texture']=dict(file='front-print-atlas.webp',projection='xy',boundsMm=[-12,-16,12,16],side='front',mode='decal',minNormalZ=.55,minZMm=6.5,maxZMm=8.1)
   next(q for q in textures if q['file']=='front-paper.webp')['nativeProjection']='XY atlas projected to original shell exterior triangles; center Z is ignored'
   textures.append(dict(file='front-print-atlas.webp',sourceId='photo-6',sourceFiles=['front-paper.webp'],outputSizePixels=[1024,1365],projectionBoundsMm=[-12,-16,12,16],method='Paper-only strip projected to unchanged native shell surface, including the small end recess; no floating bridge over that recess. Exact paper deformation at the recess remains unverified.'))
   derived[:]=[q for q in derived if q['id']!='front-paper']
   label('back-paper',7,[250,205,550,385],[19.8,11.8],[0,6.9,.185],(0,math.pi,0),rounded=16)
  else:
   for n,x in enumerate([-7.8,0,7.8]):socket('grove-'+str(n),[x,5.6,10.8],(0,0,math.pi/2),photo=5)
   usb=cq.Workplane('XZ').slot2D(8.8,2.8).slot2D(7.8,2.0).extrude(-3.2).translate((0,-16,1.4))
   add('usb-c-power-sleeve',usb,'connector','#a4acaf',['manufacturer-cad','photo-5'],notes='Target lip opening is constrained by native case slot z=0..2.8 mm; metal outer 8.8×2.8 and hidden 3.2 mm depth are photo estimates, not manufacturer connector CAD.',material=dict(metalness=.8,roughness=.3))
   add('usb-c-power-rear',box(7.8,.18,2.0,y=-12.71,z=.4),'component','#101716',['photo-5'],notes='Recessed dark rear remains 3.2 mm behind the mouth, not an exterior solid cap.')
   add('usb-c-power-tongue',box(6.2,2.2,.45,y=-14.2,z=1.175),'component','#303b3c',['photo-5'],notes='Visible insulating tongue envelope; USB contacts and data routing not guessed.')
   pcbExtras.extend(['usb-c-power-sleeve','usb-c-power-rear','usb-c-power-tongue']);anchors.append(dict(id='usb-c-power',type='USB-C',centerMm=[0,-16,1.4],outwardNormal=[0,-1,0],allowConnections=False,sourceIds=['photo-5','manufacturer-cad'],notes='Power-only visual lip; individual signal/mating fit and USB/PD behavior are not implemented.'))
   label('back-paper',7,[287,215,516,390],[16.0,12.0],[0,6.9,.185],(0,math.pi,0),rounded=4)
   # Two independent printed regions exclude all three connector openings and bores.
   label('front-port-paper',5,[234,177,565,251],[23,4.6],[0,13.2,8.015],rounded=5)
   label('front-power-paper',5,[337,398,465,520],[8.6,8.1],[0,-3.1,8.015],rounded=2)
   # The source print follows the case chamfer. Project the alpha atlas onto
   # actual native exterior triangles rather than floating a rectangle above it.
   atlas=Image.new('RGBA',(1024,1365),(0,0,0,0));printed=['front-port-paper','front-power-paper']
   for name in printed:
    spec=next(q for q in derived if q['id']==name);w,h=spec['geometry']['sizeMm'];x,y,_=spec['geometry']['centerMm'];im=Image.open(out/(name+'.webp')).convert('RGBA');size=(round(w/24*1024),round(h/32*1365));im=im.resize(size,Image.Resampling.LANCZOS);pos=(round((x-w/2+12)/24*1024),round((16-y-h/2)/32*1365));atlas.alpha_composite(im,pos)
    next(q for q in textures if q['file']==name+'.webp')['nativeProjection']='XY atlas projected to original shell exterior triangles; center Z is ignored'
   atlas.save(out/'front-print-atlas.webp',lossless=True)
   next(q for q in parts if q['name']=='shell-front')['texture']=dict(file='front-print-atlas.webp',projection='xy',boundsMm=[-12,-16,12,16],side='front',mode='decal',minNormalZ=.55,minZMm=6.5,maxZMm=8.1)
   textures.append(dict(file='front-print-atlas.webp',sourceId='photo-5',sourceFiles=['front-port-paper.webp','front-power-paper.webp'],outputSizePixels=[1024,1365],projectionBoundsMm=[-12,-16,12,16],method='Alpha-only printed regions mapped to native CAD surface triangles, including photographed case chamfer; not a full product photo or floating paper plane.'))
   derived[:]=[q for q in derived if q['id']not in printed]

  head=cyl(1.65,.40,0,-4,.05).cut(cq.Workplane('XY').polygon(6,1.25).extrude(.25).translate((0,-4,.04)));add('rear-screw-head',head,'fastener','#b9bcb4',['photo-7'],material=dict(metalness=.8,roughness=.3),notes='Visible screw head and recess; hidden thread/length unknown.')
  frontCover=['shell-front'];backCover=['shell-back','back-paper','rear-screw-head']
 (out/'geometry.bin').write_bytes(b''.join(buffers))
 model=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=derived,dimensions=dict(zip(['width','height','depth'],plan['dimensions']),unit='mm',sourceId='dimensions'if sku in ['U210','U211','A154']else'official-docs'),sourceTransform=cadTransform or dict(scale=1,method='Target dimension/photo reconstruction; no manufacturer CAD exists in pinned audited tree'),presentation=dict(bodySizeMm=plan['dimensions'],inspectionGroups=[dict(id='front-cover',parts=frontCover,offsetMm=[0,0,24],sourceIds=['photo-0'],notes='Viewing separation only; cap and its paper stay together, not a verified hidden assembly procedure.'),dict(id='back-cover',parts=backCover,offsetMm=[0,0,-20],sourceIds=['photo-'+str(plan['back'])],notes='Case/cover with supported paper and visible screws remains rigid; no inferred screw thread model.'),dict(id='pcb-assembly',parts=['pcb-main']+pcbExtras,offsetMm=[0,0,8],sourceIds=['official-docs','photo-0'],notes='UNKNOWN/partial board region and modeled terminals move rigidly; source does not prove full internal board outline or hidden mounts.')]),connectorAnchors=anchors,textures=textures,referencePhotos=[dict(sourceId='photo-'+str(i),file='reference-photo-'+str(i)+('.webp'if (src/f'reference-photo-{i}.webp').exists()else'.jpg'),view=view)for view,i in [('front',plan['front']),('back',plan['back']),('top',plan['top']),('oblique',0)]],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=plan['officialHardwareCommit'],cadStatus=plan['cad'],sources=plan['sources'],sourceLicense='Manufacturer CAD MIT; LICENSE-M5Stack.txt. Exact source photographs have no separately verified open redistribution license and are not relicensed as project MIT.'),limitations=plan['limitations'])
 if 'bottomSocketReview'in plan:model['bottomSocketReview']=plan['bottomSocketReview']
 model['artifacts']={p.name:sha(p)for p in sorted(out.iterdir())if p.is_file()and p.name not in ['model.json','model-plan.json','verification.json']};write(out/'model.json',model)
 evidence=dict(schemaVersion='1',id=id,modelSha256=sha(out/'model.json'),geometrySha256=sha(out/'geometry.bin'),cadFidelity=cadchecks,dimensionsScope='Use actual Three.js assembly verifier for complete shell, contacts, labels and derived geometry; raw mesh-only dimensions are not total product acceptance.',status='partial source-backed model; no guest/physical verification',limitations=plan['limitations'])
 return model,evidence

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('id',choices=IDS+['all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--write-evidence',action='store_true');a=p.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  m,e=build(id,a.output/id)
  if a.write_evidence:write(ROOT/'docs/platform/evidence'/id/'verification.json',e)
  print(id,sha(a.output/id/'geometry.bin'),len(m['parts']))
if __name__=='__main__':main()
