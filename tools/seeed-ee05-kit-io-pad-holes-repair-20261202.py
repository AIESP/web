#!/usr/bin/env python3
"""Restore actual DNP plated holes and observation anchors, not pin bodies."""
import argparse,base64,copy,hashlib,importlib.util,json,math,pathlib,shutil
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
t=read(e/'ee05-kit-io-targets.json');pid=t['productId'];folder=root/'web/platform/assets'/pid;existing=read(e/'ee05-kit-io-change-plan.json')if(e/'ee05-kit-io-change-plan.json').exists()else{};am={x['path']:x['afterSha256']for x in existing.get('files',[])}
for f in t['baselineFiles']:
 assert sha(root/f['path'])in[f['sha256'],am.get(f['path'])],f['path']
 if f['path'].endswith(('model.json','model-plan.json','source-manifest.json')):
  p=e/'baseline'/f['path'];p.parent.mkdir(parents=True,exist_ok=True)
  if not p.exists():assert sha(root/f['path'])==f['sha256'];shutil.copyfile(root/f['path'],p)
  assert sha(p)==f['sha256']
for f in t['sourceTools']:assert sha(root/f['path'])==f['sha256']
def module(name,file):
 spec=importlib.util.spec_from_file_location(name,root/file);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
pcb=module('pcb_source','tools/derive-seeed-pcb-plans.py');build=module('source_mesh','tools/build-seeed-models.py');base=e/'baseline/web/platform/assets'/pid;old=read(base/'model.json');m=copy.deepcopy(old);plan=read(base/'model-plan.json');sources=read(base/'source-manifest.json');tree=pcb.parse((root/'web/platform/assets'/t['pcbOwnerId']/'source.kicad_pcb').read_text());origin=np.array(plan['pcbDerivation']['sourceCoordinatesOriginMm']);boardMatrix=np.array(next(p for p in plan['parts']if p['name']=='pcb-front-pads').get('matrixRows',plan['matrixRows']));assert np.allclose(boardMatrix[:3,:3],np.eye(3))and abs(boardMatrix[2,3])<1e-9;boardShift=boardMatrix[:3,3];thickness=next(p for p in plan['parts']if p['name']=='pcb-main')['geometry']['thicknessMm'];assert abs(thickness-1.6)<1e-9;rows=[]
for f in pcb.elems(tree,'footprint'):
 props={p[1]:p[2]for p in pcb.elems(f,'property')};ref=props.get('Reference')
 if ref not in t['footprintReferences']:continue
 assert'dnp'in pcb.one(f,'attr',[]);at=list(map(float,pcb.one(f,'at')));theta=math.radians(at[2]);pads=[]
 for p in pcb.elems(f,'pad'):
  assert p[2]=='thru_hole'and p[3]in['rect','circle'];u,v=map(float,pcb.one(p,'at')[:2]);native=[at[0]+math.cos(theta)*u+math.sin(theta)*v,at[1]-math.sin(theta)*u+math.cos(theta)*v];localxy=[origin[1]-native[1],origin[0]-native[0]];xy=(np.array(localxy)+boardShift[:2]).tolist();size=list(map(float,pcb.one(p,'size')));drill=float(pcb.one(p,'drill')[0]);assert np.allclose(size,t['sourceOuterPadSizeMm'])and abs(drill-t['sourceDrillDiameterMm'])<1e-9;pads.append({'padId':p[1],'shape':p[3],'sourceLocalAtMm':[u,v],'sourceNativeAtMm':native,'modelCenterXYMm':xy,'localBoardCenterXYMm':localxy,'sizeMm':size,'drillDiameterMm':drill,'layers':pcb.one(p,'layers')})
 assert len(pads)==t['padCountEachRow'];assert all(abs(np.linalg.norm(np.array(pads[i+1]['modelCenterXYMm'])-pads[i]['modelCenterXYMm'])-t['pitchMm'])<1e-8 for i in range(6));rows.append({'reference':ref,'value':props['Value'],'sourceFootprint':f[1],'sourceAtMm':at,'dnp':True,'pads':pads})
