#!/usr/bin/env python3
"""Offline Chain U218/U217/U224/U225/U227 visual reconstruction.
Uses retained U205 RELATED lower-shell CAD, target-specific drawings/photos,
explicit matrix-only vent cuts, and estimated target caps. No peripheral IO.
Dependencies: numpy2.3.5,trimesh5.2.0,Pillow13.0.0,cadquery2.7.0,
OpenCV4.12.0.88,manifold3d3.3.2. Network is never used.
"""
import argparse,hashlib,json,math,shutil
from pathlib import Path
import numpy as np,trimesh,cadquery as cq
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-chain-rgb-u218','m5stack-chain-mono-u217','m5stack-chain-buzzer-u224','m5stack-chain-pir-u225','m5stack-chain-switch-u227']
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def put(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,indent=2,ensure_ascii=False)+'\n')
def box(w,h,d,z,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if r:q=q.edges('|Z').fillet(r)
 return q.translate((0,0,z))
def cyl(r,h,z):return cq.Workplane('XY').circle(r).extrude(h).translate((0,0,z))
def mesh(q):
 v,f=q.val().tessellate(.035,.15);return trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in v]),faces=np.array(f),process=True)
def rect(size,center):return trimesh.creation.box(size,transform=trimesh.transformations.translation_matrix(center))
def arc_slot(radius,width,z,depth):
 angles=np.linspace(38,142,32);pts=[(r*math.cos(math.radians(a)),r*math.sin(math.radians(a)))for r,aa in [(radius+width/2,angles),(radius-width/2,angles[::-1])]for a in aa]
 q=cq.Workplane('XY').polyline(pts).close().extrude(depth).translate((0,0,z))
 for a in [38,142]:q=q.union(cyl(width/2,depth,z).translate((radius*math.cos(math.radians(a)),radius*math.sin(math.radians(a)),0)))
 return q

def texture(src,out,spec):
 original=Image.open(src/spec['sourceFile']).convert('RGBA')
 if spec.get('rotationDegrees'):original=original.rotate(spec['rotationDegrees'])
 a=Image.new('L',original.size,0);dr=ImageDraw.Draw(a);crop=spec['cropXYXY']
 if spec.get('alphaPolygon'):dr.polygon([tuple(x)for x in spec['alphaPolygon']],fill=255)
 else:dr.rounded_rectangle(crop,radius=spec.get('cornerRadiusPx',1),fill=255)
 for p in spec.get('excludePolygons',[]):dr.polygon([tuple(x)for x in p],fill=0)
 for e in spec.get('excludeEllipses',[]):dr.ellipse(e,fill=0)
 original.putalpha(a);im=original.crop(crop);im.save(out/spec['file'],lossless=True)
 return {**spec,'sourceSha256':digest(src/spec['sourceFile']),'outputPixels':list(im.size),'method':'Original exact-SKU pixels only. Fixed original-image crop and explicit alpha boundary/exclusions, optional exact180-degree view normalization. No generated characters, lit animation or shell pixels as paper.'}

