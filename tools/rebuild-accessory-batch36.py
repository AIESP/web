#!/usr/bin/env python3
"""Offline source-backed Unit batch036 (U180/U137/U184-AS923/U223/U233).
Rigid exact-SKU STL, deterministic photo UV/alpha, data-only CAD recipes.
No network, controls, guest protocol, or verified connected anchors.
"""
import argparse,json,hashlib,shutil,math
from pathlib import Path
import numpy as np,trimesh,cadquery as cq,cv2
from shapely.geometry import Polygon,LineString,box as rectangle
from shapely.ops import unary_union,polygonize
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-weight-i2c-u180','m5stack-unit-sim7080g-u137','m5stack-unit-lorawan-as923-u184','m5stack-chain-servo2-u223','m5stack-unit-encoder4-motor-u233']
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
 image=Image.open(src/spec['sourceFile']).convert('RGBA');quad=np.float32(spec['quadXY']);w,h=spec['outputPixels'];H=cv2.getPerspectiveTransform(quad,np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]]));pixels=cv2.warpPerspective(np.array(image),H,(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT);image=Image.fromarray(pixels);alpha=Image.new('L',(w,h),0);d=ImageDraw.Draw(alpha);d.ellipse([0,0,w-1,h-1],fill=255) if spec.get('shape')=='ellipse' else d.rounded_rectangle([0,0,w-1,h-1],radius=spec.get('radiusPx',1),fill=255)
 if spec.get('removeConnectedWhiteBackground'):
  cfg=spec['removeConnectedWhiteBackground'];rgb=pixels[:,:,:3].astype(np.int16);bright=((rgb.min(2)>=cfg['minChannel'])&((rgb.max(2)-rgb.min(2))<=cfg['maxChroma'])).astype(np.uint8);_,components=cv2.connectedComponents(bright,connectivity=8);edge=np.unique(np.concatenate([components[0],components[-1],components[:,0],components[:,-1]]));edge=edge[edge>0];outside=np.isin(components,edge).astype(np.uint8)
  if cfg.get('dilatePixels'):outside=cv2.dilate(outside,np.ones((3,3),np.uint8),iterations=cfg['dilatePixels'])
  alpha=Image.fromarray(np.where(outside,0,np.array(alpha)).astype(np.uint8));d=ImageDraw.Draw(alpha)
 if spec.get('alphaPolygonPixels'):
  alpha=Image.new('L',(w,h),0);d=ImageDraw.Draw(alpha);d.polygon([tuple(v)for v in spec['alphaPolygonPixels']],fill=255)
 for r in spec.get('excludeRectangles',[]):d.rectangle(r,fill=0)
 for r in spec.get('excludeEllipses',[]):d.ellipse(r,fill=0)
 for poly in spec.get('excludeSourcePolygons',[]):
  projected=cv2.perspectiveTransform(np.float32(poly)[None],H)[0];d.polygon([tuple(x)for x in projected],fill=0)
 image.putalpha(alpha)
 if spec.get('rotateDegrees'):image=image.rotate(spec['rotateDegrees'],expand=True)
 image.save(out/spec['file'],lossless=True);return {**spec,'sourceSha256':digest(src/spec['sourceFile']),'homographyOriginalToRectified':H.tolist(),'method':'Explicit source-photo quadrilateral, deterministic OpenCV perspective transform, alpha boundary/exclusions. Original characters preserved; no generated legends. Rotation occurs after rectification.'}
def vertical_hits(m,xy):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2]-a;c=t[:,2,:2]-a;den=b[:,0]*c[:,1]-b[:,1]*c[:,0];good=np.abs(den)>1e-10;tr=t[good];b=b[good];c=c[good];v=np.asarray(xy)-a[good];den=den[good];u=(v[:,0]*c[:,1]-v[:,1]*c[:,0])/den;w=(b[:,0]*v[:,1]-b[:,1]*v[:,0])/den;ok=(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7);return tr[ok,0,2]+u[ok]*(tr[ok,1,2]-tr[ok,0,2])+w[ok]*(tr[ok,2,2]-tr[ok,0,2])
def solid(g):
 t=g['type'];c=g.get('centerMm',[0,0,0])
 if t=='box':
  w,h,d=g['sizeMm'];q=box(w,h,d,-d/2,g.get('radiusMm',0))
 elif t=='cylinder':q=cyl(g['radiusMm'],g['heightMm'],-g['heightMm']/2)
 elif t=='cone':q=cq.Workplane(obj=cq.Solid.makeCone(g['bottomRadiusMm'],g['topRadiusMm'],g['heightMm'])).translate((0,0,-g['heightMm']/2))
 elif t=='plate':
  q=cq.Workplane('XY').polyline(g['outlineMm']).close()
  for hole in g.get('holesMm',[]):q=q.polyline(hole).close()
  q=q.extrude(g['depthMm']).translate((0,0,-g['depthMm']/2))
 else:raise ValueError('Unknown data-only recipe primitive '+t)
 for axis,deg in zip([(1,0,0),(0,1,0),(0,0,1)],g.get('rotationDegrees',[0,0,0])):
  if deg:q=q.rotate((0,0,0),axis,deg)
 q=q.translate(tuple(c))
 #Target drawing CSG: form the complete stepped shell before opening its windows.
 for union in g.get('unions',[]):q=q.union(solid(union))
 for cut in g.get('cuts',[]):q=q.cut(solid(cut))
 return q
