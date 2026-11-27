#!/usr/bin/env python3
"""Offline native-CAD plus photograph rebuild for five exact functional accessory SKUs.
Keeps assembled CAD triangles/rigid transforms; not a relay/ESP32 guest simulator.
"""
import argparse,hashlib,importlib.util,json,math,pathlib,shutil
import numpy as np
import trimesh
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parents[1];S=importlib.util.spec_from_file_location('primitives',R/'tools/rebuild-m5-stack-accessory-batch5.py');g=importlib.util.module_from_spec(S);S.loader.exec_module(g)
IDS=['m5stack-led-strip-a093d','m5stack-unit-laser-rx-u065','m5stack-unit-hall-u084','m5stack-unit-gps-sma-u190','m5stack-unit-key-u144']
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

def strip_layout():
 """Chosen inspection pose, not a measured factory coil radius."""
 a=25.;b=3.6/(2*math.pi)
 def integral(t):
  r=a+b*t
  return .5/b*(r*math.sqrt(r*r+b*b)+b*b*math.asinh(r/b)-a*math.sqrt(a*a+b*b)-b*b*math.asinh(a/b))
 lo,hi=0.,200.
 for _ in range(70):
  mid=(lo+hi)/2
  if integral(mid)<4950:lo=mid
  else:hi=mid
 end=(lo+hi)/2;r=a+b*end;finish=np.array([r*math.cos(end),r*math.sin(end),5.]);tangent=np.array([b*math.cos(end)-r*math.sin(end),b*math.sin(end)+r*math.cos(end),0]);tangent/=np.linalg.norm(tangent);side=np.array([-tangent[1],tangent[0],0]);flatstart=finish+tangent*math.sqrt(30**2-15**2)+np.array([0,0,15])
 def frame(s):
  if s<4950:
   length=s;lo,hi=0.,end
   for _ in range(40):
    mid=(lo+hi)/2
    if integral(mid)<length:lo=mid
    else:hi=mid
   theta=(lo+hi)/2;r=a+b*theta;point=np.array([r*math.cos(theta),r*math.sin(theta),5.]);t=np.array([b*math.cos(theta)-r*math.sin(theta),b*math.sin(theta)+r*math.cos(theta),0]);t/=np.linalg.norm(t);w=np.array([0.,0,1]);return point,t,w,np.cross(t,w)
  if s<4980:
   u=(s-4950)/30;delta=tangent*math.sqrt(30**2-15**2)+np.array([0,0,15]);t=delta/30;w0=np.array([0.,0,1])-t*t[2];w0/=np.linalg.norm(w0);w=w0*math.cos(u*math.pi/2)+side*math.sin(u*math.pi/2);w/=np.linalg.norm(w);return finish+delta*u,t,w,np.cross(t,w)
  return flatstart+tangent*(s-4980),tangent,side,np.array([0.,0,1])
 originalFrame=frame;tip=flatstart+tangent*20;yaw=-math.pi/4-math.atan2(tip[1],tip[0]);Q=np.array([[math.cos(yaw),-math.sin(yaw),0],[math.sin(yaw),math.cos(yaw),0],[0,0,1]])
 def viewFrame(distance):return tuple(Q@v for v in originalFrame(distance))
 return viewFrame,{'layoutYawRadians':yaw,'kind':'compact-inspection-pose','coreLengthMm':5000,'segmentsLengthMm':[4950,30,20],'ledCount':300,'averagePitchMm':5000/300,'pcbWidthMm':10,'initialPoseRadiusMm':25,'poseRadialPitchMm':3.6,'finalPoseAngleRadians':end,'analyticalSpiralLengthMm':integral(end),'finalFlatEndLengthMm':20,'notes':'Radius/pitch/lift are chosen viewing-layout parameters, not official coil dimensions or certified bend radii. Entire5m and300LEDs retained; no trimming or1m substitution.'}

def ribbon(frame,start,stop,width,low,high,step=1.):
 distances=sorted(set([float(s)for s in np.arange(start,stop,step)]+[start,stop]+[s for s in[4950,4980]if start<s<stop]));vs=[]
 for s in distances:
  c,t,w,n=frame(s)
  for dw,dn in[(-width/2,low),(width/2,low),(width/2,high),(-width/2,high)]:vs.append(c+w*dw+n*dn)
 fs=[]
 for i in range(len(distances)-1):
  for k in range(4):
   j=(k+1)%4;x=4*i+k;y=4*i+j;z=4*(i+1)+j;v=4*(i+1)+k;fs.extend([[x,y,z],[x,z,v]])
 fs.extend([[0,2,1],[0,3,2]]);q=4*(len(distances)-1);fs.extend([[q,q+1,q+2],[q,q+2,q+3]])
 m=trimesh.Trimesh(vertices=vs,faces=fs,process=False);return m

