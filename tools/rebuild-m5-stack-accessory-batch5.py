#!/usr/bin/env python3
"""Offline rebuild of five source-backed For Stack accessory previews.

Requires numpy, trimesh, Pillow and opencv-python as in requirements-model.txt.
No network is used. Geometry comes only from the retained exact/related CAD or
explicit photo/drawing-constrained plans. Firmware IO is deliberately absent.
"""
import argparse,copy,hashlib,json,math,pathlib,shutil
import numpy as np
import trimesh
from PIL import Image,ImageDraw
ROOT=pathlib.Path(__file__).resolve().parents[1]
IDS=['m5stack-module-bus-m024','m5stack-module-extport-core2-m123','m5stack-module-proto-m001','m5stack-module-proto132-m032','m5stack-module-servo2-m014b']

def sha(b):return hashlib.sha256(b).hexdigest()
def write(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def box(size,center):
 m=trimesh.creation.box(extents=size);m.apply_translation(center);return m

def merge(meshes):return trimesh.util.concatenate(meshes)

def tube(ro,ri,length,center,axis='z',segments=32):
 vs=[];faces=[]
 for z in [-length/2,length/2]:
  for r in [ro,ri]:
   for i in range(segments):
    a=2*math.pi*i/segments;v=[r*math.cos(a),r*math.sin(a),z]
    if axis=='x':v=[v[2],v[0],v[1]]
    elif axis=='y':v=[v[0],v[2],-v[1]]
    vs.append(np.array(v)+center)
 for i in range(segments):
  j=(i+1)%segments
  for a,b,c,d in [(i,j,2*segments+j,2*segments+i),(segments+i,3*segments+i,3*segments+j,segments+j),(i,segments+i,segments+j,j),(2*segments+i,2*segments+j,3*segments+j,3*segments+i)]:faces.extend([[a,b,c],[a,c,d]])
 return trimesh.Trimesh(vertices=vs,faces=faces,process=False)

def frame(plan):
 h=plan['bodyHeightMm'];t=1.8;corners=[];allm=[];cuts=plan.get('wallWindows',{})
 for side in ['left','right','top','bottom']:
  windows=cuts.get(side,[]);ax=sorted(set([-24.,24.]+[v for w in windows for v in w[:2]]));zs=sorted(set([0.,h]+[v for w in windows for v in w[2:]]))
  for a,b in zip(ax,ax[1:]):
   for c,d in zip(zs,zs[1:]):
    if not(-24<=a<b<=24 and 0<=c<d<=h):continue
    if any(u<=(a+b)/2<=v and lo<=(c+d)/2<=hi for u,v,lo,hi in windows):continue
    k=(a+b)/2;z=(c+d)/2
    allm.append(box([t,b-a,d-c],[(-26.1 if side=='left' else 26.1),k,z]) if side in ['left','right'] else box([b-a,t,d-c],[k,(26.1 if side=='top' else -26.1),z]))
 # Four hollow quarter-round corners: drawing R3, estimated inner R1.2.
 for cx,cy,start in [(24,24,0),(-24,24,90),(-24,-24,180),(24,-24,270)]:
  pts=[]
  for z in [0,h]:
   for r in [3,1.2]:
    for a in np.linspace(start,start+90,13):pts.append([cx+r*math.cos(math.radians(a)),cy+r*math.sin(math.radians(a)),z])
  fs=[];n=13
  for i in range(n-1):
   for a,b,c,d in [(i,i+1,2*n+i+1,2*n+i),(n+i,3*n+i,3*n+i+1,n+i+1),(i,n+i,n+i+1,i+1),(2*n+i,2*n+i+1,3*n+i+1,3*n+i)]:fs.extend([[a,b,c],[a,c,d]])
  allm.append(trimesh.Trimesh(vertices=pts,faces=fs,process=False))
 return merge(allm)

def plane(outline,z):
 pts=np.array([[x,y,z] for x,y in outline]);center=pts.mean(axis=0);v=[]
 for a,b in zip(pts,np.roll(pts,-1,axis=0)):v.extend([center,a,b])
 return trimesh.Trimesh(vertices=np.array(v),faces=np.arange(len(v)).reshape(-1,3),process=False)

def front_texture(plan,source,out):
 import cv2
 p=plan['frontPhoto'];im=Image.open(source/p['file']).convert('RGBA');quad=np.asarray(p['perspectiveQuad'],np.float32);size=768
 H=cv2.getPerspectiveTransform(quad,np.asarray([[0,0],[size-1,0],[size-1,size-1],[0,size-1]],np.float32))
 a=cv2.warpPerspective(np.array(im),H,(size,size),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));mask=Image.new('L',(size,size),0);d=ImageDraw.Draw(mask)
 pix=lambda x,y:((x+25)/50*(size-1),(25-y)/50*(size-1))
 d.polygon([pix(x,y) for x,y in plan['pcbOutlineMm']],fill=255)
 for x,y,r in plan['mountingHoles']+plan['screwHoles']:
  u,v=pix(x,y);r=r/50*size;d.ellipse([u-r,v-r,u+r,v+r],fill=0)
 for xmin,ymin,xmax,ymax in p.get('excludeRectsMm',[]):
  u,v=pix(xmin,ymax);u2,v2=pix(xmax,ymin);d.rectangle([u,v,u2,v2],fill=0)
 for x,y,r in p.get('excludeCirclesMm',[]):
  u,v=pix(x,y);r=r/50*size;d.ellipse([u-r,v-r,u+r,v+r],fill=0)
 a[:,:,3]=np.minimum(a[:,:,3],np.asarray(mask));Image.fromarray(a).save(out/'pcb-front.webp',lossless=True)
 return {'sourceId':p['sourceId'],'sourceFile':p['file'],'file':'pcb-front.webp','sourceSha256':sha((source/p['file']).read_bytes()),'perspectiveQuad':p['perspectiveQuad'],'homographyOriginalPixelsToRectifiedPixels':H.tolist(),'outputPixels':[size,size],'physicalBoundsMm':[-25,-25,25,25],'exclusions':{'rectsMm':p.get('excludeRectsMm',[]),'circlesMm':p.get('excludeCirclesMm',[]),'mountingAndScrewHolesMm':plan['mountingHoles']+plan['screwHoles']},'method':'Original official photograph rectified with explicit board-plane corners; no generated text; raised header, fasteners and visible apertures masked before a separate coplanar photo face. Prototype pad holes are photographic appearance, not drilled geometry.'}

