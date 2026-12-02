#!/usr/bin/env python3
"""Translated EE04 kit J5 jumper and J4 DNP pad repair; no runtime changes."""
import argparse,base64,copy,hashlib,importlib.util,json,math,pathlib,shutil
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve()
read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def module(n,f):
 s=importlib.util.spec_from_file_location(n,root/f);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
t=read(e/'targets.json');pid=t['productId'];folder=root/'web/platform/assets'/pid;base=e/'baseline/web/platform/assets'/pid;dest=e/'payload/web/platform/assets'/pid
existing=read(e/'change-plan.json')if(e/'change-plan.json').exists()else{};afterHashes={f['path']:f['afterSha256']for f in existing.get('files',[])}
assetFiles=[f for f in t['baselineFiles']if f['path']in afterHashes]
if assetFiles:
 assert all(sha((root/f['path']).read_bytes())==f['sha256']for f in assetFiles)or all(sha((root/f['path']).read_bytes())==afterHashes[f['path']]for f in assetFiles),'Mixed/unknown source snapshot rejected'
for f in t['baselineFiles']:
 assert sha((root/f['path']).read_bytes())in[f['sha256'],afterHashes.get(f['path'])],f['path']
 if pathlib.Path(f['path']).name in ['model.json','model-plan.json','source-manifest.json']:
  q=e/'baseline'/f['path'];q.parent.mkdir(parents=True,exist_ok=True)
  if not q.exists():shutil.copyfile(root/f['path'],q)
  assert sha(q.read_bytes())==f['sha256']
for f in t['sourceTools']:assert sha((root/f['path']).read_bytes())==f['sha256']
pcb=module('ee04pcb','tools/derive-seeed-pcb-plans.py');build=module('ee04mesh','tools/build-seeed-models.py');old=read(base/'model.json');m=copy.deepcopy(old);plan=read(base/'model-plan.json');sources=read(base/'source-manifest.json');origin=plan['pcbDerivation']['sourceCoordinatesOriginMm'];owner=root/'web/platform/assets'/t['pcbOwnerId'];boardM=np.array(next(p for p in plan['parts']if p['name']=='pcb-front-pads').get('matrixRows',plan['matrixRows']));assert np.allclose(boardM[:3,:3],np.eye(3))and abs(boardM[2,3])<1e-9;shift=boardM[:3,3];tree=pcb.parse((owner/'source.kicad_pcb').read_text());fps={}
for f in pcb.elems(tree,'footprint'):
 props={p[1]:p[2]for p in pcb.elems(f,'property')};ref=props.get('Reference')
 if ref not in ['J4','J5']:continue
 at=list(map(float,pcb.one(f,'at')));theta=math.radians(at[2]);pads=[]
 for p in pcb.elems(f,'pad'):
  assert p[2]=='thru_hole';u,v=map(float,pcb.one(p,'at')[:2]);nx=at[0]+math.cos(theta)*u+math.sin(theta)*v;ny=at[1]-math.sin(theta)*u+math.cos(theta)*v;pads.append({'padId':p[1],'shape':p[3],'localBoardCenterXYMm':[origin[1]-ny,origin[0]-nx],'modelCenterXYMm':[origin[1]-ny+shift[0],origin[0]-nx+shift[1]],'sizeMm':list(map(float,pcb.one(p,'size'))),'drillDiameterMm':float(pcb.one(p,'drill')[0]),'layers':pcb.one(p,'layers')})
 fps[ref]={'reference':ref,'footprint':f[1],'value':props['Value'],'description':props['Description'],'sourceAtMm':at,'dnp':'dnp'in pcb.one(f,'attr',[]),'pads':pads}