def keycap(cx,cy):
 # Photo-constrained hollow tactile keycap, no unverified vendor MX CAD.
 n=20;v=[];faces=[]
 for z,w in[(15.3,19.5),(24.3,17),(15.3,17.1),(23.25,14.6)]:
  for x,y in[(-w/2,-w/2),(w/2,-w/2),(w/2,w/2),(-w/2,w/2)]:v.append([cx+x,cy+y,z])
 for i in range(4):
  j=(i+1)%4
  for a,b,c,d in[(i,j,j+4,i+4),(i+8,i+12,j+12,j+8),(i,i+8,j+8,j)]:faces.extend([[a,b,c],[a,c,d]])
 # Independent concave outer top grid, roughly0.7mm depression from reference profile.
 offset=len(v)
 for y in np.linspace(-8.5,8.5,n+1):
  for x in np.linspace(-8.5,8.5,n+1):v.append([cx+x,cy+y,24.3-.7*(1-(x/8.5)**2)*(1-(y/8.5)**2)])
 for j in range(n):
  for i in range(n):
   a=offset+j*(n+1)+i;b=a+1;c=b+n+1;d=a+n+1;faces.extend([[a,b,c],[a,c,d]])
 faces.extend([[12,14,13],[12,15,14]])
 return trimesh.Trimesh(vertices=v,faces=faces,process=False)

