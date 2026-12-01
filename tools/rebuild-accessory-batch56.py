#!/usr/bin/env python3
"""Offline source-backed accessory tail056 (K026-B/M130).
Rigid retained manufacturer STL, deterministic photo UV/alpha, data-only CAD recipes.
No network, controls, guest protocol, or verified connected anchors.
"""
import argparse,json,hashlib,shutil,math
from pathlib import Path
import numpy as np,trimesh,cadquery as cq,cv2
from shapely.geometry import Polygon,LineString,box as rectangle
from shapely.ops import unary_union,polygonize
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-base26-proto-k026b','m5stack-module-rs232f-m130']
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
 for path in spec.get('excludeSourcePaths',[]):
  projected=cv2.perspectiveTransform(np.float32(path['points'])[None],H)[0];d.line([tuple(x)for x in projected],fill=0,width=path['widthPx'],joint='curve')
 if spec.get('darkInkAlpha'):
  c=spec['darkInkAlpha'];image,alpha=dark_ink_alpha(image,alpha,c['backgroundThreshold'],c['edgeRamp'],c.get('inkRgb',[20,24,23]))
 if spec.get('nativePlanarSupportAlpha'):
  c=spec['nativePlanarSupportAlpha'];mask,selected=native_planar_support_alpha(src/c['sourceFile'],c['sourceSha256'],c['nativeToWorld'],c['worldToLabel'],c['labelSizeMm'],[w,h],c.get('paperGapMm',.015),c.get('planeToleranceMm',.005));alpha=combine_alpha_min(alpha,mask)
 image.putalpha(alpha)
 if spec.get('rotateDegrees'):image=image.rotate(spec['rotateDegrees'],expand=True)
 image.save(out/spec['file'],lossless=True);return {**spec,'sourceSha256':digest(src/spec['sourceFile']),'homographyOriginalToRectified':H.tolist(),'method':'Explicit source-photo quadrilateral, deterministic OpenCV perspective transform, alpha boundary/exclusions. Original characters preserved; no generated legends. Rotation occurs after rectification. Declared nativePlanarSupportAlpha clips unchanged full original UV to actual manufacturer planar triangles only; stepped paper follows existing native faces, without invented plastic backing or modified native geometry.'}
