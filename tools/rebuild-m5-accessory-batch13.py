#!/usr/bin/env python3
"""Rebuild five HAT visual models from retained exact-SKU photographs/dimensions.
No network/CAD substitution/guest IO. Primitives are explicitly approximations.
"""
import argparse,hashlib,importlib.util,json,math,pathlib,shutil
import numpy as np
import trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1]
S=importlib.util.spec_from_file_location('primitive',R/'tools/rebuild-m5-stack-accessory-batch5.py');g=importlib.util.module_from_spec(S);S.loader.exec_module(g)
IDS=['m5stack-hat-dac2-u068b','m5stack-hat-8servos-u076b','m5stack-hat-yun-u070','m5stack-hat-servo-u075','m5stack-hat-vibrator-u159']
def sha(b):return hashlib.sha256(b).hexdigest()
def write(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def rounded(w,h,r=1.5,c=(0,0)):
 return [[c[0]+x+r*math.cos(a),c[1]+y+r*math.sin(a)]for x,y,start in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]for a in np.radians(np.linspace(start,start+90,9))]
def circle(x,y,r,n=32):return [[x+r*math.cos(a),y+r*math.sin(a)]for a in np.linspace(0,2*math.pi,n,endpoint=False)]
def face(outline,z,holes=(),back=False):
 # Require entire triangles inside the planar polygon, including actual holes.
 from shapely.geometry import Polygon
 from shapely.ops import triangulate
 polygon=Polygon(outline,holes);vertices=[]
 for triangle in triangulate(polygon):
  if polygon.covers(triangle):
   xyz=np.asarray([[x,y,z]for x,y in list(triangle.exterior.coords)[:3]],float)
   normal=np.cross(xyz[1]-xyz[0],xyz[2]-xyz[0])[2]
   if (normal>0)==back:xyz=xyz[::-1]
   vertices.extend(xyz)
 # Construct after orientation: cached Trimesh face_normals must match winding.
 return trimesh.Trimesh(vertices=vertices,faces=np.arange(len(vertices)).reshape(-1,3),process=False)

