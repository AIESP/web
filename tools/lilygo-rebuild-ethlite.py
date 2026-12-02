#!/usr/bin/env python3
"""Build actual photographed S3 bare-board variant, preserving selected native geometry."""
import argparse,collections,copy,gzip,hashlib,json,shutil
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;read=lambda name:json.loads((r/name).read_text());old=read('sources/original-model.json');m=copy.deepcopy(old);audit=read('native-source-export.json');cache=a.cache_dir/audit['cacheFile'];assert hashlib.sha256(cache.read_bytes()).hexdigest()==audit['cacheSha256'];native=np.load(cache);reg=read('source-photo-registration.json');T=np.array(reg['nativeToAssemblyMatrixRows']);translation=T[:3,3];excluded={22,23,667,1202,*range(516,533)};selected=[i for i in range(1218)if i not in excluded];assert len(selected)==1197;styles=read('native-step-styles.json');foot=read('source-component-footprints.json')['records'];acts=read('native-actuator-carriers.json');actpath=a.cache_dir/acts['cacheFile'];assert hashlib.sha256(actpath.read_bytes()).hexdigest()==acts['cacheSha256'];act=np.load(actpath);actby={q['sourceComponent']:q for q in acts['records']};inks=read('source-observed-pcb-ink.json')['records'];groups={};sourceDecisions=[];materialDecisions=[];offset=0;parts=[];buffers=[]
explicit={0:('pcb-native-source','#171d19','board'),310:('w5500-native-body','#171a17','component'),312:('module-native-cover','#b6b5a1','metal'),393:('module-native-pcb','#1b251e','board'),514:('tf-native-housing','#20251f','connector'),515:('tf-native-metal-cover','#b4bab5','metal'),571:('boot-native-switch-body','#b2b9b3','component'),585:('reset-native-switch-body','#b2b9b3','component'),1200:('rj45-native-metal-shell','#b1b8b4','metal'),1201:('rj45-native-housing','#1b201b','connector'),1203:('lan-transformer-native-body','#191c19','component')};pcb=np.array(styles[0]['exactBoundsMm']);rfbox=np.array(styles[312]['exactBoundsMm'])
def valid(v):
 q=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(q[:,1,:3]-q[:,0,:3],q[:,2,:3]-q[:,0,:3]),axis=1);return q[(area>2e-12)&(np.linalg.norm(q[:,0,3:],axis=1)>.5)].reshape(-1,6)
def canonical(v):
 q=v.copy();q[:,:3]+=translation;return q
def group(name,v,color,role,i,**kw):
 g=groups.setdefault(name,{'name':name,'role':role,'color':color,'sourceComponents':[],'arrays':[],**kw});g['sourceComponents'].append(i);g['arrays'].append(canonical(v))
def material(i):
 row=audit['parts'][i];b=np.array(row['nativeBoundsMm']);c=b.mean(0);size=b[1]-b[0];near=min(foot,key=lambda q:np.linalg.norm(np.array(q['insertMm'][:2])-c[:2]));distance=float(np.linalg.norm(np.array(near['insertMm'][:2])-c[:2]));family=near['sourceBlock'];vol=row['nativeVolumeMm3'];basis='Neutral native visible surface appearance; library colours do not certify actual material or BOM.'
 if size[2]<.005:color='#919b91';basis='Native thin library markings retained, not current serial/lot or procurement certification.'
 elif distance<1.3 and family.startswith(('R0402','C0402','R0603','C0603')):
  color=('#292d27'if family.startswith('R')else'#a3916d')if vol>.035 else'#b4bbb5';basis='Actual source R/C footprint family and sameSKU photo body/terminal contrast; body threshold separates physical package volume from small metal ends, not exact resistor/capacitor chemistry or value.'
 elif distance<1.3 and family.startswith('LED'):color='#d4d0b5'if vol>.035 else'#b4bbb5';basis='Unpowered visible LED package estimate; source library RED label is not inherited as active colour or runtime emission.'
 elif vol>2 and size[2]>.5:color='#242a24';basis='SameSKU visible dark package appearance for larger native body; exact material/current component BOM unknown.'
 else:color='#b4bbb5'
 materialDecisions.append({'sourceComponent':i,'colourEstimate':color,'nearFootprint':family,'distanceToFootprintCentreMm':distance,'basis':basis});return color