def build(id,src,out):
 import cv2
 p=json.loads((src/'model-plan.json').read_text());out.mkdir(parents=True,exist_ok=True);allowed=set(p['inputs'])|{'model-plan.json','model.json','geometry.bin'}|{t['file']for t in p['textures']}|({'led-face.webp','fpc-end.webp'}if p['sku']=='A093-D'else set());extra={f.name for f in out.iterdir()if f.is_file()}-allowed
 if extra:raise ValueError('Use empty output, unexpected '+str(sorted(extra)))
 for f,h in p['inputs'].items():
  assert sha((src/f).read_bytes())==h,'Changed retained input '+f
  if src.resolve()!=out.resolve():shutil.copyfile(src/f,out/f)
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buf=[];offset=0;derived=[];textures=[];moving=[];cad=[];pose=None;stripInfo=None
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
   m=cs[c['index']].copy();before=m.vertices.copy();M=np.asarray(c['matrix']);assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3))and np.isclose(np.linalg.det(M[:3,:3]),1);m.apply_transform(M);add(c['id'],m,c['color'],'shell',['manufacturer-cad'],c['note'],'cad-measurement');moving.append(c['id']);cad.append({'sourceComponent':c['index'],'sourceComponents':len(cs),'sourceBoundsMm':cs[c['index']].bounds.tolist(),'matrixRows':M.tolist(),'scale':1,'preservedTriangles':len(m.faces),'rigidTransformMaxErrorMm':float(np.abs(m.vertices-(before@M[:3,:3].T+M[:3,3])).max()),'float32ExportMaxErrorMm':float(np.abs(m.vertices.astype(np.float32)-m.vertices).max())})
 for b in p['boards']:
  derived.append({'id':b['id'],'kind':'pcb-placeholder','color':b['color'],'geometry':{'sizeMm':b['size'],'shape':'polygon','outlineMm':b['outline'],'holesMm':b.get('holes',[]),'centerMm':b['center'],'rotation':b.get('rotation',[0,0,0]),'labelSide':'back','labelSizeMm':b.get('labelSize',[14,3]),'labelOffsetMm':b.get('labelOffset',[0,0])},'basis':'image-measurement','sourceIds':['front-photo','official-docs'],'notes':b['note']})
 for a in p['grove']:derived.append({'id':a['id'],'kind':'connector-visual','connectorType':'HY2.0-4P','housingColor':a['color'],'geometry':{'centerMm':a['center'],'rotation':[math.pi/2,0,0]},'basis':'image-measurement','sourceIds':['front-photo','dimension-image'],'allowConnections':False,'notes':'Individual source mouth/axis/color, hollow socket; local pin1/mirror/mating and electrical routing unverified, no wire.'})
 if p['sku']=='U065':add('receiver-aperture-lens',g.tube(1.35,.15,1.0,[0,15.45,4],'y',32),'#8f9990','glass',['dimension-image','side-photo'],note='Recessed source-visible3mm receive aperture, neutral unpowered lens; optical surface/internalISO103 layout unknown.',material={'opacity':.45,'roughness':.35})
 if p['sku']=='U144':
  y=8.6;add('switch-lower-body',g.box([14,14,2],[0,y,3.8]),'#555e57','mechanical',['side-photo'],note='Source-visible MX-style switch envelope; exact vendor and stem/latch fit unverified.');add('switch-clear-housing',g.box([14,14,9],[0,y,9.3]),'#cbd8d2','glass',['side-photo'],material={'opacity':.35,'roughness':.35});add('blue-cross-stem',g.merge([g.box([4.0,1.4,3.7],[0,y,15.3]),g.box([1.4,4.0,3.7],[0,y,15.3])]),'#04a5d1','mechanical',['side-photo']);add('red-keycap',keycap(0,y),'#9d3d3d','keycap',['front-photo','side-photo','dimension-image'],note='Hollow approximate19.5mm keycap with source-profile concavity and24.3mm overallheight. Static/removable only; no synthetic key or LED output. Hidden crosssocket geometry unknown.')
 if p['sku']=='U190':
  x=-30.;add('sma-female-barrel',g.tube(2.9,.65,7.4,[x,35.7,4],'y',40),'#b6aa4a','connector',['front-photo','side-photo','dimension-image'],note='Source SMA female external-thread/inner-socket envelope. Ring-thread approximation, no RPSMA substitution or mechanical mating claim.');threads=[]
  for y in np.arange(32.3,39.0,.65):threads.append(g.tube(3.12,2.85,.16,[x,y,4],'y',32))
  add('sma-thread-rings',g.merge(threads),'#c6b85b','connector',['side-photo'],note='Photo-constrained thread-ring appearance only, not exact helical pitch/standard-part CAD.')
  add('sma-dielectric-mouth',g.tube(2.35,.6,.8,[-30,39.0,4],'y',40),'#e6e2ce','connector',['side-photo'],note='Source-visible light SMAfemale dielectric mouth with open central socket; concealed RFcontact depth unverified.')
  # Included functional antenna; factory1m cable stays an unmodeled connection resource.
  outer=rounded(38,36,4,(30,0));inner=rounded(35.2,33.2,2.8,(30,0));plate('antenna-case-wall',outer,6.5,13,'#343a36','shell',[inner],note='Exact antenna38x36x13mm nominal body from source; approximate wall/corner geometry, not manufacturer antenna CAD.');plate('antenna-case-back',outer,.7,1.4,'#343a36','shell');plate('antenna-case-front',outer,12.3,1.4,'#343a36','shell');moving.extend(['antenna-case-wall','antenna-case-back','antenna-case-front']);add('antenna-cable-grommet',g.tube(2.2,1.1,3,[30,-17.5,5],'y',28),'#202622','mechanical',['antenna-photo'],note='Visible antenna cable exit only;1mcoax/plug is a retained connection resource, not displayed as a fabricated connected module.')
 def tx(t):
  im=np.asarray(Image.open(src/t['sourceFile']).convert('RGBA'));xmin,ymin,xmax,ymax=t['bounds'];nx=768;ny=max(128,round(nx*(ymax-ymin)/(xmax-xmin)));H=cv2.getPerspectiveTransform(np.asarray(t['quad'],np.float32),np.asarray([[xmin,ymax],[xmax,ymax],[xmax,ymin],[xmin,ymin]],np.float32));M=np.array([[(nx-1)/(xmax-xmin),0,-xmin*(nx-1)/(xmax-xmin)],[0,-(ny-1)/(ymax-ymin),ymax*(ny-1)/(ymax-ymin)],[0,0,1]])@H;a=cv2.warpPerspective(im,M,(nx,ny),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));mask=Image.new('L',(nx,ny),0);d=ImageDraw.Draw(mask);xy=lambda x,y:((x-xmin)/(xmax-xmin)*(nx-1),(ymax-y)/(ymax-ymin)*(ny-1));d.polygon([xy(x,y)for x,y in t['outline']],fill=255)
  for hole in t.get('holes',[]):d.polygon([xy(xmin+xmax-x if t.get('back')else x,y)for x,y in hole],fill=0)
  if t.get('maskMode')=='gold-paper-visible-silhouette':
   # Keep the visible gold printed paper silhouette, excluding source background
   # and grey antenna housing. Fill internal black-print holes, not photo glare.
   hsv=cv2.cvtColor(a[:,:,:3],cv2.COLOR_RGB2HSV);candidate=((hsv[:,:,0]>=12)&(hsv[:,:,0]<=45)&(hsv[:,:,1]>=35)&(hsv[:,:,2]>=65)).astype(np.uint8)*255;contours,_=cv2.findContours(candidate,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);silhouette=np.zeros(candidate.shape,np.uint8);cv2.drawContours(silhouette,[max(contours,key=cv2.contourArea)],-1,255,-1);silhouette=cv2.erode(silhouette,np.ones((5,5),np.uint8));a[:,:,3]=np.minimum(a[:,:,3],silhouette)
  a[:,:,3]=np.minimum(a[:,:,3],np.asarray(mask));Image.fromarray(a).save(out/t['file'],lossless=True);add(t['id'],face(t['outline'],t['z'],t.get('holes',[]),t.get('back',False)),'#ffffff',t.get('role','label'),[t['sourceId']],t['note'],texture={'file':t['file'],'projection':'xy','side':'back'if t.get('back')else'front','boundsMm':t['bounds'],'mode':'decal'});textures.append({**t,'sourceSha256':sha((src/t['sourceFile']).read_bytes()),'homographyOriginalPixelsToPhysicalMm':H.tolist(),'outputPixels':[nx,ny]})
  if t.get('moveWithCase'):moving.append(t['id'])
 for t in p['textures']:tx(t)
 if p['sku']=='A093-D':
  frame,stripInfo=strip_layout();fpc=ribbon(frame,0,4980,10,-.175,.175);add('curved-fpc',fpc,'#e5e6dc','pcb',['official-docs','front-photo'],note='Whole5m core except real last20mmflatPCBplaceholder. Chosen inspection pose, not measured roll dimensions; traces and stack UNKNOWN.');coat=ribbon(frame,0,5000,10.6,.175,3.0);add('protective-coating',coat,'#dae6df','shell',['front-photo','side-photo'],note='Photo-bounded protective coating proxy: width10.6±0.6mm, front height3.0±1.0mm. Pose radius/pitch not official. No IP65 optical/fluid simulation.',material={'opacity':.28,'roughness':.3});moving.append('protective-coating')
  # Neutral UNKNOWN reverse and known white front are different evidence surfaces.
  c,t,w,n=frame(4990);M=np.eye(4);M[:3,:3]=np.stack([t,w,n],axis=1);M[:3,3]=c+n*.183;skin=g.box([20,10,.016],[0,0,0]);skin.apply_transform(M);add('fpc-end-known-white-front',skin,'#e5e6dc','pcb',['front-photo'],note='Known white FPC front over neutral UNKNOWN reverse placeholder; not a second board or additional length.')
  packages=[]
  for i in range(300):
   c,t,w,n=frame((i+.5)*5000/300);M=np.eye(4);M[:3,:3]=np.stack([t,w,n],axis=1);M[:3,3]=c+n*(.175+.85);m=g.box([5,5,1.7],[0,0,0]);m.apply_transform(M);packages.append(m)
  add('300-unpowered-5050-packages',g.merge(packages),'#e4e7dc','component',['official-docs','front-photo'],note='Exactly300unpowered5050envelopes at documented average60/m.1.7±0.4mmvisibleheight is photo-measurement, no byte-order/driver/emission identity inferred.')
  im=np.asarray(Image.open(src/'reference-front-photo.jpg').convert('RGBA'));fp=p['stripPhoto'];H=cv2.getPerspectiveTransform(np.asarray(fp['ledQuad'],np.float32),np.asarray([[0,0],[63,0],[63,63],[0,63]],np.float32));crop=cv2.warpPerspective(im,H,(64,64),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));Image.fromarray(crop).save(out/'led-face.webp',lossless=True);textures.append({'file':'led-face.webp','sourceId':'front-photo','sourceFile':'reference-front-photo.jpg','sourceSha256':sha((src/'reference-front-photo.jpg').read_bytes()),'quad':fp['ledQuad'],'homographyOriginalPixelsToTexture':H.tolist(),'physicalFaceSizeMm':[5,5],'outputPixels':[64,64],'scope':'Representative unpowered5050family package face repeated over300documented same-typeLEDs. Not a dedicated5mphoto or internalLED CAD, no lit marketing image.'})
  for i in range(300):
   c,t,w,n=frame((i+.5)*5000/300);M=np.eye(4);M[:3,:3]=np.stack([t,w,n],axis=1);rotation=trimesh.transformations.euler_from_matrix(M,axes='rxyz');derived.append({'id':'strip-led-face-'+str(i),'kind':'label','texture':'led-face.webp','geometry':{'sizeMm':[5,5],'centerMm':(c+n*1.891).tolist(),'rotation':list(rotation)},'basis':'image-measurement','sourceIds':['front-photo','official-docs'],'notes':'Static unpowered reference package face; no ledIndex, emission or simulated pixel output.'})
  # The actual final16.667mm surface is a planar inspection tail, no photograph stretched around a coil.
  q=np.asarray(fp['cellQuad'],np.float32);H=cv2.getPerspectiveTransform(q,np.asarray([[0,0],[255,0],[255,153],[0,153]],np.float32));cell=cv2.warpPerspective(im,H,(256,154),flags=cv2.INTER_LANCZOS4);mask=np.full((154,256),255,np.uint8);mask[35:119,86:170]=0;cell[:,:,3]=np.minimum(cell[:,:,3],mask);Image.fromarray(cell).save(out/'fpc-end.webp',lossless=True);c,t,w,n=frame(4991.666666666667);rotation=[0,0,math.atan2(t[1],t[0])];derived.append({'id':'fpc-end-photo','kind':'label','texture':'fpc-end.webp','geometry':{'sizeMm':[5000/300,10],'centerMm':(c+n*.191).tolist(),'rotation':rotation},'basis':'image-measurement','sourceIds':['front-photo','official-docs'],'notes':'Known unpowered FPC cell appearance on actual raised flat end only; separate5050 footprint masked. Remaining5mtrace/layout remains UNKNOWN.'});textures.append({'file':'fpc-end.webp','sourceId':'front-photo','quad':fp['cellQuad'],'homographyOriginalPixelsToTexture':H.tolist(),'physicalSizeMm':[5000/300,10],'outputPixels':[256,154],'excludedPackagePixels':[86,35,170,119]})
  size=coat.extents.tolist()
 else:size=p['displayBounds']
 for a in p.get('fasteners',[]):add(a['id'],g.tube(1.4,.5,.16,a['center']),'#9aa397','fastener',['back-photo'],note='Photo-confirmed head only; concealed thread/shaft unknown.');moving.extend([a['id']])
 (out/'geometry.bin').write_bytes(b''.join(buf));groups=[{'id':'case-inspection','label':'Case/coating inspection','parts':moving,'offsetMm':[65,0,30]if p['sku']!='A093-D'else[0,0,30],'sourceIds':['front-photo','official-docs'],'notes':'Viewing separation only; PCB/ports remain fixed together. Flexible core pose and coating separation do not certify a real delamination/disassembly path.'}]
 if p['sku']=='U144':groups.append({'id':'keycap-inspection','label':'Remove keycap for inspection','parts':['red-keycap'],'offsetMm':[0,0,25],'sourceIds':['side-photo'],'notes':'Source photo shows replaceable cap removed. Static geometry only, no fake key action or electrical support.'})
 meta={'schemaVersion':'1','id':id,'unit':'mm','binary':'geometry.bin','strideFloats':6,'parts':parts,'derivedParts':derived,'dimensions':dict(zip(['width','height','depth'],size),unit='mm'),'presentation':{'bodySizeMm':size,'inspectionGroups':groups},'connectorAnchors':p['anchors'],'referencePhotos':p['referencePhotos'],'textures':textures,'provenance':{'sources':p['sources'],'cadScope':p['cadScope'],'sourceLicense':'Native M5_Hardware CAD MIT retained where used. Publisher photographs remain copyrighted; no separate open photo license established. Generated primitives are explicit approximations.'},'limitations':p['limitations']}
 if stripInfo:meta['stripReconstruction']=stripInfo
 meta['artifacts']={f.name:sha(f.read_bytes())for f in out.iterdir()if f.is_file()and f.name not in['model.json','model-plan.json']};write(out/'model.json',meta);return meta,{'schemaVersion':'1','id':id,'modelSha256':sha((out/'model.json').read_bytes()),'geometrySha256':meta['artifacts']['geometry.bin'],'status':'partial','nativeCadFidelity':cad,'extentScope':p['extentScope'],'stripReconstruction':stripInfo,'knownLimits':p['limitations']}
def main():
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('id',choices=IDS+['all']);a.add_argument('--output',type=pathlib.Path,required=True);a.add_argument('--write-evidence',action='store_true');a=a.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  m,v=build(id,R/'web/platform/assets'/id,a.output/id)
  if a.write_evidence:write(R/'docs/platform/evidence'/id/'verification.json',v)
  print(id,m['artifacts']['geometry.bin'])
if __name__=='__main__':main()