assert fps['J4']['dnp'] and not fps['J5']['dnp'];assert len(fps['J5']['pads'])==3 and len(fps['J4']['pads'])==2
assert fps['J5']['value']=='PH-2.54-3A-PW';assert all(abs(p['drillDiameterMm']-1.1)<1e-9 for p in fps['J4']['pads']);assert all(abs(p['drillDiameterMm']-.889)<1e-9 for p in fps['J5']['pads'])
oldbin=(folder/'geometry.bin').read_bytes()
if sha(oldbin)!=old['artifacts']['geometry.bin']:
 current=read(folder/'model.json');fix=read(e/'negative-fixture.json');assert sha(oldbin)==current['artifacts']['geometry.bin'];restoredAll=bytearray(fix['beforeGeometryBytes']);caps=base64.b64decode(fix['removedCapBytesBase64']);indices=set(fix['removedTriangleIndices'])
 for bp in old['parts']:
  if bp['name']in fix['removedPartBytesBase64']:raw=base64.b64decode(fix['removedPartBytesBase64'][bp['name']])
  else:
   ap=next(p for p in current['parts']if p['name']==bp['name']);raw=oldbin[ap['byteOffset']:ap['byteOffset']+ap['vertexCount']*24]
   if bp['name']=='pcb-front-pads':
    restored=bytearray();ci=ki=0
    for i in range(fix['oldFrontTriangleCount']):
     if i in indices:restored.extend(caps[ci*72:(ci+1)*72]);ci+=1
     else:restored.extend(raw[ki*72:(ki+1)*72]);ki+=1
    assert ci*72==len(caps)and ki*72==len(raw);raw=bytes(restored)
  restoredAll[bp['byteOffset']:bp['byteOffset']+len(raw)]=raw
 for gap in fix.get('unreferencedGeometryRanges',[]):
  raw=base64.b64decode(gap['bytesBase64']);restoredAll[gap['byteOffset']:gap['byteOffset']+len(raw)]=raw
 oldbin=bytes(restoredAll)
assert sha(oldbin)==old['artifacts']['geometry.bin'];front=next(p for p in old['parts']if p['name']=='pcb-front-pads');tri=np.frombuffer(oldbin[front['byteOffset']:front['byteOffset']+front['vertexCount']*24],dtype='<f4').reshape(-1,3,6);remove=np.zeros(len(tri),bool)
for p in fps['J4']['pads']:
 c=np.array([*p['modelCenterXYMm'],.8175]);ext=np.array([*p['sizeMm'],.035])/2;selected=np.all((tri[:,:,:3]>=c-ext-5e-6)&(tri[:,:,:3]<=c+ext+5e-6),axis=(1,2));assert selected.sum()==12;remove|=selected
assert remove.sum()==24;kept=tri[~remove].astype('<f4').tobytes();frontplan=next(p for p in plan['parts']if p['name']=='pcb-front-pads');boxes=frontplan['geometry']['boxes'];retain=[b for b in boxes if not any(np.allclose(b['centerMm'][:2],p['localBoardCenterXYMm'],atol=1e-7)and np.allclose(b['sizeMm'][:2],p['sizeMm'])for p in fps['J4']['pads'])];assert len(boxes)-len(retain)==2;frontplan['geometry']['boxes']=retain
# Original meshes contain baked source coordinates; keep every untouched part's bytes exact.
blob=bytearray();preserved=[];removed={};originalparts=copy.deepcopy(m['parts']);m['parts']=[]
for p in originalparts:
 raw=oldbin[p['byteOffset']:p['byteOffset']+p['vertexCount']*24]
 if p['name']=='component-j5':removed[p['name']]=base64.b64encode(raw).decode();continue
 new=kept if p['name']=='pcb-front-pads'else raw;p['byteOffset']=len(blob);p['vertexCount']=len(new)//24;arr=np.frombuffer(new,dtype='<f4').reshape(-1,6);p['boundsMm']=[arr[:,:3].min(0).tolist(),arr[:,:3].max(0).tolist()];blob.extend(new);m['parts'].append(p);preserved.append({'name':p['name'],'beforeSha256':sha(raw),'afterSha256':sha(new),'unchanged':p['name']!='pcb-front-pads'})