def vertical_hits(m,xy):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2]-a;c=t[:,2,:2]-a;den=b[:,0]*c[:,1]-b[:,1]*c[:,0];good=np.abs(den)>1e-10;tr=t[good];b=b[good];c=c[good];v=np.asarray(xy)-a[good];den=den[good];u=(v[:,0]*c[:,1]-v[:,1]*c[:,0])/den;w=(b[:,0]*v[:,1]-b[:,1]*v[:,0])/den;ok=(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7);return tr[ok,0,2]+u[ok]*(tr[ok,1,2]-tr[ok,0,2])+w[ok]*(tr[ok,2,2]-tr[ok,0,2])
def conform_paper(m,label):
 # Clip actual outward visible lower-shell faces. Retain XY photo UV across
 # flats/bevels; never manufacture a hidden backing or paint inside ceilings.
 x,y,z=label['geometry']['centerMm'];w,h=label['geometry']['sizeMm'];bounds=[x-w/2,y-h/2,x+w/2,y+h/2];verts=[];faces=[]
 for tri,n in zip(m.triangles,m.face_normals):
  if n[2]>=-.05 or tri[:,2].min()>2.5001 or tri[:,0].max()<bounds[0]or tri[:,0].min()>bounds[2]or tri[:,1].max()<bounds[1]or tri[:,1].min()>bounds[3]:continue
  poly=[p.copy()for p in tri]
  for axis,limit,sign in [(0,bounds[0],1),(0,bounds[2],-1),(1,bounds[1],1),(1,bounds[3],-1)]:
   clipped=[]
   for a,b in zip(poly,poly[1:]+poly[:1]):
    da=(a[axis]-limit)*sign;db=(b[axis]-limit)*sign
    if da>=-1e-9:clipped.append(a)
    if (da>0 and db<0)or(da<0 and db>0):clipped.append(a+(b-a)*(da/(da-db)))
   poly=clipped
   if len(poly)<3:break
  if len(poly)<3:continue
  center=np.mean(poly,axis=0);hits=vertical_hits(m,center[:2])
  if not len(hits)or abs(float(hits.min())-center[2])>.003:continue
  for i in range(1,len(poly)-1):
   t=np.array([poly[0],poly[i],poly[i+1]]);t[:,2]-=.015
   if np.linalg.norm(np.cross(t[1]-t[0],t[2]-t[0]))<1e-9:continue
   j=len(verts);verts.extend(t);faces.append([j,j+1,j+2])
 assert faces,'No visible paper support: '+label['id']
 return trimesh.Trimesh(vertices=np.array(verts),faces=np.array(faces),process=False),bounds

