#!/usr/bin/env python3
"""Own U227 source-constrained repair producer; no shared code or electrical permission changes."""
import argparse,copy,json,hashlib,math,shutil
from pathlib import Path
import numpy as np,trimesh
from PIL import Image
def vertical_hits(m,xy):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2]-a;c=t[:,2,:2]-a;den=b[:,0]*c[:,1]-b[:,1]*c[:,0];good=np.abs(den)>1e-10;tr=t[good];b=b[good];c=c[good];v=np.asarray(xy)-a[good];den=den[good];u=(v[:,0]*c[:,1]-v[:,1]*c[:,0])/den;w=(b[:,0]*v[:,1]-b[:,1]*v[:,0])/den;ok=(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7);return tr[ok,0,2]+u[ok]*(tr[ok,1,2]-tr[ok,0,2])+w[ok]*(tr[ok,2,2]-tr[ok,0,2])
def conform_paper(m,label):
 # Clip actual outward visible lower-shell faces. Retain XY photo UV across
 # flats/bevels; never manufacture a hidden backing or paint inside ceilings.
 x,y,z=label['geometry']['centerMm'];w,h=label['geometry']['sizeMm'];bounds=[x-w/2,y-h/2,x+w/2,y+h/2];verts=[];faces=[]
 for tri,n in zip(m.triangles,m.face_normals):
  if n[2]>=-.05 or tri[:,2].min()>2.5001 or tri[:,0].max()<bounds[0]or tri[:,0].min()>bounds[2]or tri[:,1].max()<bounds[1]or tri[:,1].min()>bounds[3]:continue
  poly=[p.copy()for p in tri]
  for axis,limit,sign in [(0,bounds[0],1),(0,bounds[2],-1),(1,bounds[1],1),(1,bounds[3],-1)]:
   clipped=[]
   for a,b in zip(poly,poly[1:]+poly[:1]):
    da=(a[axis]-limit)*sign;db=(b[axis]-limit)*sign
    if da>=-1e-9:clipped.append(a)
    if (da>0 and db<0)or(da<0 and db>0):clipped.append(a+(b-a)*(da/(da-db)))
   poly=clipped
   if len(poly)<3:break
  if len(poly)<3:continue
  center=np.mean(poly,axis=0);hits=vertical_hits(m,center[:2])
  if not len(hits)or abs(float(hits.min())-center[2])>.003:continue
  for i in range(1,len(poly)-1):
   t=np.array([poly[0],poly[i],poly[i+1]]);t[:,2]-=.015
   if np.linalg.norm(np.cross(t[1]-t[0],t[2]-t[0]))<1e-9:continue
   j=len(verts);verts.extend(t);faces.append([j,j+1,j+2])
 assert faces,'No visible paper support: '+label['id']
 return trimesh.Trimesh(vertices=np.array(verts),faces=np.array(faces),process=False),bounds