assert len(rows)==2;allpads=[p for row in rows for p in row['pads']];oldbin=(folder/'geometry.bin').read_bytes()
if hashlib.sha256(oldbin).hexdigest()!=old['artifacts']['geometry.bin']:
 current=read(folder/'model.json');fixture=read(e/'ee05-kit-io-negative-cap-fixture.json');assert hashlib.sha256(oldbin).hexdigest()==current['artifacts']['geometry.bin'];restoredAll=bytearray(fixture['beforeGeometryBytes'])
 for beforepart in old['parts']:
  cp=next(p for p in current['parts']if p['name']==beforepart['name']);raw=oldbin[cp['byteOffset']:cp['byteOffset']+cp['vertexCount']*24]
  if cp['name']=='pcb-front-pads':
   cap=np.frombuffer(base64.b64decode(fixture['removedTriangleBytesBase64']),dtype='<f4').reshape(-1,3,6);remaining=np.frombuffer(raw,dtype='<f4').reshape(-1,3,6);index=set(fixture['removedTriangleIndices']);oldfront=np.empty((fixture['oldFrontPartTriangleCount'],3,6),dtype='<f4');ci=ki=0
   for i in range(len(oldfront)):
    if i in index:oldfront[i]=cap[ci];ci+=1
    else:oldfront[i]=remaining[ki];ki+=1
   assert ci==len(cap)and ki==len(remaining);raw=oldfront.tobytes()
  restoredAll[beforepart['byteOffset']:beforepart['byteOffset']+len(raw)]=raw
 for gap in fixture.get('unreferencedGeometryRanges',[]):
  raw=base64.b64decode(gap['bytesBase64']);restoredAll[gap['byteOffset']:gap['byteOffset']+len(raw)]=raw
 oldbin=bytes(restoredAll)
assert hashlib.sha256(oldbin).hexdigest()==old['artifacts']['geometry.bin'];part=next(p for p in old['parts']if p['name']=='pcb-front-pads');tri=np.frombuffer(oldbin[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],dtype='<f4').reshape(-1,3,6);remove=np.zeros(len(tri),bool);removals=[]
for pad in allpads:
 c=np.array([*pad['modelCenterXYMm'],thickness/2+t['padRenderThicknessMm']/2]);ext=np.array([*pad['sizeMm'],t['padRenderThicknessMm']])/2;selected=np.all((tri[:,:,:3]>=c-ext-5e-6)&(tri[:,:,:3]<=c+ext+5e-6),axis=(1,2));assert selected.sum()==12,'Expected the exact old solid pad cap';assert not np.any(remove&selected);remove|=selected;removals.append({'centerMm':c.tolist(),'oldTriangles':int(selected.sum())})
assert remove.sum()==168;kept=tri[~remove].astype('<f4').tobytes();frontplan=next(p for p in plan['parts']if p['name']=='pcb-front-pads');boxes=frontplan['geometry']['boxes'];retain=[b for b in boxes if not any(np.allclose(b['centerMm'][:2],p['localBoardCenterXYMm'],atol=1e-7)and np.allclose(b['sizeMm'][:2],p['sizeMm'])for p in allpads)];assert len(boxes)-len(retain)==14;frontplan['geometry']['boxes']=retain
blob=bytearray();preserved=[]
for p in m['parts']:
 before=next(q for q in old['parts']if q['name']==p['name']);raw=oldbin[before['byteOffset']:before['byteOffset']+before['vertexCount']*24];new=kept if p['name']=='pcb-front-pads'else raw;p['byteOffset']=len(blob);p['vertexCount']=len(new)//24;arr=np.frombuffer(new,dtype='<f4').reshape(-1,6);p['boundsMm']=[arr[:,:3].min(0).astype(float).tolist(),arr[:,:3].max(0).astype(float).tolist()];blob.extend(new);preserved.append({'part':p['name'],'beforeSha256':hashlib.sha256(raw).hexdigest(),'afterSha256':hashlib.sha256(new).hexdigest(),'unchanged':p['name']!='pcb-front-pads'})