def extract_board(src,s):
 a=np.array(Image.open(src/s['sourceFile']).convert('RGB'));hsv=cv2.cvtColor(a,cv2.COLOR_RGB2HSV);mask=cv2.inRange(hsv,np.uint8(s['hsvLow']),np.uint8(s['hsvHigh']));contours,hierarchy=cv2.findContours(mask,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE);idx=max(range(len(contours)),key=lambda i:cv2.contourArea(contours[i]));children=[i for i,h in enumerate(hierarchy[0])if h[3]==idx];hole=(next(i for i in children if cv2.pointPolygonTest(contours[i],tuple(s['holeSeedPx']),False)>0)if s.get('holeSeedPx')else max(children,key=lambda i:cv2.contourArea(contours[i])));x0,y0,x1,y1=s['substrateBoundsXYXY'];w,h=s['photoEnvelopeMm']
 def convert(i):
  pts=cv2.approxPolyDP(contours[i],s['epsilonPx'],True)[:,0,:];return [[round((-1 if s.get('flipX',True)else 1)*(float(x)-(x0+x1)/2)*w/(x1-x0),5),round(((y0+y1)/2-float(y))*h/(y1-y0),5)]for x,y in pts]
 return convert(idx),[convert(hole)]
def photo_texture(src,out,s,p):
 record=texture(src,out,s)
 if s.get('boardSide'):
  image=Image.open(out/s['file']).convert('RGBA');w,h=image.size;alpha=Image.new('L',image.size);dr=ImageDraw.Draw(alpha);sx,sy=p['photoEnvelopeMm'];sign=-1 if s['boardSide']=='back'else 1
  def coords(poly):return [((sign*x/sx+.5)*(w-1),(.5-y/sy)*(h-1))for x,y in poly]
  dr.polygon(coords(p['boardOutlineMm']),fill=255)
  for hole in p['boardHolesMm']:dr.polygon(coords(hole),fill=0)
  original=np.array(image.getchannel('A'));image.putalpha(Image.fromarray(np.minimum(original,np.array(alpha))));image.save(out/s['file'],lossless=True);record['boardMask']='Exact shared estimated physical polygon/hole after original source rectification; raised packages independently masked.'
 return record
def paper_surface(m,bounds,side,zrange):
 verts=[];faces=[];sign=1 if side=='front'else-1
 for tri,n in zip(m.triangles,m.face_normals):
  if n[2]*sign<.05 or tri[:,2].min()<zrange[0]-.001 or tri[:,2].max()>zrange[1]+.001 or tri[:,0].max()<bounds[0]or tri[:,0].min()>bounds[2]or tri[:,1].max()<bounds[1]or tri[:,1].min()>bounds[3]:continue
  poly=[p.copy()for p in tri]
  for ax,lim,sgn in [(0,bounds[0],1),(0,bounds[2],-1),(1,bounds[1],1),(1,bounds[3],-1)]:
   clip=[]
   for a,b in zip(poly,poly[1:]+poly[:1]):
    da=(a[ax]-lim)*sgn;db=(b[ax]-lim)*sgn
    if da>=-1e-9:clip.append(a)
    if da*db<0:clip.append(a+(b-a)*(da/(da-db)))
   poly=clip
   if len(poly)<3:break
  if len(poly)<3:continue
  center=np.mean(poly,0);zs=vertical_hits(m,center[:2])
  if not len(zs)or abs((zs.max()if sign==1 else zs.min())-center[2])>.003:continue
  for i in range(1,len(poly)-1):
   t=np.array([poly[0],poly[i],poly[i+1]]);t[:,2]+=.015*sign
   if np.linalg.norm(np.cross(t[1]-t[0],t[2]-t[0]))<1e-9:continue
   k=len(verts);verts.extend(t);faces.append([k,k+1,k+2])
 assert faces;return trimesh.Trimesh(vertices=verts,faces=faces,process=False)