plan['parts']=[p for p in plan['parts']if p['name']!='component-j5'];newparts=[]
def add(name,geometry,color,notes,ref,sourceIds,basis):
 mesh=build.procedural_mesh(geometry);arr=np.concatenate((mesh.triangles,np.repeat(mesh.face_normals[:,None,:],3,axis=1)),axis=2).astype('<f4').reshape(-1,6);assert np.isfinite(arr).all();record={'name':name,'role':'component','color':color,'basis':basis,'sourceIds':sourceIds,'footprintReference':ref,'sourceFile':'../'+t['pcbOwnerId']+'/source.kicad_pcb','sourceComponents':[],'notes':notes,'byteOffset':len(blob),'vertexCount':len(arr),'boundsMm':[arr[:,:3].min(0).tolist(),arr[:,:3].max(0).tolist()]};blob.extend(arr.tobytes());m['parts'].append(record);plan['parts'].append({'name':name,'role':'component','color':color,'geometry':copy.deepcopy(geometry),'basis':basis,'sourceIds':sourceIds,'footprintReference':ref,'notes':notes});newparts.append(name)
def box(size,center):return{'sizeMm':size,'centerMm':center,'rotationZRadians':0}
sids=['pcb-layout','ee04-overview-png','ee04-jumper-36-png','ee04-jumper-37-png','ee04-jumper-wiki'];px,py=fps['J5']['pads'][1]['modelCenterXYMm'];z=1.8;pin=.6
note='J5 PH-2.54-3A-PW is a populated3pin right-angle display-select jumper, not a third FPC socket.2.54mm pitch and padcentres come from V1.2 PCB; freelead projection6.6mm follows F.Fab line. Blackbase offset/width,0.6mm squarepins,retained2mm height and hiddenlegs are photo/preview estimates (XY±0.5mm,Z±0.5mm,hiddenleg±1.5mm), not retrieved partCAD. F.Fab full boundingrectangle includes pinprojection and must not be treated as solidpackage body.'
# A short black insulator at the solder-leg row; separate three horizontal leads and legs.
add('component-j5',{'shape':'boxes','boxes':[box([1.8,7.62,2],[px-.2,py,1.8])]},'#252726',note,'J5',sids,'manufacturer-PCB-pitch-and-same-SKU-photo-estimated-package')
pinboxes=[]
for p in fps['J5']['pads']:
 x,y=p['modelCenterXYMm'];pinboxes+=[box([6.6,pin,pin],[x-3.3,y,z]),box([pin,pin,4.0],[x,y,-.2])]
add('j5-header-pins',{'shape':'boxes','boxes':pinboxes},'#b8b8af',note,'J5',sids,'manufacturer-PCB-pad-row-F.Fab-lead-projection-photo-estimated-Z-section')
# Keep the photo's 50-pin-side removable shunt as a visibly separate hollow component.
# This is a source-photo pose, not a simulated electrical selection or assembly certification.
covered=t['shuntCoveredPadIds'];free=t['shuntFreePadId'];ycap=float(np.mean([p['modelCenterXYMm'][1]for p in fps['J5']['pads']if p['padId']in covered]));lo,hi=px-7.2,px-3.5;length=hi-lo;cx=(lo+hi)/2;cy=ycap;outerY=5.0;outerZ=2.1;wall=.35
capboxes=[box([length,wall,outerZ],[cx,cy+(outerY-wall)/2,z]),box([length,wall,outerZ],[cx,cy-(outerY-wall)/2,z]),box([length,outerY-2*wall,wall],[cx,cy,z+(outerZ-wall)/2]),box([length,outerY-2*wall,wall],[cx,cy,z-(outerZ-wall)/2]),box([wall,outerY-2*wall,outerZ-2*wall],[lo+wall/2,cy,z])]
capnote='Separate hollow2pin shunt: official36/overview shows50-pin-side placement;37shows24-pin-side. This kit selects the source-photo side specified in targets, with no electrical simulation. External3.7×5.0×2.1mm and wall0.35mm are photo estimates, internalcontacts unknown; pose is visual only and does not grant electric/firmware selection. No 50/24 pin setting is inferred for running firmware.'
add('j5-shunt-cap',{'shape':'boxes','boxes':capboxes},'#292b29',capnote,'J5',sids,'same-SKU-photo-estimated-removable-jumper-cap')
# J4 DNP means no header body. New official36/37 photos independently show open holes.
j4names=[];j4samples=[]
for p in fps['J4']['pads']:
 x,y=p['modelCenterXYMm'];sx,sy=p['sizeMm'];outline=[[-sx/2,-sy/2],[sx/2,-sy/2],[sx/2,sy/2],[-sx/2,sy/2]]if p['shape']=='rect'else[[sx/2*math.cos(k*math.pi/32),sy/2*math.sin(k*math.pi/32)]for k in range(64)]
 for side,sign in [('front',1),('back',-1)]:
  g={'shape':'plate','outlineMm':[[a+x,b+y]for a,b in outline],'holes':[{'centerMm':[x,y],'radiusMm':p['drillDiameterMm']/2}],'thicknessMm':.035};mesh=build.procedural_mesh(g);mesh.apply_translation([0,0,sign*.8175]);arr=np.concatenate((mesh.triangles,np.repeat(mesh.face_normals[:,None,:],3,axis=1)),axis=2).astype('<f4').reshape(-1,6);name=f'j4-pads-{p["padId"]}-{side}';record={'name':name,'role':'component','color':front['color'],'basis':'manufacturer-PCB-pad-and-drill-XY','sourceIds':sids,'footprintReference':'J4','sourceFile':'../'+t['pcbOwnerId']+'/source.kicad_pcb','sourceComponents':[],'byteOffset':len(blob),'vertexCount':len(arr),'boundsMm':[arr[:,:3].min(0).tolist(),arr[:,:3].max(0).tolist()],'notes':'DNP2pad row; outer1.651mm,drill1.1mm fromPCB.0.035mm copper visualization estimate; no populatedheader or NFCfunction.'};blob.extend(arr.tobytes());m['parts'].append(record);matrix=np.eye(4);matrix[2,3]=sign*.8175;plan['parts'].append({**{k:record[k]for k in ['name','role','color','basis','sourceIds','footprintReference','notes']},'matrixRows':matrix.tolist(),'geometry':g});newparts.append(name)
  if side=='front':j4names.append(name)
 mid=(.55+.8255)/2
 for dx,dy in[(mid,0),(-mid,0),(0,mid),(0,-mid)]:j4samples.append([x+dx,y+dy,.835])
