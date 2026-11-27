#!/usr/bin/env python3
"""Rebuild five ATOMIC photo/dimension previews from retained plans and inputs.
No network. Common Atomic Type A CAD is a PCB outline template, not SKU CAD.
Usage: python tools/build-atomic-accessory-models.py [id ...] --output /new/path
Dependencies: existing tools/requirements-model.txt; OpenCV 4.12.0.88 used initially.
"""
import argparse,hashlib,importlib.util,json,math,shutil,tempfile
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from OCP.gp import gp_Pnt,gp_Dir,gp_Ax2
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakeCylinder
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut,BRepAlgoAPI_Fuse
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-atomic-portabc-a130','m5stack-atomic-rs485-a131','m5stack-atomic-rs232-a136','m5stack-atomic-tfcard-a135','m5stack-atomic-canbus-a103']
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def put(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,indent=2,ensure_ascii=False)+'\n')
def box(size,center):return BRepPrimAPI_MakeBox(gp_Pnt(*[c-s/2 for c,s in zip(center,size)]),*size).Shape()
def cyl(radius,height,center,axis=[0,0,1]):
 start=[c-a*height/2 for c,a in zip(center,axis)];return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(*start),gp_Dir(*axis)),radius,height).Shape()
def rounded(size,center,radius,plane='xy'):
 assert plane in ['xy','xz']
 a,b,depth=(0,1,2) if plane=='xy' else (0,2,1)
 first=list(size);first[a]-=2*radius;second=list(size);second[b]-=2*radius
 result=BRepAlgoAPI_Fuse(box(first,center),box(second,center)).Shape()
 axis=[0,0,0];axis[depth]=1
 for aa in [-size[a]/2+radius,size[a]/2-radius]:
  for bb in [-size[b]/2+radius,size[b]/2-radius]:
   c=list(center);c[a]+=aa;c[b]+=bb;result=BRepAlgoAPI_Fuse(result,cyl(radius,size[depth],c,axis)).Shape()
 return result
def shape(s):
 k=s['kind'];r=box(s['sizeMm'],s['centerMm'])if k=='box'else cyl(s['radiusMm'],s['depthMm'],s['centerMm'],s.get('axis',[0,0,1]))if k=='cylinder'else rounded(s['sizeMm'],s['centerMm'],s['radiusMm'],s.get('plane','xy'))
 for cut in s.get('cuts',[]):r=BRepAlgoAPI_Cut(r,shape(cut)).Shape()
 if s.get('unifyFaces'):
  unify=ShapeUpgrade_UnifySameDomain(r,True,True,False);unify.Build();r=unify.Shape()
 assert BRepCheck_Analyzer(r).IsValid(),'Invalid generated solid'
 return r
def triangles(s,deflection=.05,angle=.2):
 BRepMesh_IncrementalMesh(s,deflection,False,angle,False).Perform();ex=TopExp_Explorer(s,TopAbs_FACE);out=[]
 while ex.More():
  face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();m=BRep_Tool.Triangulation_s(face,loc)
  if m:
   nodes=np.array([[m.Node(i).Transformed(loc.Transformation()).X(),m.Node(i).Transformed(loc.Transformation()).Y(),m.Node(i).Transformed(loc.Transformation()).Z()]for i in range(1,m.NbNodes()+1)])
   for i in range(1,m.NbTriangles()+1):
    ix=np.array(m.Triangle(i).Get())-1
    if face.Orientation()==TopAbs_REVERSED:ix=ix[::-1]
    v=nodes[ix];n=np.cross(v[1]-v[0],v[2]-v[0]);l=np.linalg.norm(n)
    if l>1e-12:out.extend([[*p,*(n/l)]for p in v])
  ex.Next()
 return np.asarray(out,dtype='<f4')