def build(id,output):
 src=ROOT/'web/platform/assets'/id;plan=json.load(open(src/'model-plan.json'));assert digest(Path(__file__))==plan['reproducer']['sha256'],'Reproducer revision differs';out=Path(output);out.mkdir(parents=True,exist_ok=True)
 for file,expected in plan['retainedInputs'].items():
  assert digest(src/file)==expected,'Retained input changed: '+file
  if out.resolve()!=src.resolve():shutil.copyfile(src/file,out/file)
 if out.resolve()!=src.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buffers=[];off=0
 def add(name,m,role,color,sourceIds,basis='image-measurement',notes='',**extra):
  nonlocal off
  v=m.vertices[m.faces];n=np.repeat(m.face_normals,3,0);arr=np.concatenate([v.reshape(-1,3),n],axis=1).astype('<f4');parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,notes=notes,byteOffset=off,vertexCount=len(arr),boundsMm=m.bounds.tolist(),**extra));buffers.append(arr.tobytes());off+=arr.nbytes
 def made(name,q,role,color,sourceIds=None,**extra):add(name,mesh(q),role,color,sourceIds or ['dimensions','photo-top'],notes='Exact-SKU photo/drawing envelope, estimated hidden walls/thickness/placement; not target native CAD.',**extra)
 native=trimesh.load(src/'source.stl',process=True).split(only_watertight=False);assert len(native)==4;lower=native[0].copy();lower.apply_translation(plan['nativeCad']['translationMm']);original=lower.copy();matrix=plan['kind']in ['rgb','mono'];color=plan['shellColor'];fidelity=[]
 if matrix:
  cutters=[rect([4,.8,5.2],[x,y,6.8])for x in [-11.5,11.5]for y in [-8,-4,4,8]]
  lower=trimesh.boolean.difference([lower,*cutters],engine='manifold');assert lower.is_volume
  fidelity.append(dict(status='explicit-related-CAD-modification',sourceComponent=0,sourceSku='U205',originalTriangles=len(original.faces),resultTriangles=len(lower.faces),operation='Eight0.8mm-wide5.2mm-high side vent cuts at x=±11.5,y=±4/±8,z=6.8 using manifold3d3.3.2. Positions photo-estimated; not target-native geometry.'))
 else:fidelity.append(dict(status='rigid-native-triangle-preservation',sourceSku='U205',sourceComponent=0,triangles=len(lower.faces),scale=1,translationMm=plan['nativeCad']['translationMm']))
 add('shell-lower',lower,'shell',color,['related-cad','dimensions','photo-back'],'related-manufacturer-cad',notes='U205 lower shell reused explicitly as related structure. Target board/circuit/revision are not inherited. Original source remains retained; matrix-only vent cuts are separately declared.')
 exported=np.frombuffer(buffers[0],dtype='<f4').reshape(-1,6)[:,:3];err=float(np.abs(exported-lower.vertices[lower.faces].reshape(-1,3)).max());assert err<=.05;fidelity[-1].update(exportFloatMaxErrorMm=err,toleranceMm=.05,passed=True)
 cap=box(23.9,23.9,4.5,11.5,1.1).edges('>Z').chamfer(.65).cut(box(21.5,21.5,3.3,11.0,.9))
 for sign in [-1,1]:cap=cap.cut(box(.8,2.5,2.7,13.5).translate((0,sign*11.7,0)))
 topnames=['shell-upper'];boardnames=['pcb-main','chain-in','chain-out'];kind=plan['kind']
 if matrix:
  cap=cap.cut(box(22,22,1.8,14.5,.5));made('shell-upper',cap,'shell',color)
  cells=trimesh.util.concatenate([rect([1.7,1.7,.35],[(x-3.5)*2.75,(y-3.5)*2.75,15.25])for x in range(8)for y in range(8)])
  add('unlit-led-cell-envelope',cells,'component','#d9ddd8',['photo-top','official-docs'],notes='64 unlit optical cell envelopes only. RGB WS2812E and monochrome GPIO-scanned matrix remain different circuits. No pixel output implemented.');boardnames.append('unlit-led-cell-envelope')
  made('matrix-diffuser',box(23.9,23.9,.35,15.65,.35),'optics','#dce0dc',['photo-top','dimensions'],material={'roughness':.95,'opacity':.8});topnames.append('matrix-diffuser')
 elif kind=='buzzer':
  cap=cap.cut(cyl(5.35,3,14));made('shell-upper',cap,'shell',color)
  cover=cyl(5.23,1.1,14.9).cut(arc_slot(3.35,.85,14.7,1.6)).cut(arc_slot(1.45,.75,14.7,1.6));recess=cq.Workplane('XY').polyline([(-1.8,-2.0),(1.8,-2.0),(.8,-4.0),(-.8,-4.0)]).close().extrude(.4).translate((0,0,15.75));cover=cover.cut(recess);made('buzzer-vent-cover',cover,'shell',color,['photo-top','dimensions']);topnames.append('buzzer-vent-cover');made('buzzer-visible-dark-body',cyl(4.8,1.0,13.7),'component','#202428',['photo-top','schematic-pdf']);boardnames.append('buzzer-visible-dark-body')
 elif kind=='pir':
  cap=cap.cut(cyl(4.65,3,14));made('shell-upper',cap,'shell',color)
  made('pir-black-seat',cyl(4.62,.5,15.5),'component','#292e2d',['photo-top']);boardnames.append('pir-black-seat')
  made('pir-lens-base',cyl(4.35,1.9,16),'optics','#eef0e8',['dimensions','photo-top']);boardnames.append('pir-lens-base')
  # Low-poly faceted envelope; does not claim calibrated Fresnel grooves or optical behavior.
  sphere=trimesh.creation.uv_sphere(radius=4.35,count=[12,24]);sphere=sphere.slice_plane([0,0,0],[0,0,1],cap=False);sphere.apply_translation([0,0,17.9]);add('pir-lens-faceted-dome',sphere,'optics','#eef0e8',['dimensions','photo-top'],notes='Faceted hemisphere envelope only.4.35mm radius and22.25mm total height from drawing; Fresnel grooves, local facet shape and optical response remain unverified.');boardnames.append('pir-lens-faceted-dome')
 else:
  slot=box(6.01,5,4,13,0).union(cyl(3.005,4,13).translate((0,2.5,0))).union(cyl(3.005,4,13).translate((0,-2.5,0)));cap=cap.cut(slot);made('shell-upper',cap,'shell',color)
  made('switch-red-backing',box(5.9,5,1,14.75).union(cyl(2.95,1,14.75).translate((0,2.5,0))).union(cyl(2.95,1,14.75).translate((0,-2.5,0))),'component','#e92037',['photo-top','dimensions']);boardnames.append('switch-red-backing')
  knob=cyl(2.845,2.5,16).edges('>Z').fillet(.3).translate((0,2.5,0));made('slider-knob',knob,'component','#dfe1dc',['photo-top','dimensions']);boardnames.append('slider-knob')
 for label in plan['derivedParts']:
  if not label['id'].startswith('bottom-'):continue
  paper,bounds=conform_paper(lower,label);add(label['id'],paper,'label','#ffffff',['photo-back','related-cad'],'image-measurement',notes='Separate paper mesh conforms only to outward back-visible related-shell flat/bevel faces. Original photo XY UV remains continuous; target bend calibration awaits target CAD. No hidden plastic backing added.',texture=dict(file=label['texture'],projection='xy',side='back',boundsMm=bounds,mode='decal',minNormalZ=.01))
 (out/'geometry.bin').write_bytes(b''.join(buffers));textures=[texture(src,out,s)for s in plan['textures']];derived=[p for p in plan['derivedParts']if not p['id'].startswith('bottom-')]
 groups=[dict(id='upper-cover',label='Upper cover and paper',parts=topnames+[x['id']for x in derived if x['id']in ['top-paper','matrix-unlit-face']],offsetMm=[0,0,22],sourceIds=['dimensions','photo-top'],notes='Viewing separation, not a verified teardown.'),dict(id='lower-cover',label='Related lower shell and paper',parts=['shell-lower']+[x['id']for x in plan['derivedParts']if x['id'].startswith('bottom-')or x['id']=='side-paper'],offsetMm=[0,0,-16],sourceIds=['related-cad','photo-back'],notes='Paper remains rigid on its actual shell; board, two soldered sockets and visible packages stay one fixed estimated assembly. Hidden board/component mounting remains unknown.')]
 meta=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=derived,dimensions=plan['dimensions'],presentation=dict(bodySizeMm=[23.9,23.9,16],inspectionGroups=groups),referencePhotos=plan['referencePhotos'],textures=textures,connectorAnchors=plan['connectorAnchors'],sourceTransform=plan['nativeCad'],omittedComponents=[dict(index=i,reason='Only common U205 lower component0 is reused; target-specific upper parts are independent.')for i in [1,2,3]],reviewViews=plan['reviewViews'],provenance=plan['provenance'],limitations=plan['limitations'])
 meta['artifacts']={p.name:digest(p)for p in sorted(out.iterdir())if p.is_file()and p.name!='model.json'};put(out/'model.json',meta)
 verification=dict(schemaVersion='1',id=id,modelSha256=digest(out/'model.json'),geometrySha256=meta['artifacts']['geometry.bin'],nativeGeometry=fidelity,status='partial',dimensions='Complete real Three assembly checked separately; related lower23.9mm is not rescaled to the24.0mm rounded table.',photoComparison='CPU qualitative views and references retained separately. Numerical same-camera alignment/browser acceptance pending.',limitations=plan['limitations']);return meta,verification

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('ids',nargs='*',choices=IDS);p.add_argument('--output',type=Path,required=True);p.add_argument('--publish',action='store_true');a=p.parse_args()
 for id in a.ids or IDS:
  out=a.output/id
  if not a.publish and (ROOT/'web/platform/assets').resolve()in out.resolve().parents:p.error('Scratch output required unless --publish explicitly selected.')
  meta,verification=build(id,out)
  if a.publish:put(ROOT/'docs/platform/evidence'/id/'verification.json',verification)
  original=ROOT/'web/platform/assets'/id/'model.json';same=not original.exists()or json.load(open(original))==meta;print(json.dumps(dict(id=id,modelSha256=digest(out/'model.json'),artifactCount=len(meta['artifacts']),matchesCommittedModel=same)))
  if not a.publish and not same:raise SystemExit('Rebuild differs: '+id)
if __name__=='__main__':main()
