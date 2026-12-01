#!/usr/bin/env python3
"""Reproduce round 2 without changing the frozen round-1 payload or source checkout.
Requires numpy, trimesh and manifold3d. Exact hardware mounting and GPIO0 access
remain unknown where no manufacturer spatial evidence is available.
"""
import argparse,copy,hashlib,importlib.util,json,math,pathlib,shutil,struct
import numpy as np
import trimesh

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def homography(pixels,coords):
 a=[];b=[]
 for (x,y),(u,v) in zip(pixels,coords):a.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);b.extend([u,v])
 return np.append(np.linalg.solve(a,b),1).reshape(3,3)
def project(h,p):q=h@[*p,1];return (q[:2]/q[2]).tolist()
def build(source,first,evidence,out):
 records=json.load(open(evidence/'sources/receipts.json'));plans=[];checks=[]
 def add_source(m,pid,id,file_id=None):
  r=next(q for q in records if q['id']==id);r={k:v for k,v in r.items() if k not in ['file']};r['id']=file_id or id
  r['title']={'ink4-owner-bottom':'INK4 owner observation of bottom TF tray','plus-hands-on-0667':'INK4 Plus original bottom photograph','plus-hands-on-0659':'INK4 Plus ejected microSD tray photograph','plus-owner-bottom':'INK4 Plus owner review and tray observation','claw154-burner-candidate':'CLAW 1.54 left/top enclosure photograph','claw154-product-website':'CLAW 1.54 official product image','official-product-map':'CloudZao product identity to image mapping'}.get(id,id);r['checkedAt']=r['fetchedAt'][:10];r['kind']='product-photo' if 'hands-on' in id else 'owner-observation' if 'owner' in id else 'manufacturer-documentation'
  raw=next(q for q in records if q['id']==id).get('file')
  if raw:
   assert sha(evidence/'sources'/raw)==r['sha256'];r['archiveName']=raw;dest=out/'payload/web/platform/assets'/pid;dest.mkdir(parents=True,exist_ok=True);shutil.copyfile(evidence/'sources'/raw,dest/raw);m.setdefault('artifacts',{})[raw]=r['sha256']
  m['provenance']['sources'].append(r);return r
 for pid in ['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154']:
  base=first/'payload/web/platform/assets'/pid/'model.json';m=json.load(open(base));added=[];extra=[];folder=out/'payload/web/platform/assets'/pid;folder.mkdir(parents=True,exist_ok=True)
  if pid.startswith('metalio'):
   # Bind the exact manufacturer's existing tray geometry. No duplicated socket
   # or speculative hidden card contacts are generated.
   p=next(q for q in m['parts'] if q['name']=='cad-detail-7');lo,hi=p['boundsMm'];mouth=[(lo[0]+hi[0])/2,lo[1]-.02,(lo[2]+hi[2])/2]
   id='plus-hands-on-0667' if pid.endswith('plus') else 'ink4-owner-bottom';added.append(add_source(m,pid,id));source_ids=['manufacturer-cad',id]
   if pid.endswith('plus'):added.append(add_source(m,pid,'plus-hands-on-0659'));added.append(add_source(m,pid,'plus-owner-bottom'));source_ids.append('plus-hands-on-0659')
   p['semanticIdentity']={'kind':'removable-card-tray','sourceIds':source_ids,'notes':'Existing manufacturer outer tray. Plus photo shows the actual microSD card on the ejected tray; ordinary INK4 identification uses its own owner report and its own CAD, never the Plus mesh.'}
   m.setdefault('connectorAnchors',[]).append({'id':'microsd','type':'microSD','parentPart':'cad-detail-7','positionMm':mouth,'normal':[0,-1,0],'tangent':[1,0,0],'allowConnections':False,'sourceIds':source_ids,'basis':'manufacturer CAD mouth + independent exact-product hands-on evidence','notes':'Accessible after ejecting bottom tray; this marks physical tray entrance, not hidden microSD contact center/pin1. Actual internal carrier/mating depth unverified.'})
   extra=[{'portId':'microsd','modelAnchorId':'microsd','sourceIds':source_ids,'notes':'Stable existing graph ID; physical bottom tray entrance. Inner contact socket remains unmeasured.'}]
   checks.append({'id':pid,'trayPart':'cad-detail-7','mouthMm':mouth,'normal':[0,-1,0],'exposure':'external ejectable tray; card contact region becomes accessible when tray is withdrawn','sourceStatus':'photo-confirmed ejected microSD' if pid.endswith('plus') else 'own-product owner observation + manufacturer CAD; additional labeled manufacturer photo desirable','internalPin1Verified':False})
  else:
   added.append(add_source(m,pid,'claw154-burner-candidate','claw154-left-top-20261201'));added.append(add_source(m,pid,'claw154-product-website','claw154-official-product-image-20261201'));added.append(add_source(m,pid,'official-product-map'))
   width,height=35.7,42.8;depth=22;front_shift=(depth-8.5)/2
   # Approximate orthographic reconstruction of the same physical axes from
   # independently selected photo edges. Two constraints yield 19.1182/21.3077 mm;
   # Selected 22 +/- 3 mm remains a photo estimate, not their mean or an official specification.
   vx=np.array([388,-160])/width;vy=np.array([6,631])/height;vd=np.array([251,94]);depth_dot=math.sqrt(-(vd[0]*vd[1])/np.dot(vx,vy));depth_norm=math.sqrt(-(vd[0]**2-vd[1]**2)/(vx[0]**2+vy[0]**2-vx[1]**2-vy[1]**2))
   side_pixels=[[399,514],[650,608],[656,1239],[406,1143]];h=homography(side_pixels,[[-depth/2,height/2],[depth/2,height/2],[depth/2,-height/2],[-depth/2,-height/2]])
   grid=[[490,790],[517,804],[491,829],[517,844],[491,867],[518,884],[493,907],[519,925],[492,945],[520,965]];side_points=[project(h,p) for p in grid];pin=project(h,[595,727]);power=project(h,[594,907]);top_pixels=[[399,514],[785,360],[1041,442],[650,608]];ht=homography(top_pixels,[[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]]);top_points=[project(ht,p) for p in [[681,511],[878,440]]]
   spec=importlib.util.spec_from_file_location('base_claw_geometry',source/'tools/build-cloudzao-claw154-model.py');builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
   def as_mesh(data):
    v=np.array(data,dtype=float).reshape(-1,6);return trimesh.Trimesh(v[:,:3],np.arange(len(v)).reshape(-1,3),process=True)
   wall=as_mesh(builder.ring(builder.rounded(width,height,2.3),builder.rounded(width-2,height-2,1.3),-depth/2+.6,depth/2-.45));cuts=[]
   usb=trimesh.creation.box([9.4,4,2.9]);usb.apply_translation([0,-height/2,-.1]);cuts.append(usb)
   for z,y in [*side_points,pin]:
    cut=trimesh.creation.cylinder(radius=.6 if (z,y)!=(pin[0],pin[1]) else .45,height=3,sections=40);cut.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[0,1,0]));cut.apply_translation([-width/2+.4,y,z]);cuts.append(cut)
   for x,z in top_points:
    cut=trimesh.creation.cylinder(radius=.4,height=3,sections=40);cut.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]));cut.apply_translation([x,height/2-.4,z]);cuts.append(cut)
   wall=trimesh.boolean.difference([wall,*cuts],engine='manifold');assert wall.is_watertight and wall.volume>0
   raw=(source/'web/platform/assets'/pid/m['binary']).read_bytes();blobs=[];parts=[]
   for part in m['parts']:
    if part['name'].startswith('debug-'):continue
    q=copy.deepcopy(part)
    if q['name']=='shell-wall':
     v=np.concatenate([wall.vertices[wall.faces],np.repeat(wall.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4');q['sourceIds']=['claw154-left-top-20261201','claw154-official-product-image-20261201'];q['basis']='photo-reconstructed exterior, depth 22 +/- 3 mm; ten speaker holes, unlabeled side pinhole and two top apertures'
    else:
     v=np.frombuffer(raw,dtype='<f4',count=q['vertexCount']*6,offset=q['byteOffset']).reshape(-1,6).copy();v[:,2]+=front_shift if q['name']=='front-glass-frame' else -front_shift if q['name']=='shell-back' else 0
    q['byteOffset']=sum(map(len,blobs));q['vertexCount']=len(v);q['boundsMm']=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()];blobs.append(v.tobytes());parts.append(q)
   blob=b''.join(blobs);(folder/'geometry.bin').write_bytes(blob);m['parts']=parts;m['artifacts']['geometry.bin']=hashlib.sha256(blob).hexdigest();m['presentation']['bodySizeMm']=[width,height,depth];m['dimensions']['depth']=depth;m['dimensions']['basis']='35.7 x 42.8 mm front envelope from nominal-screen photo scale; 22 +/- 3 mm depth from independent left/top near-orthographic estimate, not manufacturer CAD'
   m['derivedParts']=[p for p in m['derivedParts'] if not p['id'].startswith('debug-')]
   for name,size,center in [('speaker-aperture-backing',[.05,14,4.2],[-16.75,-.7,-2]),('unlabeled-pinhole-backing',[.05,1.1,1.1],[-16.75,pin[1],pin[0]])]+[(f'top-aperture-backing-{i}',[1.1,.05,1.1],[x,20.35,z]) for i,(x,z) in enumerate(top_points)]:
    m['derivedParts'].append({'id':name,'kind':'box','color':'#101618','sourceIds':['claw154-left-top-20261201'],'basis':'dark recessed appearance visible behind source apertures; backing depth estimated, not reconstructed electronics','geometry':{'sizeMm':size,'centerMm':center},'notes':'Shell perforations remain real through-holes. This thin internal dark surface represents only observed recess appearance, not a verified speaker/microphone body or PCB layout.'})
   for q in m['derivedParts']:
    if q['id'] in ['front-navigation-marks','display-backing']:q['geometry']['centerMm'][2]+=front_shift
    if q['id']=='physical-power-key':q['geometry']['centerMm']=[-17.9,power[1],power[0]];q['geometry']['sizeMm']=[.7,6.3,.8];q['sourceIds']=['claw154-left-top-20261201','claw154-manual-04-20261201'];q['basis']='power label in official manual + measured left-plane photo position; dimensions still image estimates'
    if q['id']=='usb-c':q['housingVariant']='recessed';q['geometry']['depthMm']=3.2
   s=m['presentation']['screen'];s['positionMm'][2]+=front_shift;s['assemblyEvidence']['coverFrontZMm']+=front_shift
   for q in m['presentation']['buttons']:q['positionMm'][2]+=front_shift
   m['presentation']['unlocatedControls']=[{'id':'boot','pin':0,'status':'physical access and carrier unknown','notes':'Exact board config declares GPIO0; board implementation has no boot button object/handler. Official manual calls the dialogue/network action Boot, and upstream documentation identifies the middle touch region. This does not establish GPIO0 physical placement. No hole is relabeled as BOOT.'}]
   m['limitations']=[t.replace('依据一张官方斜前宣传图估算外廓；中英文产品图相同，不能称为多角度重建。','初版只有一张官方斜前图；第二轮加入官网明确绑定CLAW1.54的独立左/顶照片，仍非实物计量验收。').replace('8.5 mm厚度仅为调试模型的层间距；背面、PCB形状、螺丝和内部布局未取得资料。','初版8.5mm为调试间距，本轮按独立官网图估算壳深22±3mm；背面、PCB形状、螺丝和内部布局仍未取得资料。') for t in m['limitations']]
   m['limitations'].append('第二轮按官网绑定左/顶照片补十个侧孔、一个未标用途侧孔及两个顶孔，PWR移到同应照片坐标；壳深22±3mm为近正交图像估算，非厂家尺寸。GPIO0 BOOT的实体可达性仍未知，取消把独立调试条呈现为实体部件。')
   checks.append({'id':pid,'sidePlanePixels':side_pixels,'sideHomography':h.tolist(),'sideHoleCentersZyMm':side_points,'unlabeledPinholeZyMm':pin,'powerZyMm':power,'topPlanePixels':top_pixels,'topHoleCentersXzMm':top_points,'oldDepthMm':8.5,'depthCandidatesMm':[depth_dot,depth_norm],'selectedDepthMm':22,'depthUncertaintyMm':3,'method':'Approximate orthographic axis constraints, then per-face homography. Source perspective and uncertain hardware revision retained.','watertightShell':True,'shellVolumeMm3':wall.volume,'bootPosition':'unresolved; not inferred from pinhole or logical touch action'})
  m['provenance']['postprocess']={'generator':'tools/repair-cloudzao-round2-20261201.py','baseModelSha256':sha(base),'status':'source-based exterior repair; full calibration incomplete'}
  dest=folder/'model.json';write(dest,m);plans.append({'productId':pid,'baseModelSha256':sha(base),'baseModel':'../payload/web/platform/assets/'+pid+'/model.json','addProductSources':added,'graphPortMappings':extra,'files':[{'destination':'web/platform/assets/'+pid+'/'+f.name,'payload':str(f.relative_to(out)),'sha256':sha(f)} for f in sorted(folder.iterdir()) if f.is_file()],'mechanicalCalibrationComplete':False})
 repairs=[{'productId':entry['productId'],'sourceId':r['id'],'set':{'title':r['id'].replace('-',' '),'checkedAt':r['fetchedAt'][:10]}} for entry in json.load(open(first/'integration-plan.json'))['items'] for r in entry['addProductSources']]
 write(out/'integration-plan.json',{'round':2,'baseCommit':'770087126d854d4a04ceb30d7a472183ea7f9e2c','sourceMetadataRepairs':repairs,'items':plans});write(out/'source-calibration.json',{'round':2,'items':checks,'brandFullyCalibrated':False});print(json.dumps({'products':len(plans),'frozenRoundOneChanged':False}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--first-evidence',type=pathlib.Path,required=True);p.add_argument('--source-evidence',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();build(a.source_root,a.first_evidence,a.source_evidence,a.output)