def supported_photo_face(data,bounds,z):
 # Clip the actual CAD top triangles, rather than putting an opaque green quad
 # below a masked photograph. Native through-holes must stay physically empty.
 out=[]
 for tri in data.reshape(-1,3,6):
  if not np.all(tri[:,5]>.99):continue
  poly=tri[:,:2].tolist()
  for axis,edge,sign in [(0,bounds[0],1),(1,bounds[1],1),(0,bounds[2],-1),(1,bounds[3],-1)]:
   clipped=[]
   for a,b in zip(poly,poly[1:]+poly[:1]):
    inside_a=sign*(a[axis]-edge)>=0;inside_b=sign*(b[axis]-edge)>=0
    if inside_a:clipped.append(a)
    if inside_a!=inside_b:
     t=(edge-a[axis])/(b[axis]-a[axis]);clipped.append([a[k]+t*(b[k]-a[k])for k in range(2)])
   poly=clipped
   if len(poly)<3:break
  for i in range(1,len(poly)-1):
   a,b,c=poly[0],poly[i],poly[i+1]
   if abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))<1e-10:continue
   out.extend([[*p,z,0,0,1]for p in [a,b,c]])
 assert out,'No supported photo surface'
 return np.asarray(out,dtype='<f4')
def texture(base,output,spec,sources):
 source=sources[spec['sourceId']];p=base/source['file'];assert digest(p)==source['sha256'];im=Image.open(p).convert('RGBA');a=Image.new('L',im.size,0);d=ImageDraw.Draw(a)
 mask=spec.get('alphaMask',{});rect=spec.get('cropXYXY',[0,0,im.width,im.height]);d.rounded_rectangle(rect,radius=spec.get('cornerRadiusPx',0),fill=255)
 for r in mask.get('excludeRects',[]):d.rectangle(r,fill=0)
 for r in mask.get('excludeEllipses',[]):d.ellipse(r,fill=0)
 for poly in mask.get('excludePolygons',[]):d.polygon([tuple(p)for p in poly],fill=0)
 im.putalpha(a)
 if 'perspectiveQuad'in spec:
  import cv2
  w,h=spec['rectifiedPixels'];q=np.asarray(spec['perspectiveQuad'],dtype=np.float32);t=cv2.getPerspectiveTransform(q,np.array([[0,0],[w-1,0],[w-1,h-1],[0,h-1]],dtype=np.float32));im=Image.fromarray(cv2.warpPerspective(np.array(im),t,(w,h),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)))
 else:im=im.crop(rect)
 im.save(output/spec['file'],lossless=True)
 return {**spec,'sourceSha256':source['sha256'],'outputPixels':list(im.size),'method':'Original pixels only. Original-coordinate explicit alpha exclusions; fixed crop or four-corner OpenCV Lanczos4 perspective transform, no generated text/art.'}