def paper_bridges(surface,patch):
 #Only exact-SKU photographs independently demonstrating uninterrupted paper
 #enable this bridge. Missing native support never creates plastic geometry.
 covered=unary_union([Polygon(t[:,:2])for t in surface.triangles if Polygon(t[:,:2]).area>1e-9]);missing=rectangle(*patch['boundsMm']).difference(covered.buffer(0)).buffer(0).simplify(.00001,preserve_topology=True);polygons=list(missing.geoms)if hasattr(missing,'geoms')else[missing];meshes=[];sign=1 if patch['side']=='front'else-1;z=patch['photoSupportedBridgePlaneZMm']
 for poly in polygons:
  if poly.area<.01:continue
  q=cq.Workplane('XY').polyline(list(poly.exterior.coords)[:-1]).close()
  for ring in poly.interiors:q=q.polyline(list(ring.coords)[:-1]).close()
  q=q.extrude(.015).translate((0,0,z-.015 if sign==1 else z));m=mesh(q);m.update_faces(m.face_normals[:,2]*sign>.99);m.remove_unreferenced_vertices();meshes.append(m)
 assert meshes;return trimesh.util.concatenate(meshes)
def verify_pdf_contours(src,s):
 import fitz
 document=fitz.open(src/s['sourceFile']);page=document[s['pageIndex']];rect=fitz.Rect(s['roiPoints']);lines=[];indices=[]
 assert digest(src/s['sourceFile'])==s['sourceSha256']
 for i,d in enumerate(page.get_drawings()):
  if not rect.contains(d['rect']):continue
  for item in d['items']:
   if item[0]=='l':points=[tuple(item[1]),tuple(item[2])]
   elif item[0]=='c':
    a,b,c,d=[np.array(tuple(p))for p in item[1:]];points=[tuple((1-t)**3*a+3*t*(1-t)**2*b+3*t*t*(1-t)*c+t**3*d)for t in np.linspace(0,1,s['curveSamples'])]
   else:raise ValueError('Unexpected target PDF logo primitive '+item[0])
   points=[tuple(round(v,s['endpointRoundingDecimalPlaces'])for v in p)for p in points]
   if len(set(points))>1:lines.append(LineString(points));indices.append(i)
 polys=[p for p in polygonize(unary_union(lines))if p.area>1];scale=(s['sourceBodyBoundsXPoints'][1]-s['sourceBodyBoundsXPoints'][0])/s['sourceBodyNominalWidthMm'];cx=sum(s['sourceBodyBoundsXPoints'])/2
 result=[[[-(x-cx)/scale,(s['sourceBodyBottomYPoints']-y)/scale-s['sourceBodyNominalHeightMm']/2]for x,y in list(p.exterior.coords)[:-1]]for p in polys]
 assert sorted(set(indices))==s['drawingIndices']and result==s['polygonsMm'],'Target PDF M5 vector contour extraction differs'
 document.close()