p=argparse.ArgumentParser()
for key in ['before','profile','evidence','captures','cap','faces','lower-frame']:p.add_argument('--'+key,type=Path,required=True)
a=p.parse_args();B=a.before;E=a.evidence;ID='m5stack-chain-switch-u227';O=E/'payload-u227/platform/assets'/ID;O.mkdir(parents=True,exist_ok=True)
read=lambda p:json.loads(p.read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();write=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
m=read(B/'model.json');old=copy.deepcopy(m);plan=read(B/'model-plan.json');oldplan=copy.deepcopy(plan);profile=read(a.profile);sources=read(E/'sources/u227-source-receipts.json')
assert len(sources)==33 and all(s['status']=='fetched'and sha(a.captures/s['archiveName'])==s['sha256']for s in sources)
refs=lambda*xs:['u227-'+x+'-recheck-20261202'for x in xs]
src=refs('photo-2','photo-3','photo-5','photo-6','photo-7','photo-8','dimensions-pdf','schematic-pdf','official-docs')
raw=(B/'geometry.bin').read_bytes();buf=[raw];frame=read(a.lower_frame/'lower-rigid-rz180-check.json');lowerBytes=(a.lower_frame/'lower-rigid-rz180.bin').read_bytes();assert hashlib.sha256(lowerBytes).hexdigest()==frame['binarySha256'];nativeLower=next(x for x in m['parts']if x['name']=='shell-lower');nativeLower.update(byteOffset=len(raw),vertexCount=frame['vertices'],boundsMm=frame['boundsMm'],sourceIds=list(dict.fromkeys(nativeLower['sourceIds']+frame['sourceFrameEvidence']['sourceIds'])),notes='Declared related U205 source component0 rigidly reoriented Z180 using own M5-back and embossed-triangle target evidence; all3008 native triangles and normals retained. No trimming, uniform scaling or swapped source component.');buf.append(lowerBytes);m['sourceTransform']=frame['currentSourceTransform'];cap=read(a.cap/'upper-rear-restored-check.json');cb=(a.cap/'upper-rear-restored.bin').read_bytes();assert hashlib.sha256(cb).hexdigest()==cap['newUpperSha256']
upper=next(x for x in m['parts']if x['name']=='shell-upper')
upper.update(byteOffset=sum(map(len,buf)),vertexCount=cap['newUpperVertices'],boundsMm=cap['newUpperBoundsMm'],sourceIds=list(dict.fromkeys(upper['sourceIds']+src)),notes='Own front RGB notch and IN-end window corrected; unsupported rear notch filled. Target cap remains authored from own photos/drawing, not OEM CAD. Opposite end source review remains explicit.')
buf.append(cb)
lp=m['parts'][0];v=np.frombuffer(b''.join(buf)[lp['byteOffset']:lp['byteOffset']+lp['vertexCount']*24],'<f4').reshape(-1,6);lower=trimesh.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=True)
labels=[];files=[]
for q in m['parts']:
 if not q['name'].startswith('bottom-'):continue
 spec=copy.deepcopy(next(x for x in oldplan['derivedParts']if x['id']==q['name']))
 spec['geometry']['centerMm'][:2]=[-x for x in spec['geometry']['centerMm'][:2]]
 mesh,bounds=conform_paper(lower,spec);arr=np.c_[mesh.triangles.reshape(-1,3),np.repeat(mesh.face_normals,3,axis=0)].astype('<f4')
 q.update(byteOffset=sum(map(len,buf)),vertexCount=len(arr),boundsMm=mesh.bounds.tolist(),sourceIds=list(dict.fromkeys(q['sourceIds']+refs('photo-7','photo-8'))),notes='Own bottom photo orientation corrected: crop180 and bounds180, without recentering its actual asymmetric label strip. Re-clipped onto unchanged lower outward surfaces; source observations, not certified PCB height.')
 q['texture']['boundsMm']=bounds;buf.append(arr.tobytes());f=q['texture']['file'];im=Image.open(B/f).convert('RGBA');im.transpose(Image.Transpose.ROTATE_180).save(O/f,lossless=True,exact=True)
 assert np.array_equal(np.asarray(Image.open(O/f)),np.asarray(im)[::-1,::-1])
 m['artifacts'][f]=sha(O/f);files.append(f)
 for t in m['textures']:
  if t.get('file')==f:t.update(sourceId='u227-photo-7-recheck-20261202',sourceArchiveName='u227-photo-7.webp',croppedImageRotationDegrees=180,outputSha256=sha(O/f),method='Crop original own source at retained cropXYXY, then rotate cropped RGBA180 exactly; this is not a pre-crop whole-image rotation. Actual visible support is re-clipped on unchanged native lower.')
 labels.append({'id':q['name'],'boundsMm':bounds,'sourceCrop':next(x for x in oldplan['textures']if x['file']==f)['cropXYXY'],'exactPixelPermutationDegrees':180,'nativeSupportReclipped':True,'sha256':sha(O/f)})
faceReview=read(a.faces/'source-faces-check.json')
for r in faceReview['faces']:
 f=r['file'];assert sha(a.faces/f)==r['outputSha256'];shutil.copy2(a.faces/f,O/f);m['artifacts'][f]=sha(O/f);files.append(f);m['textures'].append(r)
 m['derivedParts'].append({'id':Path(f).stem,'kind':'label','texture':f,'geometry':{'sizeMm':r['sizeMm'],'centerMm':r['centerRootMm'],'rotation':r['rotation']},'basis':'image-measurement','sourceIds':[r['sourceId']]+refs('dimensions-pdf'),'notes':r['depthClaim']})