for i in selected:
 v=valid(native[str(i)])
 if not len(v):continue
 if i==0:
  tri=v.reshape(-1,3,6);front=(abs(tri[:,:,2]-pcb[1,2])<1e-6).all(1)&(tri[:,:,5].mean(1)>.99);back=(abs(tri[:,:,2]-pcb[0,2])<1e-6).all(1)&(tri[:,:,5].mean(1)<-.99)
  for side,mask in[('front',front),('back',back),('edge',~(front|back))]:assert mask.any();group('pcb-native-'+side,tri[mask].reshape(-1,6),'#171d19','board',i,pcbSide=side)
  continue
 if i in actby:
  cap=valid(act[str(i)]);remaining=collections.Counter(q.tobytes()for q in cap.reshape(-1,3,6));body=[]
  for tri in v.reshape(-1,3,6):
   key=tri.tobytes()
   if remaining[key]:remaining[key]-=1
   else:body.append(tri)
  assert not any(remaining.values());name,color,role=explicit[i];group(name,np.array(body).reshape(-1,6),color,role,i);q=actby[i];group(q['actualCapPart'],cap,'#252b25','button',i,**({'controlId':q['controlId']}if q['controlId']else{}));continue
 b=np.array(audit['parts'][i]['nativeBoundsMm'])
 if b[0,2]>=rfbox[1,2]-.0001 and b[1,2]<=rfbox[1,2]+.02 and np.all(b[0,:2]>=rfbox[0,:2]-.0001)and np.all(b[1,:2]<=rfbox[1,:2]+.0001):group('module-native-cover-library-markings',v,'#797f72','component',i);continue
 if i in explicit:name,color,role=explicit[i]
 else:color=material(i);name='native-appearance-'+color[1:];role='component'
 group(name,v,color,role,i)
def add(v,p):
 global offset
 v=np.asarray(v,dtype='<f4');assert len(v)and np.isfinite(v).all();p.update(byteOffset=offset,vertexCount=len(v),boundsMm=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]);parts.append(p);buffers.append(v);offset+=v.nbytes
for q in groups.values():
 arrays=q.pop('arrays');side=q.pop('pcbSide',None);q.update(sourceFile='PCB.step',sourceIds=['ethlite-stage25-native-archive','lilygo-t-eth-lite-official-photo-0'],basis='Selected actualS3 source entity triangles/normals retained in one rigid recentered mm frame, no scale/geometry deformation. Stock unpopulated header/card variant independently selected from sameSKU photo; original whole supply retained separately.',material={'opacity':1,'metalness':.65 if q['role']=='metal'else 0,'roughness':.55})
 if side in['front','back']:
  ink=next(p for p in inks if p['side']==side);q['texture']={'file':ink['file'],'projection':'xy','side':side,'mode':'decal','boundsMm':ink['boundsMm'],'zPlanesMm':[ink['zPlaneMm']],'zToleranceMm':.00001,'minNormalZ':.99};q['basis']+=' Only observed whitePCB printing projected on actual native face; all component and copper footprints masked. No whole-board photograph or component image flattening.'
 add(np.concatenate(arrays),q)
pad=read('source-pad-profiles.json')
for row in pad['rows']:
 for side,z,nz in[('front',pad['frontNativeSurfaceZMm'],1),('back',pad['backNativeSurfaceZMm'],-1)]:
  data=[]
  for p in row['pads']:
   poly=Polygon(np.array(p['outerRawMm'])+translation[:2]).difference(Polygon(np.array(p['drillRawMm'])+translation[:2]));xy,faces=trimesh.creation.triangulate_polygon(poly,engine='earcut');tri=np.c_[xy,np.full(len(xy),z)][faces]
   if nz<0:tri=tri[:,::-1]
   data.append(np.c_[tri.reshape(-1,3),np.tile([0,0,nz],(len(tri)*3,1))])
  add(np.concatenate(data),{'name':row['id']+'-native-'+side+'-copper','role':'connector','color':'#b8a365','sourceIds':pad['sourceIds'],'basis':'Actual MultiLayer DXF copper-minus-drill profiles at actual nativePCB surface Z; sourcePCB drill centres are authored to0.001mm while footprint centres retain full precision, both preserved with explicit submicron residual. Zero-thickness visual surface, no guessed inserted pins, plating thickness, alloy, pin1 or wire route.','material':{'opacity':1,'metalness':.55,'roughness':.65,'polygonOffset':{'factor':-1,'units':-2}}})
dest=r/'draft-payload/web/platform/assets'/m['id'];dest.mkdir(parents=True,exist_ok=True);v=np.concatenate(buffers).astype('<f4');stored=gzip.compress(v.tobytes(),mtime=0);(dest/'geometry.bin.gz').write_bytes(stored);m['artifacts']={'geometry.bin.gz':hashlib.sha256(stored).hexdigest()}
for ink in inks:
 shutil.copy2(r/'sources'/ink['file'],dest/ink['file']);m['artifacts'][ink['file']]=ink['sha256']