def build(id,output):
 base=ROOT/'web/platform/assets'/id;plan=json.load(open(base/'model-plan.json'));output.mkdir(parents=True,exist_ok=True)
 sources={s['id']:s for s in plan['retainedSources']}
 for s in sources.values():assert (base/s['file']).stat().st_size==s['bytes']and digest(base/s['file'])==s['sha256'],'Altered retained source: '+s['id']
 parts=[];buf=[];part_data={};offset=0
 def add(s,data):
  nonlocal offset
  assert data.ndim==2 and data.shape[1]==6 and len(data)%3==0 and np.isfinite(data).all();parts.append({k:v for k,v in s.items()if k not in['shape','sourceFile']}|dict(byteOffset=offset,vertexCount=len(data),boundsMm=[data[:,:3].min(0).tolist(),data[:,:3].max(0).tolist()]));buf.append(data.tobytes());part_data[s['name']]=data;offset+=data.nbytes
 for spec in plan['geometry']:add(spec,triangles(shape(spec['shape']),spec.get('meshToleranceMm',.05),spec.get('meshAngularToleranceRad',.2)))
 # A manufacturer's common bare-board outline is retained without being labelled SKU board CAD.
 module_spec=importlib.util.spec_from_file_location('exporter',ROOT/'tools/onboard-lane-01.py');helper=importlib.util.module_from_spec(module_spec);module_spec.loader.exec_module(helper)
 pcb=helper.load_parts(base/sources['common-atomic-cad']['file'])[0];matrix=np.asarray(plan['pcbTemplateTransform']);v=pcb.vertices@matrix[:3,:3].T+matrix[:3,3];n=pcb.face_normals@matrix[:3,:3].T;data=np.array([[*v[k],*n[fi]]for fi,f in enumerate(pcb.faces)for k in f],dtype='<f4');add(dict(name='pcb-main',role='pcb',color='#155a32',basis='manufacturer-common-template-unverified-for-sku',sourceIds=['common-atomic-cad','photo-front'],notes='Common Type A blank outline:20x43.8x1mm; source-native coordinates preserved. Target board layout/layers/hidden components remain UNKNOWN.'),data)
 for s in plan.get('surfaces',[]):
  if s.get('supportPart'):
   data=supported_photo_face(part_data[s['supportPart']],s['texture']['boundsMm'],s['centerMm'][2]);add({k:v for k,v in s.items()if k not in['centerMm','sizeMm','side']},data);continue
  if s.get('cornerRadiusMm'):
   x,y,z=s['centerMm'];w,h=s['sizeMm'];data=triangles(rounded([w,h,.001],[x,y,z-.0005],s['cornerRadiusMm']))
   data=data.reshape(-1,3,6);data=data[np.all(data[:,:,5]>.99,axis=1)].reshape(-1,6)
   add({k:v for k,v in s.items()if k not in['centerMm','sizeMm','side','cornerRadiusMm']},data);continue
  x,y,z=s['centerMm'];w,h=s['sizeMm'];side=s.get('side','front');normal=[0,0,1 if side=='front'else-1];vs=[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]];ix=[0,1,2,0,2,3]if side=='front'else[0,2,1,0,3,2];add({k:v for k,v in s.items()if k not in['centerMm','sizeMm','side']},np.array([[*vs[i],*normal]for i in ix],dtype='<f4'))
 (output/'geometry.bin').write_bytes(b''.join(buf));textures=[texture(base,output,t,sources)for t in plan['textureSources']]
 for spec in plan.get('generatedTextures',[]):
  assert spec['kind']=='unknown-legend' and spec['text']=='UNKNOWN'
  font=ImageFont.truetype(str(base/spec['fontFile']),spec['fontSizePx']);im=Image.new('RGBA',tuple(spec['pixels']),(0,0,0,0));draw=ImageDraw.Draw(im);b=draw.textbbox((0,0),spec['text'],font=font);w,h=im.size;assert b[2]-b[0]<=w-16 and b[3]-b[1]<=h-16
  position=((w-(b[2]-b[0]))/2-b[0],(h-(b[3]-b[1]))/2-b[1]);draw.text(position,spec['text'],font=font,fill=tuple(spec['colorRgba']));im.save(output/spec['file'],compress_level=9)
  textures.append({**spec,'outputPixels':list(im.size),'method':'Repository-authored UNKNOWN legend, transparent RGBA. Bundled font at fixed hash; ink bounding box centered. No manufacturer marking or device output.'})
 if output.resolve()!=base.resolve():
  shutil.copyfile(base/'model-plan.json',output/'model-plan.json')
  for s in sources.values():shutil.copyfile(base/s['file'],output/s['file'])
 artifacts={p.name:digest(p)for p in output.iterdir()if p.name in ['geometry.bin','model-plan.json']+[s['file']for s in sources.values()]+[t['file']for t in textures]}
 meta=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,dimensions=plan['dimensions'],derivedParts=plan['derivedParts'],presentation=plan['presentation'],textures=textures,referencePhotos=plan['referencePhotos'],reviewViews=plan['reviewViews'],connectorAnchors=plan['connectorAnchors'],provenance=plan['provenance'],limitations=plan['limitations'],artifacts=artifacts,modelingBasis='photo-dimension-derived housing; native manufacturer COMMON blank PCB outline; not SKU CAD')
 put(output/'model.json',meta);return meta
if __name__=='__main__':
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('ids',nargs='*',choices=IDS);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--allow-changes',action='store_true',help='Write a separate review build when the retained plan was intentionally changed.');args=ap.parse_args()
 assert args.output.resolve()!=(ROOT/'web/platform/assets').resolve(),'Use a separate review output directory'
 for id in args.ids or IDS:
  out=args.output/id;meta=build(id,out);original=ROOT/'web/platform/assets'/id/'model.json';same=not original.exists()or json.load(open(original))==meta
  print(json.dumps(dict(id=id,output=str(out),binaryBytes=(out/'geometry.bin').stat().st_size,artifactCount=len(meta['artifacts']),matchesCommittedModel=same)))
  if not same and not args.allow_changes:raise SystemExit('Rebuild differs from retained model.json: '+id)