anchors=copy.deepcopy(old['connectorAnchors']);j5=next(p for p in anchors if p['id']=='j5');j5.update({'type':'2.54mm-3pin-jumper','parentPart':'j5-header-pins','positionMm':[px-6.6,py,z],'normal':[-1,0,0],'tangent':[0,1,0],'mouthViewSamplesMm':[[px-6.6,next(p for p in fps['J5']['pads']if p['padId']==free)['modelCenterXYMm'][1],z]],'sourceIds':sids,'basis':'manufacturer-PCB-F.Fab-lead-end-and-official-photo-right-angle-direction-estimated-Z','notes':note+' Anchor is3pin tip-row centre; singlefocus sample is the actual uncovered pin tip for the declared photo-side shunt pose. Covered2pin tip targets remain blocked by the realshunt; no fabricated9samples.'})
j4={'id':'j4-pads','type':'2.54mm-solder-pad-row','parentPart':j4names[0],'positionMm':[float(np.mean([p['modelCenterXYMm'][0]for p in fps['J4']['pads']])),float(np.mean([p['modelCenterXYMm'][1]for p in fps['J4']['pads']])),.835],'normal':[0,0,1],'tangent':[0,1,0],'mouthViewSamplesMm':j4samples,'sourceIds':sids,'allowConnections':False,'basis':'manufacturer-PCB-DNP-drills-and-official-photo-unpopulated-holes','notes':'J4 two bare platedholes,1.1mm drills/1.651mm pads/2.54mm pitch. Annotatedphoto says NFC Antenna Pins but official EE04wiki explicitly says this ESP32-S3 version does not support NFC. Observation only; no populatedheader, wiring, mating or NFC runtime added.'};anchors.append(j4);m['connectorAnchors']=anchors
for name in ['ee04-wiki-receipt.json','ee04-jumper-36-receipt.json','ee04-jumper-37-receipt.json']:
 rec=read(e/name);rec['kind']='manufacturer-specification'if'wiki'in name else'official-reference-photo'
 for arr in [sources,plan['sources'],m['provenance']['sources']]:assert rec['id']not in{x['id']for x in arr};arr.append(copy.deepcopy(rec))
