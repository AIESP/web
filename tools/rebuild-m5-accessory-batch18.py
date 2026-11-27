#!/usr/bin/env python3
"""Offline native-CAD plus photograph rebuild for five exact relay accessory SKUs.
Keeps assembled CAD triangles/rigid transforms; not a relay/ESP32 guest simulator.
"""
import argparse,hashlib,importlib.util,json,math,pathlib,shutil
import numpy as np
import trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];S=importlib.util.spec_from_file_location('primitives',R/'tools/rebuild-m5-stack-accessory-batch5.py');g=importlib.util.module_from_spec(S);S.loader.exec_module(g)
IDS=['m5stack-unit-acssr-u139','m5stack-unit-dcssr-u140','m5stack-unit-ssr-u122','m5stack-unit-2relay-u131','m5stack-unit-4relay-u097']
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
 if extra:raise ValueError('Use empty output; unexpected files '+str(sorted(extra)))
 dimension_id='dimensions'
 if id in IDS[2:]:
  drawings=[s for s in p['sources']if s['id']=='dimension-image'];assert len(drawings)==1,'Missing exact-SKU dimension source'
  drawing=drawings[0];assert drawing['archiveName']=='dimensions-0.jpg'and drawing['sha256']==p['inputs']['dimensions-0.jpg'],'Dimension source/input mismatch'
  dimension_id='dimension-image'
 for f,h in p['inputs'].items():
  assert sha((src/f).read_bytes())==h,'Changed source '+f
  if src.resolve()!=out.resolve():shutil.copyfile(src/f,out/f)
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buf=[];offset=0;derived=[];textures=[];shells=[];cad=[];nativeMeshes=[];moving=[]
 def add(name,m,color,role='mechanical',refs=None,note='',basis='image-measurement',texture=None):
  nonlocal offset
  v=m.vertices[m.faces].reshape(-1,3);n=np.repeat(m.face_normals,3,axis=0);a=np.concatenate([v,n],axis=1).astype('<f4');part={'name':name,'role':role,'color':color,'byteOffset':offset,'vertexCount':len(v),'boundsMm':[v.min(0).tolist(),v.max(0).tolist()],'basis':basis,'sourceIds':refs or['front-photo',dimension_id],'notes':note or'Exact-SKU visible envelope approximation; concealed fit, thread and contact geometry unknown.'}
  if texture:part['texture']=texture
  parts.append(part);buf.append(a.tobytes());offset+=a.nbytes
  if role=='shell':shells.append(name)
 def plate(name,o,z,depth,color,holes=(),role='mechanical',refs=None,note=''):
  derived.append({'id':name,'kind':'plate','role':role,'color':color,'geometry':{'outlineMm':o,'holesMm':list(holes),'depthMm':depth,'centerMm':[0,0,z]},'basis':'image-measurement','sourceIds':refs or['front-photo',dimension_id],'notes':note or'Source-visible reconstructed part; no exact component CAD or hidden detail claim.'})
  if role=='shell':shells.append(name)
 source=trimesh.load(src/'source.stl',process=True);cs=source.split(only_watertight=False)
 for c in p['nativeParts']:
  m=cs[c['index']].copy();M=np.asarray(c['matrix']);assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3))and np.isclose(np.linalg.det(M[:3,:3]),1);before=m.vertices.copy();m.apply_transform(M);nativeMeshes.append(m);add(c['id'],m,c['color'],'shell',['manufacturer-cad'],c['note'],'cad-measurement');moving.append(c['id']);cad.append({'sourceId':'manufacturer-cad','sourceComponent':c['index'],'sourceComponents':len(cs),'sourceBoundsMm':cs[c['index']].bounds.tolist(),'matrixRows':M.tolist(),'scale':1,'preservedTriangles':len(m.faces),'rigidTransformMaxErrorMm':float(np.abs(m.vertices-(before@M[:3,:3].T+M[:3,3])).max()),'float32ExportMaxErrorMm':float(np.abs(m.vertices.astype(np.float32)-m.vertices).max()),'scope':c['note']})
 b=p['board'];board={'id':'pcb-main','kind':'pcb-placeholder','color':b['color'],'geometry':{'sizeMm':[2*max(abs(x)for x,y in b['outline']),2*max(abs(y)for x,y in b['outline']),b['thickness']],'shape':'polygon','outlineMm':b['outline'],'holesMm':b.get('holes',[]),'centerMm':b['center'],'labelSide':'back','labelSizeMm':b.get('labelSize',[14,3]),'labelOffsetMm':b.get('labelOffset',[0,0])},'basis':'image-measurement','sourceIds':['board-photo']if p.get('boardPhoto')else['front-photo',dimension_id],'notes':'Photo/mechanical envelope only. Reverse UNKNOWN; exact populated layout, copper layers and hidden wires unverified.'};derived.append(board)
 for a in p['grove']:
  derived.append({'id':a['id'],'kind':'connector-visual','connectorType':'HY2.0-4P','housingColor':a['color'],'geometry':{'centerMm':a['center'],'rotation':[math.pi/2,0,0]},'basis':'image-measurement','sourceIds':['front-photo',dimension_id],'allowConnections':False,'notes':'Individual source-confirmed mouth axis and color, real hollow cavity. 3D pin1 mirror, exact insertion fit and voltage tolerance not jointly verified; no cable.'})
 def terminal(a):
  x,y,z=a['center'];axis=a['axis'];w=16.0;dep=7.4;h=a['height'];metal=[];shell=[]
  for k in range(4):
   u=(k-1.5)*3.96
   if axis=='z':shell.append(g.tube(1.95,1.42,h,[x+u,y,z-h/2],'z',28));metal.append(g.box([.65,.65,2.8],[x+u,y,z-h+1.6]))
   elif axis=='y':shell.append(g.tube(1.95,1.42,dep,[x+u,y-dep/2,z],'y',28));metal.append(g.box([.65,2.8,.65],[x+u,y-dep+1.6,z]))
   else:
    direction=a['direction'];shell.append(g.tube(1.95,1.42,dep,[x-direction*dep/2,y+u,z],'x',28));metal.append(g.box([2.8,.65,.65],[x-direction*(dep-1.6),y+u,z]))
  if axis=='z':shell.extend([g.box([w,1.0,h],[x,y+s*2.9,z-h/2])for s in[-1,1]])
  elif axis=='y':shell.extend([g.box([w,dep,1.0],[x,y-dep/2,z+s*(h/2-.5)])for s in[-1,1]])
  else:shell.extend([g.box([dep,w,1.0],[x-a['direction']*dep/2,y,z+s*(h/2-.5)])for s in[-1,1]])
  add(a['id']+'-housing',g.merge(shell),'#e88d31','connector',['front-photo','side-photo'],a['note']);add(a['id']+'-contacts',g.merge(metal),'#b4ad8b','connector',['front-photo','side-photo'])
 for a in p['terminals']:
  terminal(a)
  if a['axis']=='z':
   x,y,z=a['center'];height=z-a['height']-(b['center'][2]+b['thickness']/2)
   if height>.05:
    add(a['id']+'-male-header-base',g.box([16.0,5.8,height],[x,y,b['center'][2]+b['thickness']/2+height/2]),'#252b26','connector',['board-photo','side-photo'],note='Photo-visible black mating-header support below the removable orange plug; hidden pin and exact base dimensions are estimates. PCB stays below the real Grove channel.')
 for a in p.get('relays',[]):
  x,y,z=a['center'];add(a['id'],g.box(a['size'],a['center']),'#242a27','component',['front-photo','board-photo'],note='Visible mechanical relay case envelope; actuator/contacts/coils not reconstructed or animated.')
 if p.get('mcu'):
  a=p['mcu'];add('stm32-visible-package',g.box(a['size'],a['center']),'#30352f','component',['board-photo'],note='Visible STM32 package envelope only; source-position estimate, no invented pins or inferred net routing.')
 if p.get('ssr'):
  a=p['ssr'];yc=a['centerY'];half=a['length']/2
  plate('ssr-heatspreader',rounded(45.5,60.5,1,(0,yc)),.6,1.2,'#9ca39e',[circle(0,yc+u,2.5)for u in[-24.25,24.25]],refs=['ssr-manufacturer-datasheet','side-photo'],note='CDG1 manufacturer maximum envelope and48.5mm mounting pitch; thin metal base estimated. Separate from exact M5 control CAD, no heatsink installed.')
  central=[g.box([45.5,36,27.3],[0,yc,14.85])]
  for sign in[-1,1]:
   for z,thickness in[(8.15,13.9),(24.65,7.7)]:central.append(g.box([45.5,1.0,thickness],[0,yc+sign*18.5,z]))
   for x,width in[(-20.375,4.75),(0,18),(20.375,4.75)]:central.append(g.box([width,1.0,5.7],[x,yc+sign*18.5,17.95]))
  add('ssr-central-body',g.merge(central),'#2e3330','shell',['side-photo','ssr-manufacturer-datasheet'],note='Photo/manufacturer drawing potted body. Small1mm-deep fork-entry relief keeps the shown module from penetrating a solid block; concealed pocket depth is explicitly approximate, not certified mechanical mating.')
  for sign in[-1,1]:
   yy=yc+sign*24.625
   for side in[-1,1]:
    pieces=[g.box([17.75,11.25,13.9],[side*13.875,yy,8.15])]
    for x,width in[(side*7.0,4.0),(side*20.375,4.75)]:pieces.append(g.box([width,11.25,13.4],[x,yy,21.8]))
    add('ssr-end-wing-'+str(sign)+'-'+str(side),g.merge(pieces),'#2e3330','shell',['side-photo'],note='Source-visible horizontal clamp window and vertical central mount channel remain open. Fork passes through actual window envelope; exact internal clamp/slot fit is not certified.')
   plate('ssr-terminal-bridge-'+str(sign),rounded(45.3,12.0,1,(0,yc+sign*23.7)),29.8,3.4,'#e1e5dc',[circle(x,yc+sign*23.7,3.15)for x in[-13.5,13.5]],role='shell',refs=['front-photo','side-photo','ssr-manufacturer-datasheet'],note='Independent white bridge with open screw-access holes. Visible outline reconstructed, exact standard clamp body/hidden fit unknown.')
   for side in[-1,1]:
    x=side*13.5;y=yc+sign*23.7;add('ssr-screw-shaft-'+str(sign)+'-'+str(side),g.tube(1.3,.4,6.5,[x,y,24.0]),'#929a8d','fastener',['side-photo'],note='Source-visible clamp connection with approximate shaft length; thread and exact standard part identity unknown.');add('ssr-clamp-'+str(sign)+'-'+str(side),g.box([8,7.5,.8],[x,y,20.2]),'#aeb4aa','connector',['side-photo']);add('ssr-screw-head-'+str(sign)+'-'+str(side),g.tube(2.8,1.0,1.2,[x,y,27.5]),'#898f84','fastener',['front-photo','side-photo'],note='Four source-visible screw heads recessed below real access holes; hidden thread/shaft dimensions unverified.')
  for side in[-1,1]:
   x=side*13.5;y=a['forkCenterY'];o=[[x-4.5,y-6],[x+4.5,y-6],[x+4.5,y+6],[x+2.1,y+6],[x+2.1,y+1]]+[[x+2.1*math.cos(t),y+1+2.1*math.sin(t)]for t in np.linspace(0,-math.pi,17)][1:]+[[x-2.1,y+6],[x-4.5,y+6]];plate('control-fork-'+str(side),o,17.1,3,'#a9b4a0',refs=['dimensions','back-photo'],note='Drawing9mm fork width,36mm outer span and12mm projection. U-shaped insertion remains approximate; no connected external power load or cable.')
  add('ssr-status-lens',trimesh.creation.cylinder(radius=1.6,height=.5,sections=32,transform=trimesh.transformations.translation_matrix([11.1,yc-8.4,28.75])),'#292e28','glass',['front-photo'],note='Unpowered status lens, no synthetic relay or LED state.')
 def tx(t):
  im=np.asarray(Image.open(src/t['sourceFile']).convert('RGBA'));xmin,ymin,xmax,ymax=t['bounds'];nx=768;ny=max(96,round(nx*(ymax-ymin)/(xmax-xmin)));H=np.asarray(t['homography'])if'homography'in t else cv2.getPerspectiveTransform(np.asarray(t['quad'],np.float32),np.asarray([[xmin,ymax],[xmax,ymax],[xmax,ymin],[xmin,ymin]],np.float32));M=np.array([[(nx-1)/(xmax-xmin),0,-xmin*(nx-1)/(xmax-xmin)],[0,-(ny-1)/(ymax-ymin),ymax*(ny-1)/(ymax-ymin)],[0,0,1]])@H;a=cv2.warpPerspective(im,M,(nx,ny),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));mask=Image.new('L',(nx,ny),0);d=ImageDraw.Draw(mask);xy=lambda x,y:((x-xmin)/(xmax-xmin)*(nx-1),(ymax-y)/(ymax-ymin)*(ny-1));d.polygon([xy(x,y)for x,y in t['outline']],fill=255)
  for hole in t.get('holes',[]):d.polygon([xy(xmin+xmax-x if t.get('back')else x,y)for x,y in hole],fill=0)
  for x1,y1,x2,y2 in t.get('excludeRects',[]):d.rectangle([*xy(x1,y2),*xy(x2,y1)],fill=0)
  a[:,:,3]=np.minimum(a[:,:,3],np.asarray(mask));Image.fromarray(a).save(out/t['file'],lossless=True);m=face(t['outline'],t['z'],t.get('holes',[]),t.get('back',False));add(t['id'],m,'#ffffff',t.get('role','label'),[t['sourceId']],t['note'],texture={'file':t['file'],'projection':'xy','side':'back'if t.get('back')else'front','boundsMm':t['bounds'],'mode':'decal'});textures.append({**t,'sourceSha256':sha((src/t['sourceFile']).read_bytes()),'homographyOriginalPixelsToPhysicalMm':H.tolist(),'outputPixels':[nx,ny],'method':'Original exact-SKU photo, explicit physical paper/PCB plane and holes. Raised relay, terminal and MCU footprints excluded from board texture; no generated image.'})
  if t.get('moveWithCase'):moving.append(t['id'])
 for t in p['textures']:tx(t)
 for fastener in p.get('fasteners',[]):
  add(fastener['id'],g.tube(1.45,.5,.16,fastener['center']),'#969f92','fastener',['back-photo'],note='Source-visible rear screw head only; concealed shaft/thread unknown. Native case hole retained.');moving.append(fastener['id'])
 (out/'geometry.bin').write_bytes(b''.join(buf));size=p['displayBounds'];groups=[{'id':'case-inspection','label':'Case inspection','parts':moving,'offsetMm':[65,0,30],'sourceIds':['manufacturer-cad','front-photo'],'notes':'Explicit display separation reveals reverse UNKNOWN. PCB, relays, ports, fork contacts and per-port anchors remain a single fixed assembly. Native case components preserve exact original relative transforms; actual removal sequence unverified.'}]
 meta={'schemaVersion':'1','id':id,'unit':'mm','binary':'geometry.bin','strideFloats':6,'parts':parts,'derivedParts':derived,'dimensions':dict(zip(['width','height','depth'],size),unit='mm'),'presentation':{'bodySizeMm':size,'inspectionGroups':groups},'connectorAnchors':p['anchors'],'referencePhotos':p['referencePhotos'],'textures':textures,'provenance':{'sources':p['sources'],'cadScope':p['cadScope'],'sourceLicense':'Manufacturer M5_Hardware CAD MIT retained separately. Original M5Stack/DELIXI photographs/drawings retain publisher copyright; no separate open photograph license established. Derived primitives under project license.'},'limitations':p['limitations']};meta['artifacts']={f.name:sha(f.read_bytes())for f in out.iterdir()if f.is_file()and f.name not in['model.json','model-plan.json']};write(out/'model.json',meta)
 return meta,{'schemaVersion':'1','id':id,'modelSha256':sha((out/'model.json').read_bytes()),'geometrySha256':meta['artifacts']['geometry.bin'],'status':'partial','nativeCadFidelity':cad,'omittedNativeParts':p['omittedNativeParts'],'extentScope':p['extentScope'],'knownLimits':p['limitations']}
def main():
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('id',choices=IDS+['all']);a.add_argument('--output',type=pathlib.Path,required=True);a.add_argument('--write-evidence',action='store_true');a=a.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  m,v=build(id,R/'web/platform/assets'/id,a.output/id)
  if a.write_evidence:write(R/'docs/platform/evidence'/id/'verification.json',v)
  print(id,m['artifacts']['geometry.bin'])
if __name__=='__main__':main()