paper=next(x for x in m['derivedParts']if x['id']=='side-paper');paper['geometry']['centerMm'][1]=-11.765;paper['sourceIds']=list(dict.fromkeys(paper['sourceIds']+refs('photo-8','related-cad','dimensions-pdf')));paper['notes']='Own front-Y printed paper seated .015mm outward from actual rotated related native label-panel Y-11.75. Rendering registration only, not a manufactured paper thickness. Same printed face/size and physical IN/OUT role, no gap over the wrong M5 side.'
m['derivedParts'].append({'id':'observed-rgb-notch-dark-face','kind':'box','geometry':{'sizeMm':[.75,.03,1.0],'centerMm':[0,-11.1,13.75]},'color':'#202322','basis':'image-measurement','sourceIds':refs('photo-8','photo-3','photo-2'),'notes':'Own front lower dark observation13.25..14.25mm, not certified LED package/emission. Depth±.6mm and image registration±.4mm authored estimates.'})
ports=[]
for graph,anchor,x in [('in','chain-in',-7.4),('out','chain-out',7.4)]:
 q=next(x for x in m['derivedParts']if x['id']==anchor);assert q['geometry']['centerMm']==[x,0,2.5];q['sourceIds']=list(dict.fromkeys(q['sourceIds']+src))
 q['notes']+=' Own front source photo8 IN left/OUT right, -Y camera/+Z up gives IN-X/OUT+X. Retain original geometry; no sibling sign flip or cable permission.'
 ports.append({'graphPortId':graph,'modelAnchorId':anchor,'rootMouthMm':[x,0,2.5],'sourceIds':src,'geometryUnchanged':True})
oldConflict='官方PinMap称RGB=PA8，所链20260608原理图RGB=PC6；冲突保留，未建立客体输出路由。'
newConflict='官网与原理图均确认 RGB 为 STM32 PA8（U1 第16脚）；RGB 输出尚未模拟。'
corrections={oldConflict:newConflict}
for value in old['limitations']:
 if value.startswith('仅外观与来源知识'):corrections[value]='尚未模拟 STM32、Chain UART 转发、RGB 输出或滑块输入，当前提供外观与接口资料。'
 if value.startswith('两只Chain方向口'):corrections[value]='本SKU前贴与底贴证明 IN 位于−X、OUT 位于+X；pin1与插合深度仍为估算，实体连线未开放。'
 if value.startswith('CPU视图/实际Three'):corrections[value]='外观与端口位置按本SKU来源核对；展开为有界示意，滑块、RGB与Chain固件行为尚未模拟。'
for obj in [m,plan]:
 if 'limitations'in obj:obj['limitations']=[corrections.get(x,x)for x in obj['limitations']]