limits=[note,capnote,'J4 oldsolidcoppercaps removed only at2sourceDNPdrills; copper0.035mm/finish estimates, not actualplatingcertification. Officialwiki explicitly noNFC despite annotatedlabel. All other nativeparts,framebuffer,panel pose,USBestimate and moduleUNKNOWN retained. Fullboard/package/remainingFPC mechanicalreview remains incomplete.']
for obj in[m,plan]:obj['limitations']+=limits
dest.mkdir(parents=True,exist_ok=True);(dest/'geometry.bin').write_bytes(blob);write(dest/'model-plan.json',plan);write(dest/'source-manifest.json',sources)
for f in ['geometry.bin','model-plan.json','source-manifest.json']:m['artifacts'][f]=sha((dest/f).read_bytes())
write(dest/'model.json',m);intervals=sorted((p['byteOffset'],p['byteOffset']+p['vertexCount']*24)for p in old['parts']);gaps=[];end=0
for start,stop in intervals:
 if start>end:gaps.append({'byteOffset':end,'bytesBase64':base64.b64encode(oldbin[end:start]).decode()})
 end=max(end,stop)
if end<len(oldbin):gaps.append({'byteOffset':end,'bytesBase64':base64.b64encode(oldbin[end:]).decode()})
write(e/'negative-fixture.json',{'unreferencedGeometryRanges':gaps,'oldFrontTriangleCount':len(tri),'removedTriangleIndices':np.flatnonzero(remove).tolist(),'removedCapBytesBase64':base64.b64encode(tri[remove].tobytes()).decode(),'removedPartBytesBase64':removed,'beforeGeometrySha256':sha(oldbin),'beforeGeometryBytes':len(oldbin),'method':'Reinsert exact2caps and originalJ5box; all otherpartbytes unchanged. No fulloldbinary.'})
write(e/'source-registration.json',{'schemaVersion':1,'productId':pid,'sourceOriginMm':origin,'footprints':fps,'sourcePCBsha256':sha((owner/'source.kicad_pcb').read_bytes()),'sourceBoardMatrixRows':boardM.tolist(),'sourceFfabJ5LeadIntervalRelativePadMm':[-6.6,-1.2],'sourceFfabJ5RectangleMm':[[-3.6,-3.81],[-1.1,3.81]],'sourceFfabEnvelopeIsNotExactPackage':True,'j5PinSizeMm':pin,'j5PinZMm':z,'j5LeadTipXmm':px-6.6,'shuntCoveredPadIds':covered,'shuntFreePadId':free,'j4CopperSurfaceZMm':.835,'replacedAnchors':[j5],'addedAnchors':[j4],'newParts':newparts,'unchangedNativeParts':preserved,'limits':limits})
files=[{'path':'web/platform/assets/'+pid+'/'+f,'beforeSha256':sha((base/f).read_bytes())if f!='geometry.bin'else sha(oldbin),'afterSha256':sha((dest/f).read_bytes())}for f in ['model.json','model-plan.json','source-manifest.json','geometry.bin']]
write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'baselineCoreCommit':t['baselineCoreCommit'],'baselineSeeedMaterialHead':t['baselineSeeedMaterialHead'],'files':files,'unchangedFiles':[f for f in t['baselineFiles']if pathlib.Path(f['path']).name in ['source.kicad_pcb','ee04-front.jpg','ee04-overview.png']],'catalogChanges':[{'operation':'set-interface-fields','productId':pid,'interfaceId':'j5','fields':{'type':j5['type'],'name':'Display Select · 3针直角跳线（观察）','modelAnchorId':'j5','sourceIds':sids,'notes':j5['notes']}},{'operation':'appendInterface','productId':pid,'value':{'id':j4['id'],'type':j4['type'],'name':'J4 · 未焊接两孔焊盘（观察，EE04不支持NFC）','external':True,'pins':[],'modelAnchorId':j4['id'],'sourceIds':sids,'notes':j4['notes']}}],'scope':'TranslatedEE04kit J5 wronglytypedFPC→source3pinjumper+declaredphoto-sidecap; J4 twoDNPpadholes+observation. PanelAA/pose/inspection unchanged','excluded':limits,'status':'source-J5-jumper-and-J4-DNP-holes-observation-candidate-reviewed'})
print(json.dumps({'geometryBytes':len(blob),'newParts':len(newparts),'anchors':len(anchors),'J5type':j5['type']}))