def build(id,output):
 src=ROOT/'web/platform/assets'/id;p=json.load(open(src/'model-plan.json'));assert digest(__file__)==p['reproducer']['sha256'];out=Path(output);out.mkdir(parents=True,exist_ok=True)
 for file,sha in p['retainedInputs'].items():
  assert digest(src/file)==sha,file
  if out.resolve()!=src.resolve():shutil.copyfile(src/file,out/file)
 if out.resolve()!=src.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 for spec in p.get('drawingContourExtractions',[]):verify_pdf_contours(src,spec)
 if p.get('boardPhotoExtraction'):
  a,b=extract_board(src,p['boardPhotoExtraction']);assert a==p['boardOutlineMm']and b==p['boardHolesMm'],'Board photograph measurement differs'
 parts=[];buffers=[];offset=0;nativeMeshes={};fidelity=[]
 def add(name,m,role,color,sources,basis='image-measurement',notes='',**extra):
  nonlocal offset
  a=np.concatenate([m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,0)],1).astype('<f4')
  # OCP can emit run-dependent near-zero normal residues (~4e-17).
  # Canonical zero below 1e-10 preserves source geometry while making bytes stable.
  a[np.abs(a)<1e-10]=0
  parts.append(dict(name=name,role=role,color=color,sourceIds=sources,basis=basis,notes=notes,byteOffset=offset,vertexCount=len(a),boundsMm=m.bounds.tolist(),**extra));buffers.append(a.tobytes());offset+=a.nbytes
 native=trimesh.load(src/'source.stl',process=True).split(only_watertight=False)if p['nativeCad']['selectedComponents']else[]
 for s in p['nativeCad']['selectedComponents']:
  m=native[s['index']].copy();m.apply_transform(p['nativeCad']['matrixRows']);nativeMeshes[s['name']]=m;add(s['name'],m,s.get('role','shell'),s.get('color','#eeeeeb'),['manufacturer-cad'],'manufacturer-cad','Exact original triangles under rigid unit transform; no scale or target geometry modification.',**({'material':s['material']}if 'material'in s else{}));v=np.frombuffer(buffers[-1],'<f4').reshape(-1,6)[:,:3];err=float(np.abs(v-m.vertices[m.faces].reshape(-1,3)).max());assert err<.05;fidelity.append(dict(component=s['index'],triangles=len(m.faces),exportFloatMaxErrorMm=err,scale=1,passed=True))
 templates={key:mesh(solid(value))for key,value in p.get('geometryTemplates',{}).items()}
 for r in p['geometryRecipes']:
  g=r['geometry']
  if g['type']=='instance':m=templates[g['templateId']].copy();m.apply_translation(g['centerMm'])
  else:m=mesh(solid(g))
  add(r['id'],m,r['role'],r['color'],r['sourceIds'],basis=r.get('basis','image-measurement'),notes=r['notes'],**{k:r[k]for k in ['material','photoBoundsOriginal','texture']if k in r})
  if r['role']=='shell':nativeMeshes[r['id']]=m
 for patch in p['surfacePatches']:
  surface=paper_surface(nativeMeshes[patch['supportPart']],patch['boundsMm'],patch['side'],patch['supportZRangeMm']);extra={}
  if patch.get('photoSupportedBridgePlaneZMm')is not None:
   bridge=paper_bridges(surface,patch);extra['paperBridge']=dict(triangleStart=len(surface.faces),triangleCount=len(bridge.faces),areaMm2=float(bridge.area),planeZMm=patch['photoSupportedBridgePlaneZMm'],sourceIds=patch['sourceIds'],basis='Exact target photograph demonstrates uninterrupted physical paper across native aperture; thin paper only, no plastic support/backing added.');surface=trimesh.util.concatenate([surface,bridge])
  add(patch['id'],surface,'label','#ffffff',patch['sourceIds'],notes='Original rectified photo UV on source-backed outer support (four native cases; U223 targetdrawing reconstruction) plus explicitly photo-supported paper bridge where declared. Untextured coordinate-carrier mesh is invisible; actual alpha-tested photo surface alone defines visible paper. No hidden backing or character generation.',material=dict(opacity=0),texture=dict(file=patch['texture'],projection='xy',side=patch['side'],boundsMm=patch['boundsMm'],mode='decal',minNormalZ=.01),**extra)
 (out/'geometry.bin').write_bytes(b''.join(buffers));textures=[photo_texture(src,out,s,p)for s in p['textures']]
 if any(s.get('texture')=='pcb-unknown.png'for s in p['derivedParts']):
  image=Image.new('RGBA',(512,128));dr=ImageDraw.Draw(image);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',100);dr.text((256,64),'UNKNOWN',font=font,anchor='mm',fill='#f3efd2');image.save(out/'pcb-unknown.png');textures.append(dict(file='pcb-unknown.png',method='Independent author annotation, bold100px512x128. Source drawing/photo appearances and documented nominal dimensions do not verify PCB layers/hidden mounting. Author annotation independent of manufacturer printing.'))
 meta=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=p['derivedParts'],dimensions=p['dimensions'],presentation=p['presentation'],referencePhotos=p['referencePhotos'],textures=textures,sourceTransform=p['nativeCad'],omittedComponents=p['omittedComponents'],connectorAnchors=p['connectorAnchors'],provenance=p['provenance'],limitations=p['limitations'])
 if p.get('modelCompleteness'):meta['completeness']=p['modelCompleteness']
 meta['artifacts']={f.name:digest(f)for f in sorted(out.iterdir())if f.is_file()and f.name!='model.json'};put(out/'model.json',meta);return meta,dict(schemaVersion='1',id=id,modelSha256=digest(out/'model.json'),geometrySha256=digest(out/'geometry.bin'),nativeGeometry=fidelity,status='partial',limitations=p['limitations'])
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--publish',action='store_true');ap.add_argument('ids',nargs='*',choices=IDS);a=ap.parse_args()
 for id in a.ids or IDS:
  out=a.output/id
  if not a.publish and(ROOT/'web/platform/assets').resolve()in out.resolve().parents:ap.error('Scratch output required unless --publish')
  meta,ver=build(id,out)
  if a.publish:put(ROOT/'docs/platform/evidence'/id/'verification.json',ver)
  old=ROOT/'web/platform/assets'/id/'model.json';same=not old.exists()or old.read_bytes()==(out/'model.json').read_bytes();print(json.dumps(dict(id=id,artifacts=len(meta['artifacts']),modelJsonByteIdentical=same)))
  if not a.publish and not same:raise SystemExit('Rebuild differs')
if __name__=='__main__':main()