def vertical_hits(m,xy):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2]-a;c=t[:,2,:2]-a;den=b[:,0]*c[:,1]-b[:,1]*c[:,0];good=np.abs(den)>1e-10;tr=t[good];b=b[good];c=c[good];v=np.asarray(xy)-a[good];den=den[good];u=(v[:,0]*c[:,1]-v[:,1]*c[:,0])/den;w=(b[:,0]*v[:,1]-b[:,1]*v[:,0])/den;ok=(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7);return tr[ok,0,2]+u[ok]*(tr[ok,1,2]-tr[ok,0,2])+w[ok]*(tr[ok,2,2]-tr[ok,0,2])
def solid(g):
 t=g['type'];c=g.get('centerMm',[0,0,0])
 if t=='box':
  w,h,d=g['sizeMm'];q=box(w,h,d,-d/2,g.get('radiusMm',0))
  if g.get('chamferTopMm'):q=q.faces('>Z').edges().chamfer(g['chamferTopMm'])
 elif t=='cylinder':q=cyl(g['radiusMm'],g['heightMm'],-g['heightMm']/2)
 elif t=='sphere':q=cq.Workplane('XY').sphere(g['radiusMm'])
 elif t=='torus':q=torus_solid(g['majorRadiusMm'],g['minorRadiusMm'])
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
 for other in g.get('intersections',[]):q=q.intersect(solid(other))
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
def drawing_silhouette(src,s):
 import fitz
 page=fitz.open(src/s['sourceFile'])[s['pageIndex']];rect=fitz.Rect(s['roiPoints']);doc=fitz.open();p=doc.new_page(width=rect.width,height=rect.height);indices=[]
 assert digest(src/s['sourceFile'])==s['sourceSha256']
 for i,d in enumerate(page.get_drawings()):
  if not rect.contains(d['rect'])or i in s.get('excludedDrawings',[]):continue
  indices.append(i);sh=p.new_shape()
  for item in d['items']:
   pts=[fitz.Point(q.x-rect.x0,q.y-rect.y0)for q in item[1:]if isinstance(q,fitz.Point)]
   if item[0]=='l':sh.draw_line(*pts)
   elif item[0]=='c':sh.draw_bezier(*pts)
   elif item[0]=='re':sh.draw_rect(item[1]-rect.tl)
   else:raise ValueError(item[0])
  sh.finish(color=(0,0,0),width=.2,closePath=False);sh.commit()
 pix=p.get_pixmap(matrix=fitz.Matrix(s['rasterScale'],s['rasterScale']));a=np.frombuffer(pix.samples,np.uint8).reshape(pix.height,pix.width,3);mask=(a.min(2)<s['inkThreshold']).astype(np.uint8)*255;mask=cv2.morphologyEx(mask,cv2.MORPH_CLOSE,np.ones((s['closeKernelPixels'],s['closeKernelPixels']),np.uint8));contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);c=max(contours,key=cv2.contourArea);pts=cv2.approxPolyDP(c,s['epsilonPixels'],True)[:,0,:]/s['rasterScale']+np.array(s['roiPoints'][:2]);scale=s['pointToMmScale']
 if s['plane']=='yz':poly=[[(x-125.416458)/scale,(338.957703-y)/scale]for x,y in pts]
 elif s['plane']=='xy':poly=[[(x-309.98445)/scale,(472.534-y)/scale]for x,y in pts]
 else:poly=[[(x-309.98445)/scale,(338.957703-y)/scale]for x,y in pts]
 result=[[round(v,6)for v in xy]for xy in poly];assert indices==s['drawings']and result==s['polygonMm'],'Target source silhouette differs';return result
def common_outline(path):
 # A manufacturer common PCB outline is only a partial display reference.
 # The target's visible notch must also be evidenced in its own photographs.
 from shapely.geometry.polygon import orient
 q=cq.importers.importStep(str(path)).val()
 faces=[f for f in q.Faces()if f.geomType()=='PLANE'and f.normalAt().z>.99]
 face=max(faces,key=lambda f:f.Area());lines=[]
 for edge in face.outerWire().Edges():
  points=[edge.positionAt(float(t))for t in np.linspace(0,1,2 if edge.geomType()=='LINE'else 33)]
  lines.append(LineString([(round(p.x,6),round(p.y,6))for p in points]))
 polygon=max(polygonize(unary_union(lines)),key=lambda p:p.area);points=list(orient(polygon,1).exterior.coords)[:-1];start=min(range(len(points)),key=lambda i:points[i]);return[list(p)for p in points[start:]+points[:start]]
def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def three_xyz_rotation(euler_radians):
    """Label transform in actual Three XYZ order: R=Rx@Ry@Rz."""
    import numpy as np
    x, y, z = euler_radians
    sx, cx, sy, cy, sz, cz = math.sin(x), math.cos(x), math.sin(y), math.cos(y), math.sin(z), math.cos(z)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return rx @ ry @ rz


def tube_path_mesh(points_mm, radius_mm, radial_segments=12):
    """Uncapped source-visible wire envelope; no simulated electrical connection."""
    import numpy as np
    import trimesh
    points = np.asarray(points_mm, dtype=float)
    tangents = np.gradient(points, axis=0)
    tangents /= np.linalg.norm(tangents, axis=1)[:, None]
    rings = []
    for p, t in zip(points, tangents):
        ref = np.array([0., 0., 1.]) if abs(t[2]) < .95 else np.array([0., 1., 0.])
        u = np.cross(t, ref)
        u /= np.linalg.norm(u)
        v = np.cross(t, u)
        angles = np.linspace(0, math.tau, radial_segments, endpoint=False)
        rings.extend([p + radius_mm * (math.cos(a) * u + math.sin(a) * v) for a in angles])
    faces = []
    for i in range(len(points) - 1):
        for j in range(radial_segments):
            a = i * radial_segments + j
            c = (i + 1) * radial_segments + j
            d = (i + 1) * radial_segments + (j + 1) % radial_segments
            e = i * radial_segments + (j + 1) % radial_segments
            faces.extend([[a, d, c], [a, e, d]])
    return trimesh.Trimesh(vertices=rings, faces=faces, process=True)