def build(id,source,out):
 plan=json.loads((source/'model-plan.json').read_text());out.mkdir(parents=True,exist_ok=True)
 for file,h in plan['retainedInputs'].items():
  if sha((source/file).read_bytes())!=h:raise ValueError('Retained input changed: '+file)
  if source.resolve()!=out.resolve():shutil.copyfile(source/file,out/file)
 if source.resolve()!=out.resolve():shutil.copyfile(source/'model-plan.json',out/'model-plan.json')
 parts=[];buffers=[];off=0;cadchecks=[]
 def add(name,m,color,role='pcb',basis='image-measurement',sourceIds=None,notes='',texture=None):
  nonlocal off
  vertices=m.vertices[m.faces].reshape(-1,3);normals=np.repeat(m.face_normals,3,axis=0);values=np.concatenate([vertices,normals],axis=1).astype('<f4');record={'name':name,'role':role,'color':color,'byteOffset':off,'vertexCount':len(values),'boundsMm':[vertices.min(0).tolist(),vertices.max(0).tolist()],'basis':basis,'sourceIds':sourceIds or ['front-photo','dimensions'],'notes':notes or 'Source-photo/drawing constrained geometry; exact hidden dimensions and manufacturing fit not verified.'}
  if texture:record['texture']=texture
  parts.append(record);buffers.append(values.tobytes());off+=values.nbytes
 if plan.get('nativeCad'):
  c=plan['nativeCad'];m=trimesh.load(source/c['file'],process=True);components=m.split(only_watertight=False);m=components[c['component']].copy();before=m.vertices.copy();M=np.array(c['matrixRows']);assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3)) and np.isclose(np.linalg.det(M[:3,:3]),1)
  m.apply_transform(M);add('frame-body',m,plan['frameColor'],'shell','cad-measurement',[c['sourceId']],c['notes']);err=np.abs(m.vertices-(before@M[:3,:3].T+M[:3,3])).max();cadchecks.append({'sourceId':c['sourceId'],'component':c['component'],'nativeComponentCount':len(components),'nativeBoundsMm':components[c['component']].bounds.tolist(),'matrixRows':c['matrixRows'],'units':'mm','scale':1,'rigidTransformMaxErrorMm':float(err),'preservedTriangles':len(m.faces),'scope':c['notes']})
 else:add('frame-body',frame(plan),plan['frameColor'],'shell',notes='Explicit R3/54mm drawing-constrained hollow frame and photo-constrained side windows. Exact SKU CAD unavailable; inner lip/wall/hidden geometry are estimates.')
 z=plan['pcbFrontZMm'];thick=plan['pcbThicknessMm'];derived=[{'id':'pcb-main','kind':'pcb-placeholder','geometry':{'sizeMm':[50,50,thick],'centerMm':[0,0,z-thick/2],'shape':'polygon','outlineMm':plan['pcbOutlineMm'],'holesMm':[[[x+r*math.cos(a),y+r*math.sin(a)] for a in np.linspace(0,2*math.pi,24,endpoint=False)]for x,y,r in plan['mountingHoles']+plan['screwHoles']],'labelSide':'back','labelSizeMm':[18,4],'labelOffsetMm':[0,0]},'color':plan['pcbColor'],'basis':'cad-measurement' if plan['sku']=='M123' else 'image-measurement','sourceIds':['official-pcb'] if plan['sku']=='M123' else ['front-photo','dimensions'],'notes':('Exact KiCad 50mm clipped-corner outline, 1.6mm thickness, and mounting-hole coordinates; populated 3D component heights remain unknown.' if plan['sku']=='M123' else 'Photo/drawing-constrained mechanical PCB envelope and mounting holes. Prototype pad perforations, hidden layers, solder details and populated component geometry are not reproduced; reverse remains UNKNOWN.') }]
 tx=front_texture(plan,source,out);add('pcb-front-photo',plane(plan['pcbOutlineMm'],z+.016),'#ffffff','pcb',sourceIds=['front-photo'],notes='Known exposed board/silkscreen appearance only. Masked separate connectors, screw heads and physical apertures.',texture={'file':'pcb-front.webp','projection':'xy','side':'front','boundsMm':[-25,-25,25,25],'mode':'decal'})
 # M-BUS: thirty physical pins, separate front/back polymer and metal; no logical anchor or GPIO binding.
 x=19.05;pitch=2.54;ys=[(i-7)*pitch for i in range(15)];base=[];contacts=[];female=[];rings=[]
 for xx in [x-1.27,x+1.27]:
  for yy in ys:
   base.append(box([2.45,2.45,2.2],[xx,yy,z+1.1]));contacts.append(box([.60,.60,plan['heightMm']-(z+2.2)],[xx,yy,(plan['heightMm']+z+2.2)/2]));female.append(tube(1.15,.46,4.4,[xx,yy,z-thick-2.2],segments=12));rings.append(tube(.52,.28,.30,[xx,yy,z-thick-4.25],segments=12))
 add('mbus-front-polymer',merge(base),'#202626',sourceIds=['front-photo','dimensions'],notes='Photo/drawing-constrained 2x15, 2.54mm pitch. Pin1/end ordering and gender-specific insertion fit not verified; no connected stack is rendered.')
 add('mbus-front-pins',merge(contacts),'#bdbda7',sourceIds=['front-photo','dimensions'],notes='Thirty visible pin envelopes, estimated 0.60mm square; exposed length constrained by overall drawing. Hidden plating/contacts are unknown.')
 add('mbus-back-socket',merge(female),'#202626',sourceIds=['back-photo','dimensions'],notes='Thirty hollow rear socket cells at the same 2.54mm lattice; hidden contact shape is approximate. Does not create extra host GPIO.')
 add('mbus-back-contacts',merge(rings),'#b6a16b',sourceIds=['back-photo','dimensions'])
 # Visible four screws; source specifies M2x5 only for M032. Hidden shaft otherwise remains unmodeled.
 heads=[]
 for x,y,r in plan['screwHoles']:
  heads.append(tube(1.5,.45,.55,[x,y,z+.32],segments=24))
  if plan['sku']=='M032':heads.append(tube(1.,.35,4.4,[x,y,z-2.2],segments=16))
 add('board-fasteners',merge(heads),'#b8b9b3',sourceIds=['front-photo','official-docs'],notes='Four photo-confirmed fastener heads. M032 nominal M2x5 source supports short shaft; other SKU hidden length/thread remain unknown.')
 anchors=[{'id':'mbus-front','type':'M-BUS-2x15','centerMm':[19.05,0,plan['heightMm']],'outwardNormal':[0,0,1],'basis':'image-measurement','sourceIds':['front-photo','dimensions'],'allowConnections':False,'notes':'Mating plane estimate; individual pin1 orientation and per-host pin map remain unverified.'},{'id':'mbus-back','type':'M-BUS-2x15','centerMm':[19.05,0,z-thick-4.4],'outwardNormal':[0,0,-1],'basis':'image-measurement','sourceIds':['back-photo','dimensions'],'allowConnections':False,'notes':'Rear socket-mouth envelope estimate; no universal Core-series stack acceptance.'}]
 if plan['sku']=='M123':
  for pid,c,rot,col in [('port-b',[8,27,3.8],[-math.pi/2,0,0],'#181b19'),('port-c',[-8,27,3.8],[-math.pi/2,0,0],'#237c98'),('port-d',[-27,8,3.8],[math.pi/2,-math.pi/2,0],'#859f26'),('port-e',[-27,-8,3.8],[math.pi/2,-math.pi/2,0],'#b6a236')]:
   derived.append({'id':pid,'kind':'connector-visual','connectorType':'HY2.0-4P','housingColor':col,'geometry':{'centerMm':c,'rotation':rot},'basis':'image-measurement','sourceIds':['front-photo','oblique-photo','official-pcb'],'allowConnections':False,'notes':'Photo-constrained mouth, keyed cavity and outward axis. KiCad fixes pad coordinates but not exact assembled connector cavity/pin1; no wire is shown.'})
   anchors.append({'id':pid,'type':'HY2.0-4P','centerMm':c,'rotation':rot,'basis':'image-measurement','sourceIds':['official-pcb','oblique-photo'],'allowConnections':False,'notes':'Per-port conductor map is in knowledge; local 3D pin ordering unverified.'})
  dip=[]
  for x,y in [(-11,8),(0,8),(-11,-5),(0,-5)]:dip.append(box([5.2,8.4,2.7],[x,y,z-thick-1.35]))
  add('four-switch-banks',merge(dip),'#e2cd22',sourceIds=['official-pcb','back-photo'],notes='Four exact KiCad reference positions, estimated visible 3-way package height; only one choice per bank is allowed electrically. Preview has no switch input.')
  jbase=box([13.0,3.5,2.5],[0,-22,3.8]);jpin=[box([.6,5.,.6],[(i-2)*2.54,-24.3,3.8]) for i in range(5)]
  add('five-pin-breakout-polymer',jbase,'#282c27',sourceIds=['official-pcb','oblique-photo']);add('five-pin-breakout-contacts',merge(jpin),'#b5b6a5',sourceIds=['official-pcb','oblique-photo']);anchors.append({'id':'header-5p','type':'2.54mm-1x5','centerMm':[0,-26.8,3.8],'outwardNormal':[0,-1,0],'allowConnections':False,'basis':'image-measurement','sourceIds':['official-pcb','oblique-photo'],'notes':'Unverified assembled insertion orientation; legacy host pins are not remapped here.'})
 if plan['sku']=='M024':anchors.append({'id':'optional-side-breakout','type':'2.54mm-2x15-90deg','centerMm':[-27,0,3.3],'outwardNormal':[-1,0,0],'allowConnections':False,'basis':'image-measurement','sourceIds':['official-docs','back-photo'],'notes':'Supplied loose 90-degree header is uninstalled; grating must be cut and pins soldered by user. No installed connector or cable is fabricated.'})
 if plan['sku']=='M032':
  for pid,center,typ in [('proto-front-terminal-zone',[0,-27,5.5],'HT3.96-footprints-unpopulated'),('proto-grove-zone',[-27,4,5.5],'HY2.0-4P-footprint-unpopulated'),('proto-dc-zone',[27,0,5.5],'DC-jack-footprint-unpopulated')]:anchors.append({'id':pid,'type':typ,'centerMm':center,'allowConnections':False,'basis':'image-measurement','sourceIds':['official-docs','oblique-photo'],'notes':'Unpopulated prototype cutout/footprint zone. Included loose terminals/Grove/DC jack are not automatically soldered or wired.'})
 if plan['sku']=='M014-B':
  # Two recessed 8x3 output connector envelopes, direct from source views; hidden bends are not reconstructed.
  blacks=[];gold=[]
  for bank in [0,1]:
   for ch in range(8):
    for row in range(3):
     v=(ch-3.5)*2.54
     if bank==0:c=[-25.3,-8.5+v,3.0+row*2.54];axis='x'
     else:c=[5.5+v,-25.3,3.0+row*2.54];axis='y'
     blacks.append(tube(1.12,.45,2.8,c,axis,12));gold.append(tube(.48,.22,.35,[c[0]-(1.1 if bank==0 else 0),c[1]-(1.1 if bank==1 else 0),c[2]],axis,12))
  add('servo-socket-housings',merge(blacks),'#171d1a',sourceIds=['back-photo','oblique-photo'],notes='Two source-visible 8x3 connector banks; 2.54mm lattice and package envelopes inferred from photo. Exact male/female mating and hidden bent contacts remain unknown; no servo is attached.')
  add('servo-socket-contacts',merge(gold),'#b1a46e',sourceIds=['back-photo','oblique-photo'])
  xt=[]
  for yy in [10.4,17.6]:xt.append(tube(3.8,2.0,11.4,[-21.0,yy,7.0],'x',32))
  xt += [box([11.4,14.8,1.2],[-21,14,3.3]),box([11.4,14.8,1.2],[-21,14,10.7])]
  add('xt60-photo-envelope',merge(xt),'#eab51e',sourceIds=['back-photo','oblique-photo'],notes='XT60 yellow twin-cavity envelope reconstructed from this SKU photos; no generic USB/Grove substitution. Hidden latch/terminal dimensions and polarity orientation are unverified.')
  caps=[trimesh.creation.cylinder(radius=3.2,height=5,sections=32,transform=trimesh.transformations.translation_matrix([xx,-8,8.3])) for xx in [-2,6]]
  add('two-capacitor-envelopes',merge(caps),'#b5bc93',sourceIds=['back-photo'],notes='Two visible capacitor body envelopes; electrical value, exact mounting height and hidden leads not reconstructed.')
  for pid,center,normal,typ in [('servo-bank-0',[-26.7,-8.5,5.5],[-1,0,0],'2.54mm-8x3-servo'),('servo-bank-1',[5.5,-26.7,5.5],[0,-1,0],'2.54mm-8x3-servo'),('xt60',[-26.7,14,7],[-1,0,0],'XT60')]:anchors.append({'id':pid,'type':typ,'centerMm':center,'outwardNormal':normal,'allowConnections':False,'basis':'image-measurement','sourceIds':['back-photo','oblique-photo'],'notes':'Socket lip estimate. Channel/power pin1 and exact mating fit not verified; no connected plug.'})
  switches=merge([box([8.4,3.6,2.4],[-6,22,7]),box([7.6,3,2.4],[-7,13,7])]);add('address-and-power-switch-envelopes',switches,'#202520',sourceIds=['back-photo','official-docs'],notes='Visible address/power controls are visual envelopes only. Three address bits and ALLCALL are facts, not interactive simulated registers.')
 (out/'geometry.bin').write_bytes(b''.join(buffers))
 groups=[{'id':'case-separation','label':'Frame inspection','parts':['frame-body'],'offsetMm':[0,0,-22],'sourceIds':['dimensions','front-photo'],'notes':'Viewing separation along thickness only; board, headers, contacts and port anchors remain one rigid PCB assembly. Hidden removal sequence and snap fit are not certified.'}]
 meta={'schemaVersion':'1','id':id,'unit':'mm','binary':'geometry.bin','strideFloats':6,'parts':parts,'derivedParts':derived,'dimensions':{'width':plan['specWidthMm'],'height':plan['specWidthMm'],'depth':plan['heightMm'],'unit':'mm'},'presentation':{'bodySizeMm':[54,54,plan['heightMm']],'inspectionGroups':groups},'connectorAnchors':anchors,'referencePhotos':plan['referencePhotos'],'textures':[tx],'reviewViews':{'front':{'position':[0,0,260],'span':64,'target':[0,0,z]},'back':{'position':[0,0,-260],'span':64,'target':[0,0,5]},'oblique':{'position':[-100,-100,170],'span':76,'target':[0,0,6]}},'sourceTransform':{'nativeCad':plan.get('nativeCad'),'scale':1,'note':'Only declared rigid transforms; derived components are independently source-constrained approximations, not homogeneous scaling.'},'provenance':{'sources':plan['sources'],'repository':'https://github.com/m5stack/M5_Hardware','commit':plan['officialHardwareCommit'],'cadScope':plan['cadScope'],'sourceLicense':plan['sourceLicense'],'photoRights':'Official M5Stack photographs. Separate photo redistribution license not established; used as reference/texture, not relicensed under project MIT.'},'limitations':plan['limitations']}
 meta['artifacts']={f.name:sha(f.read_bytes())for f in out.iterdir()if f.is_file() and f.name not in ['model.json','model-plan.json']}
 write(out/'model.json',meta)
 checks={'schemaVersion':'1','productId':id,'modelSha256':sha((out/'model.json').read_bytes()),'geometrySha256':sha((out/'geometry.bin').read_bytes()),'sourceFidelity':cadchecks,'status':'partial','completeAssemblyBounds':'See assembly-check.json from actual Three.js loader; exporter native mesh extents are not total product extents.','photoComparison':'pending same-view renderer overlay; original references and exact homography retained','unknownPcb':'Mechanical outline/photos only; populated 3D layout and prototype drill geometry incomplete. UNKNOWN remains on reverse.','limitations':plan['limitations']}
 return meta,checks

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('id',choices=IDS+['all']);p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--write-evidence',action='store_true');a=p.parse_args();ids=IDS if a.id=='all' else [a.id]
 for id in ids:
  source=ROOT/'web/platform/assets'/id;out=a.output/id;meta,checks=build(id,source,out)
  if a.write_evidence:write(ROOT/'docs/platform/evidence'/id/'verification.json',checks)
  print(id,sha((out/'geometry.bin').read_bytes()),len(meta['parts']))
if __name__=='__main__':main()