def build(id,src,out):
 import cv2
 p=json.loads((src/'model-plan.json').read_text());out.mkdir(parents=True,exist_ok=True)
 allowed=set(p['inputs'])|{'model-plan.json','model.json','geometry.bin'}|{t['file']for t in p['textures']}
 unexpected={f.name for f in out.iterdir()if f.is_file()}-allowed
 if unexpected:raise ValueError('Use an empty output directory; unexpected files: '+str(sorted(unexpected)))
 for f,h in p['inputs'].items():
  assert sha((src/f).read_bytes())==h,'Changed retained source '+f
  if src.resolve()!=out.resolve():shutil.copyfile(src/f,out/f)
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buf=[];off=0;derived=[];textures=[];shells=[];inspection=[]
 def add(name,m,color,role='mechanical',refs=None,note='',texture=None):
  nonlocal off
  v=m.vertices[m.faces].reshape(-1,3);n=np.repeat(m.face_normals,3,axis=0);a=np.concatenate([v,n],axis=1).astype('<f4');q={'name':name,'role':role,'color':color,'byteOffset':off,'vertexCount':len(v),'boundsMm':[v.min(0).tolist(),v.max(0).tolist()],'sourceIds':refs or ['front-photo','official-docs'],'basis':'image-measurement','notes':note or 'Exact-SKU photo/nominal drawing-constrained envelope. Visible dimensions approximate; no hidden fit/thread/standard part CAD asserted.'}
  if texture:q['texture']=texture
  parts.append(q);buf.append(a.tobytes());off+=a.nbytes
  if role=='shell':shells.append(name)
 def plate(name,outline,z,depth,color,holes=(),role='shell',note=''):
  derived.append({'id':name,'kind':'plate','role':role,'color':color,'geometry':{'shape':'polygon','outlineMm':outline,'holesMm':list(holes),'depthMm':depth,'centerMm':[0,0,z]},'sourceIds':['front-photo','official-docs'],'basis':'image-measurement','notes':note or 'Photo-constrained outline, independent nominal dimensions; wall thickness/hidden lip approximate.'})
  if role=='shell':shells.append(name)
 def board(outline,center,thick,color,holes=(),labelOffset=(0,0),labelSize=(12,2.7)):
  derived.append({'id':'pcb-main','kind':'pcb-placeholder','color':color,'geometry':{'shape':'polygon','outlineMm':outline,'holesMm':list(holes),'sizeMm':[2*np.max(np.abs(np.asarray(outline)[:,0])),2*np.max(np.abs(np.asarray(outline)[:,1])),thick],'centerMm':center,'labelSide':'back','labelSizeMm':list(labelSize),'labelOffsetMm':list(labelOffset)},'basis':'image-measurement','sourceIds':['front-photo','official-docs'],'notes':'Mechanical/photo appearance only; exact layer stack, populated 3D layout and hidden copper remain UNKNOWN. Placeholder dimensions constrained by case or visible substrate.'})
 def tx(t):
  im=np.array(Image.open(src/t['sourceFile']).convert('RGBA'));bounds=t['bounds'];xmin,ymin,xmax,ymax=bounds;n=768;ny=max(128,round(n*(ymax-ymin)/(xmax-xmin)))
  H=np.asarray(t['homography'],float) if 'homography'in t else cv2.getPerspectiveTransform(np.asarray(t['quad'],np.float32),np.asarray([[xmin,ymax],[xmax,ymax],[xmax,ymin],[xmin,ymin]],np.float32))
  M=np.array([[(n-1)/(xmax-xmin),0,-xmin*(n-1)/(xmax-xmin)],[0,-(ny-1)/(ymax-ymin),ymax*(ny-1)/(ymax-ymin)],[0,0,1]])@H
  a=cv2.warpPerspective(im,M,(n,ny),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));mask=Image.new('L',(n,ny),0);d=ImageDraw.Draw(mask);xy=lambda x,y:((x-xmin)/(xmax-xmin)*(n-1),(ymax-y)/(ymax-ymin)*(ny-1));d.polygon([xy(x,y)for x,y in t['outline']],fill=255)
  for hole in t.get('holes',[]):d.polygon([xy(xmin+xmax-x if t.get('back') else x,y)for x,y in hole],fill=0)
  for rect in t.get('excludeRects',[]):
   x1,y1,x2,y2=rect;d.rectangle([*xy(x1,y2),*xy(x2,y1)],fill=0)
  a[:,:,3]=np.minimum(a[:,:,3],np.asarray(mask));Image.fromarray(a).save(out/t['file'],lossless=True)
  m=face(t['outline'],t['z'],t.get('holes',[]),t.get('back',False));add(t['id'],m,'#ffffff',t.get('role','label'),[t['sourceId']],t['note'],{'file':t['file'],'projection':'xy','side':'back'if t.get('back')else'front','boundsMm':bounds,'mode':'decal'})
  textures.append({**t,'sourceSha256':sha((src/t['sourceFile']).read_bytes()),'homographyOriginalPixelsToPhysicalMm':H.tolist(),'outputPixels':[n,ny],'method':'Original manufacturer image; explicit planar crop, perspective map, physical face mask and exclusion masks. No generated imagery or whole-image scaling.'})
 def header(prefix,center,axis='y',n=8,pitch=2.54,length=5,width=.6):
  x,y,z=center;pol=[];metal=[]
  for k in range(n):
   u=(k-(n-1)/2)*pitch
   if axis=='y':pol.append(g.box([2.5,2.3,2.5],[x+u,y+1.15,z]));metal.append(g.box([width,length,width],[x+u,y-length/2,z]))
   else:pol.append(g.box([2.5,2.5,2.3],[x+u,y,z-1.15]));metal.append(g.box([width,width,length],[x+u,y,z+length/2]))
  add(prefix+'-polymer',g.merge(pol),'#222925','connector');add(prefix+'-pins',g.merge(metal),'#b7b7aa','connector',note='Photo-constrained 2.54mm lattice; 0.6mm square pins estimated. Not exact connector CAD. Local pin1 and mating depth unverified.')
 def case(w,h,d,windowTop=False):
  o=rounded(w,h,2);inside=rounded(w-2.4,h-2.4,1)
  # Side rails and rounded end strips; header end has a real opening.
  for sx in[-1,1]:add('case-rail-'+str(sx),g.box([1.2,h, d],[sx*(w/2-.6),0,d/2]),'#e5e9df','shell')
  if windowTop:
   for side in[-1,1]:add('case-terminal-side-'+str(side),g.box([2.0,1.2,d],[side*9.8,h/2-.6,d/2]),'#e5e9df','shell')
   for name,z,height in[('bottom',2.3,4.6),('top',12.6,2.2)]:add('case-terminal-'+name,g.box([17.6,1.2,height],[0,h/2-.6,z]),'#e5e9df','shell',note='Open terminal wall around actual +Y mouth, not a sealed block. Wall thickness/corner details approximate.')
  else:add('case-top-wall',g.box([w-2.4,1.2,d],[0,h/2-.6,d/2]),'#e5e9df','shell')
  low=p.get('backCoverMin',-h/2);back=rounded(w,h/2-low,2,(0,(h/2+low)/2))
  if sku=='U068-B':
   back=[[12,13],[10,15],[6.3,15],[6.3,12.8]]+[[5.2+1.1*math.cos(a),12.8+1.1*math.sin(a)]for a in np.linspace(0,-math.pi,15)][1:]+[[4.1,15],[-4.1,15],[-4.1,12.8]]+[[-5.2+1.1*math.cos(a),12.8+1.1*math.sin(a)]for a in np.linspace(0,-math.pi,15)][1:]+[[-6.3,15],[-10,15],[-12,13],[-12,low+1],[-11,low],[11,low],[12,low+1]]
  plate('case-back',back,.65,1.3,'#e5e9df',[circle(x,y,1.55)for x,y in p.get('screwCenters',[])],note='Source-visible fastener apertures pass through the back cover and paper; not flat screw photographs over solid plastic.')
  if not windowTop:plate('case-front',o,d-.65,1.3,'#e5e9df')
  else:plate('case-front',rounded(w-2.4,h-7,1,c=(0,-3.5)),d-.65,1.3,'#e5e9df')
  return o
 sku=p['sku'];anchors=p['anchors'];target=p['displayBounds']
 if sku in ['U068-B','U075','U159']:
  h=p['bodyHeight'];d=p['bodyDepth'];case(24,h,d,sku=='U068-B');board(rounded(21,h-3,1),[0,0,4.2],1.2,'#b02521'if sku=='U159'else'#1d5c42');header('hat-header',[0,-h/2+p.get('headerInset',0),4.2],length=p.get('headerLength',5)+p.get('headerInset',0))
  if sku=='U068-B':
   tubes=[g.tube(1.92,1.42,5,[x,12.5,7.9],'y',28)for x in [-5.94,-1.98,1.98,5.94]]
   tubes.extend([g.box([16.2,5.0,1.1],[0,12.5,z])for z in [5.4,10.4]])
   add('terminal-orange-housing',g.merge(tubes),'#e99541','connector',note='Four separate open terminal mouths oriented +Y. HT3.96-4P documented; visible envelope approximate, no hidden clamp geometry inferred.')
   add('terminal-contacts',g.merge([g.box([.65,2.6,.55],[x,11.5,7.9])for x in[-5.94,-1.98,1.98,5.94]]),'#b9ae84','connector')
  if sku=='U075':
   plate('servo-raised-case',rounded(11.5,21,1.6,(0,2)),16.65,5.9,'#e5e9df');add('servo-output-base',trimesh.creation.cylinder(radius=3.05,height=1.3,sections=40,transform=trimesh.transformations.translation_matrix([0,8.2,20.25])),'#123e54','mechanical');add('servo-spindle',trimesh.creation.cylinder(radius=1.7,height=1.1,sections=32,transform=trimesh.transformations.translation_matrix([0,8.2,21.45])),'#e2e8dd','mechanical',note='Source-visible small white spline/spindle in a static pose. Loose servo horns not installed; no PWM animation or force model.');add('servo-horn-tab',g.tube(1.65,.7,.75,[2.3,6.6,20.1]),'#123e54','mechanical')
  if sku=='U159':
   # Internal motor visible in exact bare-board source, all hidden package heights estimates.
   add('erm-motor-body',g.box([8.3,4.3,3.7],[-.8,3.4,7.2]),'#a9aaa2','mechanical',['board-photo'],note='Visible SMD motor package envelope from bare-board photo; 4x3mm core specification is not used as full motor package length. Hidden fit/location tolerance ~1mm.')
   m=trimesh.creation.cylinder(radius=.65,height=2.2,sections=20);m.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[0,1,0]));m.apply_translation([4.45,3.4,7.2]);add('erm-rotor-shaft',m,'#a5aaa3','mechanical',['board-photo']);add('erm-eccentric-weight',g.box([2.5,3,2.2],[6.1,3.9,7.2]),'#9b9d93','mechanical',['board-photo'],note='Source-visible asymmetrical weight approximated, no rotation/vibration behavior.')
  for t in p['textures']:tx(t)
  heads=[g.tube(1.55,.7,.42,[x,y,.22],segments=28)for x,y in p.get('screwCenters',[])]
  if heads:add('back-fastener-heads',g.merge(heads),'#aca16b'if sku=='U075'else'#9da39b','fastener',['back-photo'],note='Two visible hollow screw/thread insert mouths; concealed shaft/thread and screw standard not inferred.')
  inspection=shells+[t['id']for t in p['textures']if t.get('role','label')=='label']+(['back-fastener-heads']if heads else[])
 elif sku=='U076-B':
  outline=p['pcbOutline'];holes=[circle(x,y,1.5)for x,y in p['mountingHoles']];board(outline,[0,0,19.7],1.6,'#bf3022',holes,labelOffset=(0,0),labelSize=(7,2));tx(p['textures'][0])
  # Empty cradle state matches retained reference, not a cell fitted by guess.
  plate('battery-cradle-floor',rounded(17.6,41,1.2),17.8,1.2,'#202622',[rounded(9.0,19,1.0)],role='mechanical',note='Empty holder same-state reference has a real center window exposing PCB, not a solid black cell. Window/hidden plastic thickness estimated; no battery fitted.')
  for sx in[-1,1]:add('battery-cradle-wall-'+str(sx),g.box([1.1,41,17.6],[sx*8.25,0,8.8]),'#202622','mechanical',['side-photo'])
  # End curved hoops reach diameter18.2 in the independent drawing.
  for y in[-20.2,20.2]:
   add('battery-end-'+str(y),g.tube(9.1,7.7,2.8,[0,y,9.1],'y',40),'#202622','mechanical',['side-photo','dimensions'],note='Visible empty cradle end loop, drawing diameter18.2mm; latch/contact details simplified.')
   add('battery-contact-'+str(y),g.box([9.2,.35,4.0],[0,y,11.8]),'#b2b6ac','connector',['side-photo'])
  ports=[];pins=[]
  for side in[-1,1]:
   for ch in range(4):
    cy=(1.5-ch)*7.62
    for row in range(3):
     y=cy+(row-1)*2.54;ports.append(g.box([2.5,2.5,2.1],[side*10.3,y,17.85]));pins.append(g.box([.6,.6,5.3],[side*10.3,y,14.15]))
  add('servo-bank-polymer',g.merge(ports),'#202622','connector',['side-photo']);add('servo-bank-pins',g.merge(pins),'#b2b4a5','connector',['side-photo']);header('hat-header',[0,24.7,20.24],'z',length=5)
  add('power-switch-body',g.box([8,3.8,3.6],[0,-23.5,16.4]),'#9da59b','connector',['side-photo']);add('power-switch-slider',g.box([3.4,2.4,2.2],[1.4,-23.5,13.5]),'#202622','mechanical',['side-photo'],note='Visual switch only; no synthetic power interaction.')
  inspection=['battery-cradle-floor']+['battery-cradle-wall-'+str(s)for s in[-1,1]]+['battery-end-'+str(y)for y in[-20.2,20.2]]+['battery-contact-'+str(y)for y in[-20.2,20.2]]
 else:
  o=p['cloudOutline'];window=p['window'];holes=[window]+p['topHoles'];board(o,[0,0,.4],.8,'#25282a',labelSize=(22,4));plate('cloud-acrylic',o,2.5,3.4,'#d9dcba',holes,role='shell',note='Three-layer official design; light guide reconstructed with actual cloud/window outline, exact slots/optical diffusion unverified. Neutral unpowered appearance.');plate('cloud-top-pcb',o,4.6,.8,'#d2d5c8',holes,role='pcb',note='Top structural PCB photo appearance, not recolorable plastic; holes are geometric, populated layout unknown.')
  for t in p['textures']:tx(t)
  # Header lies inside the documented host opening, no host or cable attached.
  for i in range(8):add('yun-header-pin-'+str(i),g.box([5.0,.55,.55],[-25.2,-18.4+i*2.54,1.5]),'#b5b8b0','connector',['front-photo'],note='Eight exposed source-visible horizontal contacts inside the host opening; approximate local placement, no connected host.')
  add('ldr-sensor-envelope',trimesh.creation.cylinder(radius=2.1,height=.35,sections=32,transform=trimesh.transformations.translation_matrix([*p['ldrCenter'],4.1])),'#80776a','mechanical',['front-photo'],note='Known visible LDR disc under top aperture; serpentine appearance remains source photo, no illumination behavior.')
  # Two6x4mm magnets are documented, but hidden center coordinates are not inferred.
  inspection=['cloud-acrylic','cloud-top-pcb','cloud-top-photo','ldr-sensor-envelope']
 (out/'geometry.bin').write_bytes(b''.join(buf))
 groups=[{'id':'inspection-layer-separation','label':'HAT inspection','parts':inspection,'offsetMm':[45,0,-30]if sku=='U076-B'else[45,0,25],'sourceIds':['front-photo','back-photo'],'notes':'Explicit inspection layout reveals UNKNOWN on the actual reverse PCB. This is not a certified disassembly trajectory; soldered header/servo banks and connector anchors remain fixed with PCB. No complete hidden assembly inferred.'}]
 meta={'schemaVersion':'1','id':id,'unit':'mm','binary':'geometry.bin','strideFloats':6,'parts':parts,'derivedParts':derived,'dimensions':dict(zip(['width','height','depth'],target),unit='mm'),'presentation':{'bodySizeMm':target,'inspectionGroups':groups},'connectorAnchors':anchors,'referencePhotos':p['referencePhotos'],'textures':textures,'reviewViews':{'front':{'position':[0,0,260],'span':max(target)*1.23,'target':[0,0,target[2]/2]},'back':{'position':[0,0,-260],'span':max(target)*1.23,'target':[0,0,target[2]/2]},'oblique':{'position':[-100,-100,170],'span':max(target)*1.5,'target':[0,0,target[2]/2]}},'provenance':{'sources':p['sources'],'cadScope':p['cadScope'],'sourceLicense':'Generated geometric approximations under project license. Official photos copyright M5Stack; separate open photo license not established. No manufacturer CAD triangles used.'},'limitations':p['limitations']}
 meta['artifacts']={f.name:sha(f.read_bytes())for f in out.iterdir()if f.is_file()and f.name not in['model.json','model-plan.json']};write(out/'model.json',meta)
 return meta,{'schemaVersion':'1','id':id,'modelSha256':sha((out/'model.json').read_bytes()),'geometrySha256':meta['artifacts']['geometry.bin'],'status':'partial','nativeCadFidelity':'No exact SKU model in audited official fixed tree; all geometry is stated photo/drawing reconstruction. No substitute SKU or unlicensed standard CAD used.','extentScope':p['extentScope'],'knownLimits':p['limitations']}

def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('id',choices=IDS+['all']);ap.add_argument('--output',type=pathlib.Path,required=True);ap.add_argument('--write-evidence',action='store_true');a=ap.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  m,v=build(id,R/'web/platform/assets'/id,a.output/id)
  if a.write_evidence:write(R/'docs/platform/evidence'/id/'verification.json',v)
  print(id,m['artifacts']['geometry.bin'])
if __name__=='__main__':main()
