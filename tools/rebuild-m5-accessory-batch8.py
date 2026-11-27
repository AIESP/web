#!/usr/bin/env python3
"""Offline rebuild of exact-SKU For Stack base/kit visual previews.

Uses retained inputs and explicit plans only; no network, guest IO or implicit
host pin mappings. Reuses geometric primitives from the retained batch5 tool.
"""
import argparse,hashlib,importlib.util,json,math,pathlib,shutil
import numpy as np
import trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1]
S=importlib.util.spec_from_file_location('stack_primitives',R/'tools/rebuild-m5-stack-accessory-batch5.py');g=importlib.util.module_from_spec(S);S.loader.exec_module(g)
IDS=['m5stack-base-m5go-bottom3-a014d','m5stack-base-din-m132','m5stack-base-plc-k011b-v11','m5stack-base-x-k037','m5stack-llm-kit-k144']
def digest(b):return hashlib.sha256(b).hexdigest()
def write(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def rectangle_frame(w,h,depth,center,axis='z',wall=.65):
 a=[]
 for sx in [-1,1]:a.append(g.box([wall,h,depth],[sx*(w-wall)/2,0,0]))
 for sy in [-1,1]:a.append(g.box([w-2*wall,wall,depth],[0,sy*(h-wall)/2,0]))
 m=g.merge(a)
 if axis=='y':m.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]))
 if axis=='x':m.vertices=m.vertices[:,[2,0,1]]
 m.apply_translation(center);return m

def texture(plan,board,source,out):
 import cv2
 fp=board['photo'];im=np.array(Image.open(source/fp['file']).convert('RGBA'));n=768;H=cv2.getPerspectiveTransform(np.asarray(fp['quad'],np.float32),np.asarray([[0,0],[n-1,0],[n-1,n-1],[0,n-1]],np.float32));data=cv2.warpPerspective(im,H,(n,n),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));mask=Image.new('L',(n,n),0);d=ImageDraw.Draw(mask);xy=lambda x,y:((x+25)/50*(n-1),(25-y)/50*(n-1));d.polygon([xy(x,y)for x,y in plan['outline']],fill=255)
 for x,y,r in plan['holes']+plan['screws']:
  a,b=xy(x,y);r=r/50*n;d.ellipse([a-r,b-r,a+r,b+r],fill=0)
 for x1,y1,x2,y2 in fp.get('exclude',[]):d.rectangle([*xy(x1,y2),*xy(x2,y1)],fill=0)
 data[:,:,3]=np.minimum(data[:,:,3],np.array(mask));file=board['id']+'-front.webp';Image.fromarray(data).save(out/file,lossless=True)
 return {'file':file,'sourceId':fp['sourceId'],'sourceFile':fp['file'],'sourceSha256':digest((source/fp['file']).read_bytes()),'perspectiveQuad':fp['quad'],'homography':H.tolist(),'physicalBoundsMm':[-25,-25,25,25],'exclusionsMm':fp.get('exclude',[]),'note':'Exact source photograph, explicit board-plane crop/rectification. Raised header, fasteners and optional cell window excluded. Not populated PCB CAD or optical fit.'}