def torus_solid(major_radius_mm, minor_radius_mm):
    import cadquery as cq
    return cq.Workplane(obj=cq.Solid.makeTorus(major_radius_mm, minor_radius_mm))


def source_line_exclusion(alpha, homography, source_points, width_pixels):
    """Line coordinates are mapped with the exact photo homography before masking."""
    import cv2
    import numpy as np
    from PIL import ImageDraw
    points = cv2.perspectiveTransform(np.asarray(source_points, dtype=np.float32).reshape(-1, 1, 2), homography)
    ImageDraw.Draw(alpha).line([tuple(p) for p in points.reshape(-1, 2)], fill=0, width=int(width_pixels), joint='curve')
    return alpha


def dark_ink_alpha(image, alpha, background_threshold, edge_ramp, ink_rgb=(20, 24, 23)):
    """Keep source glyph alpha, no font redraw. Caller applies returned alpha to image."""
    import numpy as np
    from PIL import Image
    luma = np.asarray(image.convert('L'), dtype=float)
    mask = np.clip((background_threshold - luma) / edge_ramp, 0, 1)
    result = Image.fromarray((np.asarray(alpha) * mask).astype('uint8'))
    image.paste(tuple(ink_rgb) + (255,), (0, 0, image.width, image.height))
    return image, result


def native_planar_support_alpha(source_path, expected_sha256, native_to_world, world_to_label,
                                label_size_mm, output_size, paper_gap=.015, plane_tolerance=.005):
    """Clip full unchanged source UV to existing native coplanar triangles only.

    This replaces the rejected planar A180 side-label placement. Never creates a
    backing solid. Original source and each fragment retain their separate hash.
    """
    import numpy as np
    import trimesh
    from PIL import Image, ImageDraw
    assert sha256(source_path) == expected_sha256, 'manufacturer mesh hash mismatch'
    m = trimesh.load(source_path, process=True)
    m.apply_transform(np.asarray(native_to_world, dtype=float))
    m.apply_transform(np.asarray(world_to_label, dtype=float))
    w, h = output_size
    sx, sy = label_size_mm
    mask = Image.new('L', (w, h), 0)
    draw = ImageDraw.Draw(mask)
    selected = 0
    for tri, normal in zip(m.triangles, m.face_normals):
        if normal[2] < .995 or abs(tri[:, 2] + paper_gap).max() > plane_tolerance:
            continue
        draw.polygon([((.5 + x / sx) * (w - 1), (.5 - y / sy) * (h - 1)) for x, y, _ in tri], fill=255)
        selected += 1
    assert selected > 0, 'no actual manufacturer planar support selected'
    return mask, selected


def combine_alpha_min(alpha, native_mask):
    import numpy as np
    from PIL import Image
    return Image.fromarray(np.minimum(np.asarray(alpha), np.asarray(native_mask)).astype('uint8'))


def author_unknown_png(path, fill='#f3efd2', font_path='/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'):
    from PIL import Image, ImageDraw, ImageFont
    image = Image.new('RGBA', (512, 128), (0, 0, 0, 0))
    font = ImageFont.truetype(font_path, 100)
    ImageDraw.Draw(image).text((256, 64), 'UNKNOWN', font=font, fill=fill, anchor='mm')
    image.save(path)


def binary_float32(vertices, normals):
    """Recovered non-indexed geometry encoding. Full mesh assembly is not here."""
    import numpy as np
    out = np.concatenate([vertices, normals], axis=1)
    out[np.abs(out) < 1e-10] = 0
    return np.asarray(out, dtype='<f4').tobytes()


