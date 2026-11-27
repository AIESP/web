#!/usr/bin/env python3
"""Retained exact native CAD plus explicit photo-constrained parts, packet38."""
import argparse,hashlib,importlib.util,json,math,pathlib,shutil
import numpy as np
import trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];S=importlib.util.spec_from_file_location('primitives',R/'tools/rebuild-m5-stack-accessory-batch5.py');g=importlib.util.module_from_spec(S);S.loader.exec_module(g)
IDS=['m5stack-unit-ncir2-u150','m5stack-unit-lorawan-eu868-u184','m5stack-unit-glass-u158','m5stack-unit-bldc-driver-u181','m5stack-unit-rollercan-lite-u188']
def sha(b):return hashlib.sha256(b).hexdigest()

def write(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')

def rounded(w,h,r=1,c=(0,0)):
 return [[c[0]+x+r*math.cos(a),c[1]+y+r*math.sin(a)]for x,y,start in[(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]for a in np.radians(np.linspace(start,start+90,9))]

def circle(x,y,r,n=32):return [[x+r*math.cos(a),y+r*math.sin(a)]for a in np.linspace(0,2*math.pi,n,endpoint=False)]

def face(outline,z,holes=(),back=False):
 from shapely.geometry import Polygon
 from shapely.ops import triangulate
 p=Polygon(outline,holes);v=[]
 for t in triangulate(p):
  if p.covers(t):
   xyz=np.asarray([[x,y,z]for x,y in list(t.exterior.coords)[:3]],float);cross=np.cross(xyz[1]-xyz[0],xyz[2]-xyz[0])[2]
   if(cross>0)==back:xyz=xyz[::-1]
   v.extend(xyz)
 return trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3),process=False)

def vertical_hits(mesh,xy):
 t=mesh.triangles;a=t[:,0,:2];b=t[:,1,:2];c=t[:,2,:2];den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]);ok=np.abs(den)>1e-10;u=np.zeros(len(t));v=u.copy();u[ok]=((b[ok,1]-c[ok,1])*(xy[0]-c[ok,0])+(c[ok,0]-b[ok,0])*(xy[1]-c[ok,1]))/den[ok];v[ok]=((c[ok,1]-a[ok,1])*(xy[0]-c[ok,0])+(a[ok,0]-c[ok,0])*(xy[1]-c[ok,1]))/den[ok];hit=ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6);return np.unique(np.round(t[hit,0,2]*u[hit]+t[hit,1,2]*v[hit]+t[hit,2,2]*(1-u[hit]-v[hit]),6))