newparts=[];newanchors=[]
for row in rows:
 ref=row['reference'];aid='io-'+ref.lower()+'-pads';frontnames=[]
 for pad in row['pads']:
  cx,cy=pad['modelCenterXYMm'];sx,sy=pad['sizeMm'];radius=pad['drillDiameterMm']/2;outline=[[-sx/2,-sy/2],[sx/2,-sy/2],[sx/2,sy/2],[-sx/2,sy/2]]if pad['shape']=='rect'else[[sx/2*math.cos(k*math.pi/32),sy/2*math.sin(k*math.pi/32)]for k in range(64)]
  geometry={'shape':'plate','outlineMm':outline,'holes':[{'centerMm':[0,0],'radiusMm':radius}],'thicknessMm':t['padRenderThicknessMm']};mesh=build.procedural_mesh(geometry)
  for side,sign in[('front',1),('back',-1)]:
   assert'*.Cu'in pad['layers'];name=f'{aid}-{pad["padId"]}-{side}';v=mesh.copy();v.apply_translation([cx,cy,sign*(thickness/2+t['padRenderThicknessMm']/2)]);arr=np.concatenate((v.triangles,np.repeat(v.face_normals[:,None,:],3,axis=1)),axis=2).astype('<f4').reshape(-1,6);assert np.isfinite(arr).all();notes='Source DNP footprint: bare copper annulus around actual0.889mm drilled hole, not populated pin/header. Copper visual thickness0.035mm retained from previous preview, not a newly measured stack thickness.';record={'name':name,'role':'component','color':part['color'],'sourceFile':'../'+t['pcbOwnerId']+'/source.kicad_pcb','sourceComponents':[],'sourceFootprint':ref,'sourcePadId':pad['padId'],'sourceSide':side,'byteOffset':len(blob),'vertexCount':len(arr),'boundsMm':[arr[:,:3].min(0).astype(float).tolist(),arr[:,:3].max(0).astype(float).tolist()],'basis':'manufacturer-PCB-pad-and-drill-XY','sourceIds':['pcb-layout','ee05-pin-png'],'notes':notes};blob.extend(arr.tobytes());m['parts'].append(record);matrix=np.eye(4);matrix[:3,3]=[cx,cy,sign*(thickness/2+t['padRenderThicknessMm']/2)];plan['parts'].append({'name':name,'role':'component','color':part['color'],'matrixRows':matrix.tolist(),'geometry':copy.deepcopy(geometry),'basis':record['basis'],'sourceIds':record['sourceIds'],'sourceFootprint':ref,'sourcePadId':pad['padId'],'sourceSide':side,'notes':notes});newparts.append(name)
   if side=='front':frontnames.append(name)
 center=np.mean([p['modelCenterXYMm']for p in row['pads']],axis=0);tangent=np.array(row['pads'][-1]['modelCenterXYMm'])-row['pads'][0]['modelCenterXYMm'];tangent=tangent/np.linalg.norm(tangent);samples=[]
 for p in row['pads']:
  r0=(p['drillDiameterMm']/2+min(p['sizeMm'])/2)/2
  for x,y in[(r0,0),(-r0,0),(0,r0),(0,-r0)]:samples.append([p['modelCenterXYMm'][0]+x,p['modelCenterXYMm'][1]+y,thickness/2+t['padRenderThicknessMm']])
 anchor={'id':aid,'type':'2.54mm-solder-pad-row','parentPart':frontnames[3],'positionMm':[float(center[0]),float(center[1]),thickness/2+t['padRenderThicknessMm']],'normal':[0,0,1],'tangent':[float(tangent[0]),float(tangent[1]),0],'mouthViewSamplesMm':samples,'sourceIds':['pcb-layout','ee05-pin-png','ee05-extension-io-wiki'],'allowConnections':False,'basis':'manufacturer-PCB-seven-exposed-plated-holes-and-same-SKU-unpopulated-photo','notes':f'{ref}:7bare plated holes at2.54mm pitch. Source marks headerDNP and photos show unpopulated holes; no male pins, connector mating or electrical routing added.28sample points are actual source annulus mids, not invented9point lip grid.'};newanchors.append(anchor)