def aaa_logo_vector_spec(pdf_path):
    """Recover drawing-local M5 recess polygons, not a generated replacement logo.

    The original exact extraction implementation/drawing bytes were lost. This
    records all known selection/mapping parameters; a fresh extraction must be
    independently inspected and checked against the new source receipt.
    """
    return {
        'sourceFile': str(pdf_path), 'sourceSha256': sha256(pdf_path), 'page': 0,
        'roiPoints': [683, 330, 714, 349], 'bodyBoundsX': [622.9256, 775.9965],
        'bodyWidthMm': 54, 'bottomY': 354.9024, 'bodyHeightMm': 54,
        'selection': 'get_drawings line-only inside ROI; endpoints round1decimal; dropzero; polygonize unary_union; retain area>1',
        'historicalExpectedPolygonCount': 2, 'historicalDrawingIndexCount': 249,
        'mapX': '-(x-cx)/scale', 'mapY': '(354.9024-y)/scale-27',
    }



def clip_recipe_texture(out,spec,support,record):
 """Keep sourceUV; actual exportedfloat32 surface boundary controls only alpha.
 A texel is retained only if its complete physical footprint is within the
 specific planar cap. Straight image-edge cells are clamped to real label edge.
 This resolves rounded/chord corners without resizing the original photograph.
 """
 import shapely
 from shapely.geometry import Polygon
 cfg=spec['actualRecipeSupportAlpha'];label=cfg['labelGeometry'];positions=support.vertices[support.faces].reshape(-1,3).astype('<f4');positions[np.abs(positions)<1e-10]=0;supportSha=hashlib.sha256(positions.tobytes()).hexdigest();v=(positions.astype(float)-np.asarray(label['centerMm'])) @ three_xyz_rotation(label['rotation']);tri=v.reshape(-1,3,3);normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);normal/=np.linalg.norm(normal,axis=1)[:,None];selected=tri[(normal[:,2]>.995)&(tri[:,:,2].max(1)<=.005)&(tri[:,:,2].min(1)>=-.08)&(np.ptp(tri[:,:,2],axis=1)<1e-6)];assert len(selected);polygon=unary_union([Polygon(t[:,:2])for t in selected]);image=Image.open(out/spec['file']).convert('RGBA');alpha=np.array(image.getchannel('A'));h,w=alpha.shape;iy,ix=np.nonzero(alpha>0);sx,sy=label['sizeMm'];px=(ix/(w-1)-.5)*sx;py=(.5-iy/(h-1))*sy;ok=np.ones(len(ix),dtype=bool)
 for dx,dy in [(-.5,-.5),(-.5,.5),(.5,-.5),(.5,.5)]:
  xx=np.clip(px+dx*sx/(w-1),-sx/2,sx/2);yy=np.clip(py+dy*sy/(h-1),-sy/2,sy/2);ok &= shapely.intersects_xy(polygon,xx,yy)
 clipped=int((~ok).sum());alpha[iy[~ok],ix[~ok]]=0;image.putalpha(Image.fromarray(alpha));image.save(out/spec['file'],lossless=True);record['actualRecipeSupportAlphaVerification']={'supportPart':cfg['supportPart'],'supportFloat32TriangleSha256':supportSha,'supportTriangles':len(selected),'originalNonzeroPixels':len(ix),'clippedLocalBoundaryPixels':clipped,'remainingNonzeroPixels':int((alpha>0).sum()),'sourceUvAndLabelDimensionsUnchanged':True,'method':cfg['method']};return record