def build(id,source,out):
 p=json.loads((source/'model-plan.json').read_text());out.mkdir(parents=True,exist_ok=True)
 for f,h in p['inputs'].items():
  assert digest((source/f).read_bytes())==h,'Modified input '+f
  if source.resolve()!=out.resolve():shutil.copyfile(source/f,out/f)
 if source.resolve()!=out.resolve():shutil.copyfile(source/'model-plan.json',out/'model-plan.json')
 parts=[];buf=[];offset=0;derived=[];textures=[];anchors=[];shells=[];cad=[]
 def add(name,m,color,role='pcb',refs=None,note='',material=None,tex=None):
  nonlocal offset
  v=m.vertices[m.faces].reshape(-1,3);n=np.repeat(m.face_normals,3,axis=0);data=np.concatenate([v,n],axis=1).astype('<f4');part={'name':name,'role':role,'color':color,'byteOffset':offset,'vertexCount':len(v),'boundsMm':[v.min(0).tolist(),v.max(0).tolist()],'sourceIds':refs or ['front-photo','official-docs'],'basis':'image-measurement','notes':note or 'Source-constrained visible envelope; hidden fit/contact geometry unverified.'}
  if material:part['material']=material
  if tex:part['texture']=tex
  parts.append(part);buf.append(data.tobytes());offset+=data.nbytes
  if role=='shell':shells.append(name)
 for c in p.get('cadParts',[]):
  m=trimesh.load(source/c['file'],process=True);cs=m.split(only_watertight=False);m=cs[c['index']].copy();M=np.array(c['matrix']);assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3)) and np.isclose(np.linalg.det(M[:3,:3]),1);m.apply_transform(M);add(c['name'],m,c['color'],c['role'],['manufacturer-cad'],c['note'],c.get('material'));
  if c.get('inspectionWithShell') and c['role']!='shell':shells.append(c['name'])
  cad.append({'sourceId':'manufacturer-cad','component':c['index'],'sourceComponents':len(cs),'faces':len(m.faces),'sourceBoundsMm':cs[c['index']].bounds.tolist(),'matrix':c['matrix'],'scale':1,'exportFloat32MaxErrorMm':float(np.abs(m.vertices.astype(np.float32)-m.vertices).max()),'scope':c['note']})
 for frame in p.get('frames',[]):
  m=g.frame({'bodyHeightMm':frame['height'],'wallWindows':frame.get('windows',{})});m.apply_translation([frame.get('x',0),0,0]);add(frame['id'],m,frame['color'],'shell',['front-photo','side-photo','dimensions'],frame['note'])
 if p.get('floor'):
  derived.append({'id':'base-floor','kind':'plate','role':'shell','color':p['floor']['color'],'geometry':{'shape':'polygon','outlineMm':p['outline'],'holesMm':[],'depthMm':1.4,'centerMm':[0,0,.7]},'sourceIds':['back-photo'],'basis':'image-measurement','notes':'Visible lower case floor envelope; LEGO/keyhole details remain incomplete.'});shells.append('base-floor')
 for b in p['boards']:
  x,z=b['x'],b['z'];holes=[[[u+r*math.cos(a),v+r*math.sin(a)]for a in np.linspace(0,2*math.pi,24,endpoint=False)]for u,v,r in p['holes']+p['screws']]
  if b.get('cellWindow'):holes.append([[-12.7,-17.8],[12.7,-17.8],[12.7,17.8],[-12.7,17.8]])
  geometry={'sizeMm':[50,50,1.6],'centerMm':[x,0,z-.8],'shape':'polygon','outlineMm':p['outline'],'holesMm':holes,'labelSide':'back','labelSizeMm':[8,2] if b.get('cellWindow') else [18,4],'labelOffsetMm':[-18,0] if b.get('cellWindow') else [0,0]}
  derived.append({'id':b['id'],'kind':'pcb-placeholder','geometry':geometry,'color':b['color'],'sourceIds':[b['photo']['sourceId'],'official-docs'],'basis':'image-measurement','notes':'Known photo appearance and nominal mechanical board; populated 3D layout, internal traces and hidden battery placement remain UNKNOWN.'})
  t=texture(p,b,source,out);textures.append(t);m=g.plane(p['outline'],z+.016);m.apply_translation([x,0,0]);add(b['id']+'-photo',m,'#ffffff','pcb',[b['photo']['sourceId']],'Photograph only on matching board plane; no outside white margin or shell projection.',tex={'file':t['file'],'projection':'xy','side':'front','boundsMm':[x-25,-25,x+25,25],'mode':'decal'})
  base=[];metal=[];rear=[]
  for xx in [17.78,20.32]:
   for i in range(15):
    yy=(i-7)*2.54;base.append(g.box([2.4,2.4,2.2],[x+xx,yy,z+1.1]));metal.append(g.box([.6,.6,b['pinTop']-z-2.2],[x+xx,yy,(b['pinTop']+z+2.2)/2]));rear.append(g.tube(1.12,.46,4.4,[x+xx,yy,z-3.8],segments=12))
  add(b['id']+'-mbus-polymer',g.merge(base),'#222724');add(b['id']+'-mbus-pins',g.merge(metal),'#b5b6a5',material={'metalness':.65,'roughness':.35});add(b['id']+'-mbus-sockets',g.merge(rear),'#202621');heads=[g.tube(1.5,.5,.55,[x+u,v,z+.32],segments=24)for u,v,r in p['screws']];add(b['id']+'-fasteners',g.merge(heads),'#b4b8b3',refs=[b['photo']['sourceId']],material={'metalness':.65,'roughness':.3})
  anchors.extend([{'id':b['id']+'-mbus-front','type':'M-BUS-2x15','centerMm':[x+19.05,0,b['pinTop']],'normal':[0,0,1],'sourceIds':[b['photo']['sourceId']],'allowConnections':False,'notes':'Physical pin1/local order and per-host rails are not inferred from 2x15 shape.'},{'id':b['id']+'-mbus-back','type':'M-BUS-2x15','centerMm':[x+19.05,0,z-6],'normal':[0,0,-1],'sourceIds':['back-photo'],'allowConnections':False,'notes':'Rear mouth envelope estimated; no connected stack.'}])
 if p.get('battery'):
  b=p['battery'];add('battery-cell',g.box(b['size'],b['center']),'#b5b8b5',refs=['front-photo'],note='Source-visible battery envelope recessed inside the PCB aperture. Thickness/hidden foil are estimated; no battery placement inferred for other bases.')
  import cv2
  fp=np.array(Image.open(source/'reference-front-photo.jpg').convert('RGB'));H=cv2.getPerspectiveTransform(np.array(b['photoQuad'],np.float32),np.array([[0,0],[479,0],[479,671],[0,671]],np.float32));im=cv2.warpPerspective(fp,H,(480,672));Image.fromarray(im).save(out/'battery-label.webp',lossless=True);m=g.plane([[-12.3,-17.3],[12.3,-17.3],[12.3,17.3],[-12.3,17.3]],b['center'][2]+b['size'][2]/2+.01);add('battery-label',m,'#ffffff','label',['front-photo'],'Cell label/tape only, original source crop; not shell tint.',tex={'file':'battery-label.webp','projection':'xy','side':'front','boundsMm':[-12.3,-17.3,12.3,17.3],'mode':'decal'});textures.append({'file':'battery-label.webp','sourceId':'front-photo','sourceFile':'reference-front-photo.jpg','perspectiveQuad':b['photoQuad'],'homography':H.tolist(),'note':'Independent raised/recessed cell face crop; no board/background projection.'})
 for a in p.get('grove',[]):
  derived.append({'id':a['id'],'kind':'connector-visual','connectorType':'HY2.0-4P','housingColor':a['color'],'geometry':{'centerMm':a['center'],'rotation':a['rotation']},'basis':'image-measurement','sourceIds':['side-photo','official-docs'],'allowConnections':False,'notes':'Individual source-photo mouth/outward axis; local pin1 and exact hidden insertion depth unverified.'});anchors.append({'id':a['id'],'type':'HY2.0-4P','centerMm':a['center'],'rotation':a['rotation'],'allowConnections':False,'sourceIds':['side-photo','official-docs']})
 for a in p.get('ports',[]):
  c=a['center'];axis=a['axis'];w,h,dep=a['size'];m=rectangle_frame(w,h,dep,c,axis,wall=a.get('wall',.8));add(a['id']+'-housing',m,a['color'],refs=['side-photo'],note=a['note']);anchors.append({'id':a['id'],'type':a['type'],'centerMm':c,'axis':axis,'sourceIds':['side-photo','official-docs'],'allowConnections':False,'notes':a['note']})
  if a['type'] in ['RJ12','RJ45']:
   lines=[];count=6 if a['type']=='RJ12' else 8
   for k in range(count):
    x=(k-(count-1)/2)*.9
    lines.append(g.box([.35,dep*.75,.45],[c[0]+x,c[1],c[2]-h*.25]) if axis=='y' else g.box([dep*.75,.35,.45],[c[0],c[1]+x,c[2]-h*.25]))
   add(a['id']+'-contacts',g.merge(lines),'#a7a16f',refs=['side-photo'])
  if a['type'].startswith('DC'):
   # Actual barrel aperture remains separate from plastic square enclosure.
   m=g.tube(a.get('outerRadius',3.9),a.get('innerRadius',2.75),dep,c,axis,32);add(a['id']+'-barrel',m,'#969e97',refs=['side-photo'],material={'metalness':.65,'roughness':.35})
  if a['type']=='USB-C':
   pos=list(c);pos[2]-=.2;add(a['id']+'-tongue',g.box([5.5,2.6,.55]if axis=='y' else [2.6,5.5,.55],pos),'#3a4240',refs=['side-photo'])
 anchors.extend(p.get('unpopulatedAnchors',[]))
 if p.get('switch'):
  a=p['switch'];add('power-switch',g.box(a['size'],a['center']),'#b53c39',refs=['side-photo'],note='Visible switch envelope only; no fake power/GPIO action.')
 (out/'geometry.bin').write_bytes(b''.join(buf));groups=[{'id':'shell-view-separation','label':'Case inspection','parts':shells,'offsetMm':[-65,0,-35],'sourceIds':['manufacturer-cad','front-photo'],'notes':'Inspection layout separates the case in thickness and laterally to expose the reverse UNKNOWN surface of closed bases. PCB, headers and per-port anchors stay together; not a verified disassembly trajectory.'}]
 meta={'schemaVersion':'1','id':id,'unit':'mm','binary':'geometry.bin','strideFloats':6,'parts':parts,'derivedParts':derived,'dimensions':{'width':p['displayBounds'][0],'height':p['displayBounds'][1],'depth':p['displayBounds'][2],'unit':'mm'},'presentation':{'bodySizeMm':p['displayBounds'],'inspectionGroups':groups},'connectorAnchors':anchors,'referencePhotos':p['referencePhotos'],'textures':textures,'sourceTransform':{'scale':1,'cadParts':p.get('cadParts',[]),'notes':p['cadScope']},'provenance':{'repository':'https://github.com/m5stack/M5_Hardware','commit':p['commit'],'sources':p['sources'],'sourceLicense':'Retained manufacturer CAD MIT; generated geometry separately documented. Photographs copyright M5Stack, no separate open photo license established.','cadScope':p['cadScope']},'limitations':p['limitations']}
 meta['artifacts']={f.name:digest(f.read_bytes())for f in out.iterdir()if f.is_file() and f.name not in ['model.json','model-plan.json']};write(out/'model.json',meta);return meta,{'schemaVersion':'1','id':id,'modelSha256':digest((out/'model.json').read_bytes()),'geometrySha256':meta['artifacts']['geometry.bin'],'nativeCadFidelity':cad,'status':'partial','knownLimits':p['limitations'],'completeEnvelope':'Actual Three assembly receipt is separate; native CAD extent alone is not total product size.'}

def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('id',choices=IDS+['all']);ap.add_argument('--output',type=pathlib.Path,required=True);ap.add_argument('--write-evidence',action='store_true');a=ap.parse_args()
 for id in IDS if a.id=='all' else[a.id]:
  m,v=build(id,R/'web/platform/assets'/id,a.output/id)
  if a.write_evidence:write(R/'docs/platform/evidence'/id/'verification.json',v)
  print(id,m['artifacts']['geometry.bin'])
if __name__=='__main__':main()