def build(id,src,out):
 import cv2
 p=json.loads((src/'model-plan.json').read_text());out.mkdir(parents=True,exist_ok=True);allowed=set(p['inputs'])|{'model-plan.json','model.json','geometry.bin'}|{t['file']for t in p['textures']};extra={f.name for f in out.iterdir()if f.is_file()}-allowed
 if extra:raise ValueError('Use empty output, unexpected '+str(sorted(extra)))
 for f,h in p['inputs'].items():
  assert sha((src/f).read_bytes())==h,'Changed retained input '+f
  if src.resolve()!=out.resolve():shutil.copyfile(src/f,out/f)
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buf=[];offset=0;derived=[];textures=[];moving=[];cad=[]
 def add(name,m,color,role='mechanical',refs=None,note='',basis='image-measurement',texture=None,material=None):
  nonlocal offset
  v=m.vertices[m.faces].reshape(-1,3);n=np.repeat(m.face_normals,3,axis=0);a=np.concatenate([v,n],axis=1).astype('<f4');q={'name':name,'role':role,'color':color,'byteOffset':offset,'vertexCount':len(v),'boundsMm':[v.min(0).tolist(),v.max(0).tolist()],'basis':basis,'sourceIds':refs or['front-photo','official-docs'],'notes':note or'Photo/drawing constrained visible envelope; exact hidden fit and component dimensions unverified.'}
  if texture:q['texture']=texture
  if material:q['material']=material
  parts.append(q);buf.append(a.tobytes());offset+=a.nbytes
 def plate(name,o,z,d,color,role='mechanical',holes=(),note=''):
  derived.append({'id':name,'kind':'plate','role':role,'color':color,'geometry':{'outlineMm':o,'holesMm':list(holes),'centerMm':[0,0,z],'depthMm':d},'basis':'image-measurement','sourceIds':['front-photo','official-docs'],'notes':note})
 if p['nativeParts']:
  cs=trimesh.load(src/'source.stl',process=True).split(only_watertight=False)
  for c in p['nativeParts']:
   m=cs[c['index']].copy();before=m.vertices.copy();M=np.asarray(c['matrix']);assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3))and np.isclose(np.linalg.det(M[:3,:3]),1);m.apply_transform(M);add(c['id'],m,c['color'],c.get('role','shell'),['manufacturer-cad'],c['note'],'cad-measurement');moving.extend([c['id']]if c.get('moveWithCase',True)else[]);cad.append({'sourceComponent':c['index'],'sourceComponents':len(cs),'sourceBoundsMm':cs[c['index']].bounds.tolist(),'matrixRows':M.tolist(),'scale':1,'preservedTriangles':len(m.faces),'rigidTransformMaxErrorMm':float(np.abs(m.vertices-(before@M[:3,:3].T+M[:3,3])).max()),'float32ExportMaxErrorMm':float(np.abs(m.vertices.astype(np.float32)-m.vertices).max())})
 for b in p['boards']:
  derived.append({'id':b['id'],'kind':'pcb-placeholder','color':b['color'],'geometry':{'sizeMm':b['size'],'shape':'polygon','outlineMm':b['outline'],'holesMm':b.get('holes',[]),'centerMm':b['center'],'rotation':b.get('rotation',[0,0,0]),'labelSide':'back','labelSizeMm':b.get('labelSize',[14,3]),'labelOffsetMm':b.get('labelOffset',[0,0])},'basis':'image-measurement','sourceIds':['front-photo','official-docs'],'notes':b['note']})
 for a in p['grove']:derived.append({'id':a['id'],'kind':'connector-visual','connectorType':'HY2.0-4P','housingColor':a['color'],'geometry':{'centerMm':a['center'],'rotation':a.get('rotation',[math.pi/2,0,0])},'basis':'image-measurement','sourceIds':['front-photo','dimension-image'],'allowConnections':False,'notes':'Individual source mouth/axis/color, hollow socket; local pin1/mirror/mating and electrical routing unverified, no wire.'})
 for q in p.get('proxies',[]):
  shape=q['shape']
  if shape=='box':m=g.box(q['size'],q['center'])
  elif shape=='tube':m=g.tube(q['ro'],q['ri'],q['length'],q['center'],q.get('axis','z'),q.get('segments',40))
  elif shape=='face':m=face(q['outline'],q['z'],q.get('holes',[]),q.get('back',False))
  elif shape=='plate':
   # Positive-depth solid: exterior CCW, hole loops CW. Top/bottom face()
   # orients its triangles independently; side walls must follow the solid
   # boundary. fix_normals on concatenated unwelded faces cannot infer this.
   def oriented(loop,ccw):
    loop=list(loop);area=sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(loop,loop[1:]+loop[:1]))
    assert abs(area)>1e-9,'Degenerate plate boundary'
    return loop if (area>0)==ccw else loop[::-1]
   o=oriented(q['outline'],True);holes=[oriented(h,False) for h in q.get('holes',[])];z=q['centerZ'];depth=q['depth'];assert depth>0;lo=z-depth/2;hi=z+depth/2;meshes=[face(o,lo,holes,True),face(o,hi,holes)]
   for loop in [o]+holes:
    for j,v in enumerate(loop):
     nxt=loop[(j+1)%len(loop)];vv=np.array([[v[0],v[1],lo],[nxt[0],nxt[1],lo],[nxt[0],nxt[1],hi],[v[0],v[1],hi]])
     meshes.append(trimesh.Trimesh(vertices=vv,faces=[[0,1,2],[0,2,3]],process=False))
   m=trimesh.util.concatenate(meshes)
  else:raise ValueError('Unknown source-constrained shape '+shape)
  if q.get('matrix'):m.apply_transform(np.asarray(q['matrix']))
  add(q['id'],m,q['color'],q['role'],q['sourceIds'],q['note'],material=q.get('material'))
  if q.get('moveWithCase'):moving.append(q['id'])
 for q in p.get('derived',[]):derived.append(q)
 def tx(t):
  im=np.asarray(Image.open(src/t['sourceFile']).convert('RGBA'));xmin,ymin,xmax,ymax=t['bounds'];nx=768;ny=max(128,round(nx*(ymax-ymin)/(xmax-xmin)));H=cv2.getPerspectiveTransform(np.asarray(t['quad'],np.float32),np.asarray([[xmin,ymax],[xmax,ymax],[xmax,ymin],[xmin,ymin]],np.float32));M=np.array([[(nx-1)/(xmax-xmin),0,-xmin*(nx-1)/(xmax-xmin)],[0,-(ny-1)/(ymax-ymin),ymax*(ny-1)/(ymax-ymin)],[0,0,1]])@H;a=cv2.warpPerspective(im,M,(nx,ny),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));mask=Image.new('L',(nx,ny),0);d=ImageDraw.Draw(mask);xy=lambda x,y:((x-xmin)/(xmax-xmin)*(nx-1),(ymax-y)/(ymax-ymin)*(ny-1));d.polygon([xy(x,y)for x,y in t['outline']],fill=255)
  for hole in t.get('holes',[]):d.polygon([xy(xmin+xmax-x if t.get('back')else x,y)for x,y in hole],fill=0)
  if t.get('maskMode') in ['ink-only','white-print']:
   hsv=cv2.cvtColor(a[:,:,:3],cv2.COLOR_RGB2HSV);ink=(((a[:,:,:3].min(2)>175)&(hsv[:,:,1]<60))if t.get('maskMode')=='white-print'else((hsv[:,:,1]>=70)|(a[:,:,:3].max(2)<165))).astype(np.uint8)*255;contours,_=cv2.findContours(ink,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
   for contour in contours:
    x,y,w,h=cv2.boundingRect(contour)
    if w>10 and h>10 and cv2.contourArea(contour)/(w*h)>.85:cv2.drawContours(ink,[contour],-1,255,-1)
   a[:,:,3]=np.minimum(a[:,:,3],ink)
  a[:,:,3]=np.minimum(a[:,:,3],np.asarray(mask));Image.fromarray(a).save(out/t['file'],lossless=True);add(t['id'],face(t['outline'],t['z'],t.get('holes',[]),t.get('back',False)),'#ffffff',t.get('role','label'),[t['sourceId']],t['note'],texture={'file':t['file'],'projection':'xy','side':'back'if t.get('back')else'front','boundsMm':t['bounds'],'mode':'decal'});textures.append({**t,'sourceSha256':sha((src/t['sourceFile']).read_bytes()),'homographyOriginalPixelsToPhysicalMm':H.tolist(),'outputPixels':[nx,ny]})
  if t.get('moveWithCase'):moving.append(t['id'])
 for t in p['textures']:tx(t)
 size=p['displayBounds']
 for a in p.get('fasteners',[]):add(a['id'],g.tube(1.4,.5,.16,a['center']),'#9aa397','fastener',['back-photo'],note='Photo-confirmed head only; concealed thread/shaft unknown.');moving.extend([a['id']])
 (out/'geometry.bin').write_bytes(b''.join(buf));groups=[{'id':'case-inspection','label':'Case/coating inspection','parts':moving,'offsetMm':[65,0,30],'sourceIds':['front-photo','official-docs'],'notes':'Viewing separation only; PCB/ports remain fixed together. No exact hidden mechanical removal path is certified.'}]
 groups.extend(p.get('inspectionGroups',[]))
 meta={'schemaVersion':'1','id':id,'unit':'mm','binary':'geometry.bin','strideFloats':6,'parts':parts,'derivedParts':derived,'dimensions':dict(zip(['width','height','depth'],size),unit='mm'),'presentation':{'bodySizeMm':size,'inspectionGroups':groups},'connectorAnchors':p['anchors'],'referencePhotos':p['referencePhotos'],'textures':textures,'provenance':{'sources':p['sources'],'cadScope':p['cadScope'],'sourceLicense':'Native M5_Hardware CAD MIT retained where used. Publisher photographs remain copyrighted; no separate open photo license established. Generated primitives are explicit approximations.'},'limitations':p['limitations']}
 meta['artifacts']={f.name:sha(f.read_bytes())for f in sorted(out.iterdir(),key=lambda p:p.name)if f.is_file()and f.name not in['model.json','model-plan.json']};write(out/'model.json',meta);return meta,{'schemaVersion':'1','id':id,'modelSha256':sha((out/'model.json').read_bytes()),'geometrySha256':meta['artifacts']['geometry.bin'],'status':'partial','nativeCadFidelity':cad,'extentScope':p['extentScope'],'knownLimits':p['limitations']}

def main():
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('id',choices=IDS+['all']);a.add_argument('--output',type=pathlib.Path,required=True);a.add_argument('--write-evidence',action='store_true');a=a.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  m,v=build(id,R/'web/platform/assets'/id,a.output/id)
  if a.write_evidence:write(R/'docs/platform/evidence'/id/'verification.json',v)
  print(id,m['artifacts']['geometry.bin'])
if __name__=='__main__':main()