def build(id,output):
 src=ROOT/'web/platform/assets'/id;p=json.load(open(src/'model-plan.json'));assert digest(__file__)==p['reproducer']['sha256'];out=Path(output);out.mkdir(parents=True,exist_ok=True)
 for file,sha in p['retainedInputs'].items():
  assert digest(src/file)==sha,file
  if out.resolve()!=src.resolve():shutil.copyfile(src/file,out/file)
 if out.resolve()!=src.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 if p.get('photoProtoHoleExtraction'):
  spec=p['photoProtoHoleExtraction'];assert digest(src/spec['sourceFile'])==spec['sourceSha256'];grey=cv2.cvtColor(cv2.imread(str(src/spec['sourceFile'])),cv2.COLOR_BGR2GRAY);found=cv2.HoughCircles(grey,cv2.HOUGH_GRADIENT,1,15,param1=100,param2=12,minRadius=4,maxRadius=8);H=cv2.getPerspectiveTransform(np.float32(spec['quadXY']),np.float32([[-25,25],[25,25],[25,-25],[-25,-25]]));points=[]
  if found is not None:
   for px,py,pr in found[0]:
    if not(225<px<492 and 305<py<578)or grey[round(py),round(px)]>120:continue
    x,y=cv2.perspectiveTransform(np.float32([[[px,py]]]),H)[0,0]
    if -22<x<12 and -22<y<12:points.append([round(float(x),4),round(float(y),4)])
  assert sorted(points)==spec['centersMm'],'Own photo visible prototype-hole measurement differs'
 for spec in p.get('drawingContourExtractions',[]):verify_pdf_contours(src,spec)
 for spec in p.get('drawingSilhouetteExtractions',[]):drawing_silhouette(src,spec)
 for spec in p.get('commonOutlineExtractions',[]):
  assert digest(src/spec['sourceFile'])==spec['sourceSha256']
  assert common_outline(src/spec['sourceFile'])==spec['outlineMm'],'Common reference outline extraction differs; not target PCB engineering'
 if p.get('boardPhotoExtraction'):
  a,b=extract_board(src,p['boardPhotoExtraction']);assert a==p['boardOutlineMm']and b==p['boardHolesMm'],'Board photograph measurement differs'
 parts=[];buffers=[];offset=0;supportMeshes={};fidelity=[]
 def add(name,m,role,color,sources,basis='image-measurement',notes='',**extra):
  nonlocal offset
  a=np.concatenate([m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,0)],1).astype('<f4')
  # OCP can emit run-dependent near-zero normal residues (~4e-17).
  # Canonical zero below 1e-10 preserves source geometry while making bytes stable.
  a[np.abs(a)<1e-10]=0
  parts.append(dict(name=name,role=role,color=color,sourceIds=sources,basis=basis,notes=notes,byteOffset=offset,vertexCount=len(a),boundsMm=m.bounds.tolist(),**extra));buffers.append(a.tobytes());offset+=a.nbytes
 nativeCache={}
 for selected in p['nativeCad']['selectedComponents']:
  file=selected.get('file','source.stl')
  if file not in nativeCache:nativeCache[file]=trimesh.load(src/file,process=True).split(only_watertight=False)
  transform=selected.get('matrixRows',p['nativeCad']['matrixRows']);m=nativeCache[file][selected['index']].copy();m.apply_transform(transform);supportMeshes[selected['name']]=m
  rotation=np.asarray(transform)[:3,:3];assert np.allclose(rotation.T@rotation,np.eye(3),atol=1e-7)and abs(np.linalg.det(rotation)-1)<1e-7,'Native transform must remain proper rigid unit-scale'
  add(selected['name'],m,selected.get('role','shell'),selected.get('color','#eeeeeb'),[selected.get('sourceId','manufacturer-cad')],'manufacturer-cad','Exact original source triangles under declared per-file rigid unit transform; no scale or invented native geometry.',**({'material':selected['material']}if 'material'in selected else{}))
  v=np.frombuffer(buffers[-1],'<f4').reshape(-1,6)[:,:3];err=float(np.abs(v-m.vertices[m.faces].reshape(-1,3)).max());assert err<.05
  fidelity.append(dict(file=file,sourceSha256=digest(src/file),component=selected['index'],matrixRows=transform,triangles=len(m.faces),exportFloatMaxErrorMm=err,scale=1,passed=True))
 templates={key:mesh(solid(value))for key,value in p.get('geometryTemplates',{}).items()}
 for r in p['geometryRecipes']:
  g=r['geometry']
  if g['type']=='instance':m=templates[g['templateId']].copy();m.apply_translation(g['centerMm'])
  elif g['type']=='tube-path':m=tube_path_mesh(g['pointsMm'],g['radiusMm'],g.get('radialSegments',12))
  else:
   try:m=mesh(solid(g))
   except Exception as exc:raise RuntimeError('Geometry recipe '+r['id'])from exc
  add(r['id'],m,r['role'],r['color'],r['sourceIds'],basis=r.get('basis','image-measurement'),notes=r['notes'],**{k:r[k]for k in ['material','photoBoundsOriginal','texture']if k in r})
  supportMeshes[r['id']]=m
 for patch in p['surfacePatches']:
  support=supportMeshes[patch['supportPart']];xz=patch.get('projection')=='xz'
  if xz:
   support=support.copy();support.apply_transform(trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0]))
  surface=paper_surface(support,patch['boundsMm'],patch['side'],patch['supportZRangeMm']);extra={}
  if xz:surface.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]))
  if patch.get('photoSupportedBridgePlaneZMm')is not None:
   bridge=paper_bridges(surface,patch);extra['paperBridge']=dict(triangleStart=len(surface.faces),triangleCount=len(bridge.faces),areaMm2=float(bridge.area),planeZMm=patch['photoSupportedBridgePlaneZMm'],sourceIds=patch['sourceIds'],basis='Exact target photograph demonstrates uninterrupted physical paper across native aperture; thin paper only, no plastic support/backing added.');surface=trimesh.util.concatenate([surface,bridge])
  coating=patch.get('solidSubstrateColor');assert not coating or patch.get('substrate','').startswith('actual-PCB-'),'Only observed PCB coating can have a visible substrate'
  add(patch['id'],surface,'label',coating or'#ffffff',patch['sourceIds'],notes='Original rectified source photo follows physical outer support. Substrate is explicit in plan: paper versus actual PCB soldermask. Paper coordinate carriers are invisible; only observed blank PCB coating may retain an opaque base on the same existing outer face, with no added thickness/backing. Only independently photographed continuous paper can bridge a gap, never guessed plastic or PCB. No generated manufacturer characters.',material=dict(opacity=1 if coating else 0),texture=(dict(file=patch['texture'],projection='xz',side=patch['side'],boundsMm=patch['boundsMm'],mode='decal',normalRangeMm=patch['normalRangeMm'],minNormal=.01)if xz else dict(file=patch['texture'],projection='xy',side=patch['side'],boundsMm=patch['boundsMm'],mode='decal',minNormalZ=.01)),**extra)
 (out/'geometry.bin').write_bytes(b''.join(buffers));textures=[]
 for s in p['textures']:
  record=photo_texture(src,out,s,p)
  if s.get('actualRecipeSupportAlpha'):record=clip_recipe_texture(out,s,supportMeshes[s['actualRecipeSupportAlpha']['supportPart']],record)
  textures.append(record)
 if any(s.get('texture')=='pcb-unknown.png'for s in p['derivedParts']):
  image=Image.new('RGBA',(512,128));dr=ImageDraw.Draw(image);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',100);dr.text((256,64),'UNKNOWN',font=font,anchor='mm',fill=p.get('unknownLabelColor','#f3efd2'));image.save(out/'pcb-unknown.png');textures.append(dict(file='pcb-unknown.png',method='Independent author annotation, bold100px512x128. Colour explicitly chosen for contrast against this actual substrate. Source appearances and nominal dimensions do not verify PCB layers/hidden mounting. Author annotation independent of manufacturer printing.'))
 meta=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=p['derivedParts'],dimensions=p['dimensions'],presentation=p['presentation'],referencePhotos=p['referencePhotos'],textures=textures,sourceTransform=p['nativeCad'],omittedComponents=p['omittedComponents'],connectorAnchors=p['connectorAnchors'],provenance=p['provenance'],limitations=p['limitations'])
 for key in ['manufacturerModuleDimensions','inspectionLayoutEnvelopeMm','subassemblyChecks']:
  if key in p:meta[key]=p[key]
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