assert not any(a['id']in{x['id']for x in old['connectorAnchors']}for a in newanchors);m['connectorAnchors']+=newanchors;receipt=read(e/'ee05-kit-io-wiki-receipt.json');receipt['notes']='Official Extension IO Port section. Source pad geometry and DNP state are in manufacturer PCB, photo confirms unpopulated rows. Mechanical observation only.'
for arr in[sources,plan['sources'],m['provenance']['sources']]:assert receipt['id']not in{x['id']for x in arr};arr.append(copy.deepcopy(receipt))
note='J2/J4 DNP rows retain no pin bodies. Previous simplified copper boxes capped14actualPCBdrills; only those caps replaced by source annuli on both*.Cu surfaces. Pad visual thickness.035mm retained estimate, actual plating thickness/finish, solderability, pin functions and mating unverified.'
for obj in[m,plan]:obj['limitations'].append(note)
dest=e/'payload/web/platform/assets'/pid;dest.mkdir(parents=True,exist_ok=True);(dest/'geometry.bin').write_bytes(blob);m['artifacts']['geometry.bin']=sha(dest/'geometry.bin');write(dest/'model-plan.json',plan);write(dest/'source-manifest.json',sources);m['artifacts']['model-plan.json']=sha(dest/'model-plan.json');m['artifacts']['source-manifest.json']=sha(dest/'source-manifest.json');write(dest/'model.json',m);covered=np.zeros(len(oldbin),bool)
for q in old['parts']:covered[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]=True
unused=[];at=0
while at<len(oldbin):
 if covered[at]:at+=1;continue
 start=at
 while at<len(oldbin)and not covered[at]:at+=1
 unused.append({'byteOffset':start,'bytesBase64':base64.b64encode(oldbin[start:at]).decode()})
negative={'unreferencedGeometryRanges':unused,'beforeGeometryBytes':len(oldbin),'beforeGeometrySha256':hashlib.sha256(oldbin).hexdigest(),'oldFrontPartTriangleCount':len(tri),'removedTriangleIndices':np.flatnonzero(remove).tolist(),'removedTriangleBytesBase64':base64.b64encode(tri[remove].astype('<f4').tobytes()).decode(),'method':'All other originalpartbytes preserved; reinsert these14removed36vertex caps at exacttriangleindices to reconstruct strictoriginalgeometry. No fulloldgeometryduplicate.'};write(e/'ee05-kit-io-negative-cap-fixture.json',negative);write(e/'ee05-kit-io-source-registration.json',{'schemaVersion':1,'productId':pid,'sourceBoardMatrixRows':boardMatrix.tolist(),'sourcePCBOriginMm':origin.tolist(),'mapping':'modelX=originY-nativeY,modelY=originX-nativeX; exact KiCad footprint rotation retained','rows':rows,'padCapRemovals':removals,'newCopperParts':newparts,'newAnchors':newanchors,'unchangedNativeParts':preserved,'oldParts':len(old['parts']),'newParts':len(m['parts']),'beforeGeometrySha256':hashlib.sha256(oldbin).hexdigest(),'afterGeometrySha256':sha(dest/'geometry.bin'),'beforeGeometryBytes':len(oldbin),'afterGeometryBytes':len(blob),'physicalBodyNotAddedForDNP':True,'limits':[note,'Full physicalpackageheights/sameviewboard/USBapprox remain unresolved.']});files=[{'path':'web/platform/assets/'+pid+'/'+f,'beforeSha256':sha(base/f)if f!='geometry.bin'else hashlib.sha256(oldbin).hexdigest(),'afterSha256':sha(dest/f)}for f in['model.json','model-plan.json','source-manifest.json','geometry.bin']];write(e/'ee05-kit-io-change-plan.json',{'schemaVersion':1,'baselineCoreCommit':t['baselineCoreCommit'],'baselineSeeedMaterialHead':t['baselineSeeedMaterialHead'],'productId':pid,'files':files,'unchangedFiles':[f for f in t['baselineFiles']if f['path'].endswith('source.kicad_pcb')],'catalogChanges':[{'operation':'appendInterface','productId':pid,'value':{'id':a['id'],'type':a['type'],'name':a['id'].upper()+' unpopulated7hole IO row','external':True,'pins':[],'modelAnchorId':a['id'],'sourceIds':a['sourceIds'],'notes':a['notes']}}for a in newanchors],'status':'source-IO-holes-and-observation-anchors-candidate-reviewed','scope':'EE05kit-translated-board14copperholes+2observationanchors-only','excluded':['No maleheaderpopulatedbody','SourceAA/glass/controllerpose/UNKNOWN/inspectiongroups unchanged','Firmware/electrical/mating or fullboardmechanicalcertification']});print(json.dumps({'holesUncapped':14,'newCopperSurfaceParts':len(newparts),'anchors':len(newanchors),'beforeBytes':len(oldbin),'afterBytes':len(blob),'parts':len(m['parts'])}))