upperNames=['shell-upper','top-paper'];lowerNames=[q['name']for q in m['parts']if q['name']not in upperNames]+[q['id']for q in m['derivedParts']if q['id']not in upperNames]
m['presentation']={'bodySizeMm':[24,24,18.5],'inspectionGroups':[{'id':'upper-cover','label':'Cap and source Switch paper','parts':upperNames,'offsetMm':[0,0,22],'sourceIds':src,'notes':'Own horizontal seam constrains Z inspection. Authored22mm viewing travel, not verified release.'},{'id':'lower-cover','label':'Related lower with seated PCB, sockets and slider','parts':lowerNames,'offsetMm':[0,0,-16],'sourceIds':src,'notes':'Keep board/soldered sockets/red backing/knob/source faces and lower together, replacing8mm relative half-inspection drift. Authored16mm viewing travel, hidden mounts unknown.'}]}
m['provenance']['sources']+=[s for s in sources if s['id']not in{x['id']for x in m['provenance']['sources']}]
(O/'geometry.bin').write_bytes(b''.join(buf));m['artifacts']['geometry.bin']=sha(O/'geometry.bin')
check={'itemId':ID,'oldBinaryPrefixBytes':len(raw),'oldBinaryPrefixSha256':sha(B/'geometry.bin'),'nativeLowerRigidCorrection':frame,'originalNativeLowerTriangleCountRetained':True,'authoredPortGeometryAndCanonicalFrontUnchanged':True,'sourceTransformUpdatedWithComposedMatrix':True,'sourceMouths':ports,'cap':cap,'labels':labels,'sourceFaces':faceReview,'rgbSourceCorrection':'Same PDF SHAdea7b25a264543279d12ee7c7f2e79d310a0e525439d6f723e5c7a7627d983a4: U1 pin16 PA8 to RGB, pin17 PC6 unconnected.','remainingVisibleReview':['Own underside board fragments through six bores remain pending.','Opposite +X upper aperture source proof remains pending; no mirrored claim.','M5 observation is photometric only; exact relief depth/sign not inferred.'],'topPaperRegistration':'Native Switch roof16, existing label16.015. No MIC-like15.8mm pocket exists; no invented pocket or paper-fill correction.','noNewElectricalOrRuntimeAuthority':True}
plan['ownSourceReview']=check;plan['ownLowerRigidFrameReproducer']='tools/m5stack-u227-lower-frame-20261202.py';plan['ownCurrentDerivedParts']=m['derivedParts'];plan['ownCurrentPresentation']=m['presentation'];plan['ownCurrentTextures']=m['textures'];plan['ownReproducer']={'cap':'tools/m5stack-u227-cap-bake-20261202.py','faces':'tools/m5stack-u227-source-faces-20261202.py','model':'tools/m5stack-u227-ports-20261202.py','nativeContactHelper':'conform_paper copied locally from tools/rebuild-accessory-batch11.py'}
write(O/'model-plan.json',plan);m['artifacts']['model-plan.json']=sha(O/'model-plan.json');write(O/'model.json',m)
names=['model.json','model-plan.json','geometry.bin']+files
updates=[{'portId':r['graphPortId'],'merge':{'modelAnchorId':r['modelAnchorId'],'modelAnchorType':'HY2.0-4P','sourceIds':list(dict.fromkeys(next(p for p in profile['ports']if p['id']==r['graphPortId'])['sourceIds']+src))}}for r in ports]
d={'schemaVersion':1,'itemId':ID,'status':'DRAFT_PENDING_ACTUAL_RENDERER_AND_VISIBLE_BOARD_REVIEW','baselineCore':'e6977a60a28c5e2273d4c8bd27ea0b618b6bb609','preconditions':{'web/platform/assets/'+ID+'/'+n:sha(B/n)for n in names if(B/n).exists()},'newAssetPreconditions':[{'path':'web/platform/assets/'+ID+'/'+n,'exists':False}for n in names if not(B/n).exists()],'finalAssets':[{'path':'web/platform/assets/'+ID+'/'+n,'source':'payload-u227/platform/assets/'+ID+'/'+n,'sha256':sha(O/n),'bytes':(O/n).stat().st_size}for n in names],'accessoryConnectionUpdates':{'path':'web/platform/catalog/accessory-connections.json','definitionId':ID,'preconditionDefinition':profile,'ports':updates,'appendSourcesUnlessIdExists':sources,'preservePinsProtocolsDirectionBridgeSimulation':True},'accessorySources':sources,'sourceCheck':check,'commonFixtureGroup':'Actual f54 factory + f654 brand-assets + f604 brand-config + selector86; not claimed centrally adopted or final47','noCurrent47Mutation':True}
catalog=read(a.profile.parent/'accessory.json');ops=[]
for field,values in [(['limitations'],catalog.get('limitations',[])),(['visual','limitations'],catalog.get('visual',{}).get('limitations',[]))]:
 for i,value in enumerate(values):
  if value in corrections:ops.append({'path':'web/platform/catalog/accessories.json','itemId':ID,'field':field+[i],'before':value,'after':corrections[value],'sourceIds':src})
assert len(ops)==8;d['catalogLeafUpdates']=ops
write(E/'u227-change-plan-draft.json',d);write(E/'u227-source-check-draft.json',check);print(json.dumps(d['finalAssets'],indent=2))