coverNames=[q['name']for q in parts if q['name'].startswith('module-native-cover')];boardNames=[q['name']for q in parts if q['name']not in coverNames];assert len(boardNames)<128;m.update(parts=parts,derivedParts=[],connectorAnchors=(read('source-visual-anchors.json')['anchors']if(r/'source-visual-anchors.json').exists()else[]),binary='geometry.bin.gz',binaryCompression='gzip',sourceTransform={'matrixRows':T.tolist(),'unit':'mm','basis':'Proper source recenter only, already baked into all part geometry and source anchors. No scale or reflection.'});m['presentation']={'bodySizeMm':np.ptp(v[:,:3],axis=0).tolist(),'inspectionGroups':[{'id':'board','parts':boardNames,'offsetMm':[0,0,-14],'sourceIds':['ethlite-stage25-native-archive'],'notes':'All actual bareboard components and source copper remain rigid; no source physical port movement. RFcover observation is a visual separation, not certified physical shield desoldering.'},{'id':'module-cover','parts':coverNames,'offsetMm':[0,0,14],'sourceIds':['ethlite-stage25-native-archive'],'notes':'Native RFcover and its native library markings remain rigid together. Source inner components/layers/actual module BOM under the cover are not certified.'}]};m['dimensions']={**dict(zip(['width','height','depth'],map(float,np.ptp(v[:,:3],axis=0)))),'basis':'Actual finite bounds of selected S3 native stock bareboard geometry plus visual copper surfaces; original ESP32/WROVER28×59×11 photograph is not inherited as targetS3 envelope.'};m['referencePhotos']=[q for q in old.get('referencePhotos',[])if q['file']=='reference-0.jpg']
for q in m['referencePhotos']:m['artifacts'][q['file']]=old['artifacts'][q['file']]
m['provenance']['kind']='manufacturer-native-selected-S3-bareboard';m['provenance']['sources']=[{k:v for k,v in q.items()if k!='file'}for q in read('sources/receipts.json')];m['limitations']=['按本SKU实际裸板排除原生供料的GPIO15/16、内部3P、PoE2×4安装排针及示范MicroSD卡；完整供料保留独立raw预览。','原生PCB/器件与真实顶帽保留源三角，42铜环来自作者DXF；仅局部白色PCB印刷取同SKU实拍，未把整板/器件照片压平。','原生库颜色/字样不证明当前生产BOM、器件料值/合金或模块内部层叠；PCB孔位与DXF脚位有约亚微米作者精度差，保持两者原坐标。','没有USB接口或外置屏幕；旧ESP32/WROVER照片reference1/2保留原raw身份，退出当前S3参考画廊。','原厂内部安装面/焊脚与器件库的交叠保持原状，源件未为通过验收而移动；口沿可视、空腔样点和字节保留不等于完整插合、制造配合、当前量产版或固件认证。'];m['representationScope']='Source-backed nativeS3 stock-bareboard visual draft. Exact sameSKU photo and42sourcecopper profiles constrain variant selection; source internal fabrication, current revision, mating, PHY/PoE/USB and fullfirmware remain unverified.'
for key in['debugPreview','photoDerivation','manualPhotoCalibration','dimensionChecks','reviewViews','connectors']:m.pop(key,None)
(dest/'model.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');report={'modelSha256':hashlib.sha256((dest/'model.json').read_bytes()).hexdigest(),'geometrySha256':hashlib.sha256(stored).hexdigest(),'selectedNativeEntities':len(selected),'selectedNativeEffectiveTriangles':sum(audit['parts'][i]['effectiveTriangles']for i in selected),'excludedUnfittedNativeComponents':sorted(excluded),'rawAll1218SupplyPreservedSeparately':True,'stockSourcePhotoId':'lilygo-t-eth-lite-official-photo-0','activeReferencePhotos':['reference-0.jpg'],'legacyWrongVariantReferencePhotosRemainRawButInactive':['reference-1.jpg','reference-2.jpg'],'bodyParts':len(parts),'allTriangles':len(v)//3,'copperPhysicalPads':42,'copperVisibleSurfaces':84,'materialAppearanceEstimates':materialDecisions,'allNativePortGeometryUnchanged':True,'sourceCapsOnlyRuntimeBootBound':True,'noLiveDebugPanelOrUsbInvented':True,'isAcceptedStage':False};(r/'bareboard-native-draft-build.json').write_text(json.dumps(report,indent=2)+'\n');print('ETH native1197selected',len(parts),'parts',len(v)//3,'triangles,84DXFcopper surfaces; no physical/electricalpromotion')
