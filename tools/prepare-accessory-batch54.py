#!/usr/bin/env python3
"""Compile five explicit source-reviewed plans/knowledge/candidates, optionally build.

Requires freshly acquired exactSKU packets and individually reviewed source-photo
registrations. A missing/hash-mismatched registration fails rather than borrowing
anotherSKU or projecting a whole product onto one generic board plane.
"""
import argparse,datetime,hashlib,importlib.util,json,math,shutil
from urllib.parse import urlsplit
from pathlib import Path
from shapely.geometry import Point,LineString,box
ROOT=Path(__file__).resolve().parents[1]
SPEC=ROOT/'tools/accessory-batch54/specifications.json'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def put(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def module(path,name):
 s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
g=module(ROOT/'tools/accessory-batch54/geometry.py','batch54_geometry')
def face(plan,region,registration,side,top):
 n=registration['photo'];source=next(s for s in plan['provenance']['sources']if s['id']=='photo-'+str(n));assert registration['sourceSha256']==source['sha256'],'Photo registration belongs to different bytes'
 assert len(registration['quadPx'])==4
 bounds=registration.get('boundsMm',[-25.4,-25.4,25.4,25.4]);x0,y0,x1,y1=bounds;w,h=x1-x0,y1-y0;assert w>0 and h>0
 file='pcb-known-'+side+'-rectified.webp';plan['textureSources'].append(dict(file=file,sourceId=source['id'],sourceFile=source['archiveName'],quad=registration['quadPx'],pixels=registration.get('pixels',[1000,1000])))
 for mask in registration.get('excludeMm',[]):
  if mask['kind']=='rect':cut=box(*mask['bounds'])
  elif mask['kind']=='circle':cut=Point(*mask['center']).buffer(mask['radius'],resolution=48)
  elif mask['kind']=='polyline':cut=LineString(mask['points']).buffer(mask['radius'],resolution=12)
  else:raise ValueError('Unknown reviewed photo exclusion shape')
  region=region.difference(cut)
 region=region.simplify(.012,preserve_topology=True).buffer(-.02,resolution=12)
 sign=1 if side=='front'else-1;s=.9998;uv=[sign*s/w,0,.5-sign*s*(x0+x1)/2/w,0,s/h,.5-s*(y0+y1)/2/h];z=top+.012 if side=='front'else top-1.012;g.surface(plan,'pcb-known-'+side,n,region,uv,[0,0,z],side,file)
 plan['photoCalibration']['pcb-known-'+side]=dict(sourceId=source['id'],sourceSha256=source['sha256'],sourceQuadPx=registration['quadPx'],outputBoundsMm=bounds,excludeMm=registration.get('excludeMm',[]),displayClipSimplificationToleranceMm=.012,displayClipEdgeInsetMm=.02,notes='Own exactSKU newly reviewed source. Only photo display clipping simplified0.012mm and edge inset0.02mm to keep triangulated hole boundaries supported, within explicit0.8mm image uncertainty; original source/PCB engineering/native geometry unchanged. Uncalibrated perspective/height/relief; no1:1 optical acceptance.')
def compile_one(spec,cache,registration,output):
 sku,id=spec['sku'],spec['id'];src=cache/sku;raw=json.loads((src/'prepared.json').read_text());reg=registration[sku];assert reg.get('reviewed')is True,'Source and geometry registration must be reviewed before generation';out=output/id;out.mkdir(parents=True,exist_ok=True)
 schema=json.loads((ROOT/'web/platform/schemas/knowledge.schema.json').read_text());source_props=set(schema['$defs']['source']['properties'])if'source'in schema.get('$defs',{})else{'id','title','url','resolvedUrl','status','fetchedAt','mediaType','bytes','sha256','archiveName','kind','revision','notes','license'}
 sources=[];retained=[]
 raw_sources=list(raw['sources']);bindings=reg.get('photoBindings',{})
 if bindings:
  bound={s['id']:s for s in raw_sources};aliases=[]
  for canonical,source_id in bindings.items():
   assert canonical.startswith('photo-')and source_id in bound;aliases.append({**bound[source_id],'id':canonical,'notes':'Reviewed model source alias to '+source_id+'; original source URL/time/SHA/bytes unchanged. No gallery-order inference.'})
  raw_sources=[{**s,'id':'docs-'+s['id']}if s['id']in bindings else s for s in raw_sources]+aliases
 for record in raw_sources:
  s={k:v for k,v in record.items()if k in source_props};path=src/s['archiveName'];assert sha(path)==s['sha256']and path.stat().st_size==s['bytes'],'Original source bytes changed'
  keep=s['kind']in['manufacturer-photo','schematic','dimensional-drawing','repository-tree','license','manufacturer-cad','component-dimensional-drawing','software-source']
  if keep:shutil.copy2(path,out/path.name);retained.append(dict(file=path.name,sha256=s['sha256'],sourceId=s['id']))
  else:s['notes']='Original/receipt retained in caller research cache with originalURL/finalURL/UTC/SHA/bytes; rawHTML and thirdparty manuals/internalFWsource are research-only, not firmware binaries or frozen geometry dependencies.'
  sources.append(s)
 def relevant_link(row):
  u=urlsplit(row['url']);context=(row['heading']+' '+row['label']).lower()
  if u.scheme not in['http','https']:return False
  if u.netloc=='github.com':return u.path.lower().startswith('/m5stack/')and len(u.path.strip('/').split('/'))>=2
  return any(word in context for word in['schematic','model size','datasheet','arduino','firmware','structure','uiflow'])and u.netloc in['docs.m5stack.com','static-cdn.m5stack.com','m5stack-doc.oss-cn-shenzhen.aliyuncs.com','m5stack.oss-cn-shenzhen.aliyuncs.com','uiflow2.readthedocs.io']
 links=[row for row in raw['links']if relevant_link(row)]
 manifest=dict(schemaVersion='1',sku=sku,sources=sources,tables=raw['tables'],links=links,cadPaths=raw['cadPaths'],failedSources=raw.get('failedSources',[]),rawAcquisitionManifestSha256=sha(src/'prepared.json'),notes='Structured public technical acquisition manifest. Unrelated navigation/footer/contact/HTML remains in the research original; original source URL/UTC/bytes/hash and independent files unchanged. No raw source artwork resampling or firmware binary mirror.')
 put(out/'source-inputs.json',manifest);retained.append(dict(file='source-inputs.json',sha256=sha(out/'source-inputs.json'),sourceId='official-docs'))
 dims=spec.get('fullDrawingMm',spec.get('publishedMainMm',spec.get('publishedTableMm')));case=spec.get('caseMm',spec.get('estimatedCaseMm'));notes=['独立外观与接口资料；本SKU客体协议/输入输出/自动插合尚未实现。','Geometry uses exactSKU photographs/dimensions and explicit estimates. WholeSKU nativeCAD not found within reviewed pinnedtree/docs/footprint investigation; no unrelatedUnit/CAD substitution.','Original/gold/transparentpurple case materials are separate from paper/sockets/contacts/PCB/components. PCBUNKNOWN is geometry status, not physicalsilkscreen.','No browser/GPU/WebGL/iframe, physicalhardware/mating, calibrated1:1camera, optical/thermal/RF or guest acceptance.']
 plan=dict(schemaVersion='1',id=id,sku=sku,retainedInputs=retained,geometry=[],derivedParts=[],textureSources=[],referencePhotos=[],presentation=dict(inspectionGroups=[]),photoCalibration={},dimensions=dict(width=dims[0],height=dims[1],depth=dims[2],unit='mm',basis='source-drawing-and-explicit-photo-estimate',sourceId='official-docs',scope='Complete primary module source scope; visible component geometry estimated, no exact mechanical fit.'),sourceCaseDimensionsMm=case,provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit='18de3bb3087ea617c38642ba3eedd10dc9f17cbf',sourceLicense='ExactwholeSKU CAD not located in bounded reviewed sources. Original manufacturer photos/docs and thirdparty references retain their rights; repositoryMIT does not relicense them. M128 supplierCAD reference equivalence unverified and not used as production geometry.',sources=sources),limitations=notes)
 dim_sources=[s for s in sources if s['kind']=='dimensional-drawing'];dim_source=reg.get('dimensionSourceId',next((s['id']for s in dim_sources if s['archiveName'].endswith('.pdf')),dim_sources[0]['id']if dim_sources else'official-docs'));assert dim_source in{s['id']for s in sources};plan['dimensions']['sourceId']=dim_source
 if reg.get('mbusPose'):plan['photoCalibration']['mbusPose']=reg['mbusPose']
 if reg.get('frontPortPose'):plan['photoCalibration']['frontPortPose']=reg['frontPortPose']
 region={'M125':g.rca,'M013-V11':g.fan,'K012-B-V12':g.lan,'M145':g.qr,'M128':g.dmx}[sku](plan,spec)
 # Source-visible details that need newly measured pixel/height evidence remain
 # explicit reviewed inputs, never copied from an unrelated shape or old hash.
 for extra in reg.get('solids',[]):
  assert extra['sourceIds']and all(s in{q['id']for q in sources}for s in extra['sourceIds']);item=dict(extra);item.setdefault('kind','shape');item.setdefault('basis','image-measurement');item.setdefault('material',dict(metalness=0,roughness=.7));plan['geometry'].append(item)
 for override in reg.get('solidOverrides',[]):
  assert override['sourceIds']and all(s in{q['id']for q in sources}for s in override['sourceIds']);item=next(q for q in plan['geometry']if q['name']==override['name']);item.update(override)
 for cut in reg.get('boardCuts',[]):
  assert cut['kind']=='circle';region=region.difference(Point(*cut['center']).buffer(cut['radius'],resolution=32))
 if reg.get('boardCuts'):next(q for q in plan['derivedParts']if q['id']=='pcb-main')['geometry'].update(g.rings(region))
 if reg.get('caseCuts'):next(q for q in plan['geometry']if q['name']=='main-body-shell')['shape']['cuts'].extend(reg['caseCuts'])
 for paper in reg.get('papers',[]):g.label(plan,paper['id'],paper['photo'],paper['quadPx'],paper['sizeMm'],paper['centerMm'],paper['rotation'])
 for part in reg.get('extraDerivedParts',[]):
  assert part['sourceIds']and all(s in{q['id']for q in sources}for s in part['sourceIds']);plan['derivedParts'].append(part)
 names={q['name']for q in plan['geometry']}
 required={'M125':[], 'M013-V11':['stm32','pwm-level-package','fan-4p-seat',*[f'fan-lead-{i}'for i in range(4)]], 'K012-B-V12':[], 'M145':['uart-mode-slide','uart-usb-actuator','tx-dip','rx-dip','pi4io','buck-inductor','qr-buzzer','supply-cap'], 'M128':[]}[sku]
 assert set(required)<=names,'Missing source-visible individually reviewed details: '+str(set(required)-names)

 if reg.get('pcbColor'):
  item=next(q for q in plan['derivedParts']if q['id']=='pcb-main');item['color']=reg['pcbColor'];item['sourceIds']=list(dict.fromkeys([*item['sourceIds'],*reg.get('pcbColorSourceIds',[])]))
 top=spec['pcbTopZ'];face(plan,region,reg['front'],'front',top)
 if reg.get('back'):face(plan,region,reg['back'],'back',top)
 # Rectified photographs of raised packages must use their own supporting
 # geometry and proper height, never the whole-board plane or source frame.
 for part in reg.get('raisedFaces',[]):
  n=part['photo'];source=next(s for s in sources if s['id']=='photo-'+str(n));assert source['sha256']==part['sourceSha256'];file=part['id']+'.webp';plan['textureSources'].append(dict(file=file,sourceId=source['id'],sourceFile=source['archiveName'],quad=part['quadPx'],pixels=part.get('pixels',[400,400])));w,h=part['sizeMm']
  if part.get('shape')=='circle':g.surface(plan,part['id'],n,Point(0,0).buffer(min(w,h)/2,resolution=64),[.9998/w,0,.5,0,.9998/h,.5],part['centerMm'],texture=file,rotation=part.get('rotation',[0,0,0]))
  else:plan['derivedParts'].append(dict(id=part['id'],kind='label',texture=file,geometry=dict(sizeMm=[w,h],centerMm=part['centerMm'],rotation=part.get('rotation',[0,0,0])),basis='image-measurement',sourceIds=[source['id']],notes='Own source pixels on named raised package/film, separate from board. Supporting height/outline explicitly estimated.'))
 for group in plan['presentation']['inspectionGroups']:
  if group['id']=='case-frame':group['parts']=list(dict.fromkeys([*group['parts'],*[q['name']for q in plan['geometry']if q['role']=='shell'],*[q['id']for q in reg.get('papers',[])if q.get('attachTo')=='case']]))
 if sku=='M013-V11':assert any(q['id']=='blower-hub-label'for q in plan['derivedParts']),'Own source hub label must be measured rather than omitted'
 if sku in['K012-B-V12','M128']:
  primary=[q['name']for q in plan['geometry']]+[q['id']for q in plan['derivedParts']];groups=g.lan_adapters(plan,reg)if sku=='K012-B-V12'else[g.dmx_adapter(plan,spec)];plan['subassemblies']=[dict(id='main-body',parts=primary,scope='primary-base-all-meshes',sourceIds=['official-docs','photo-0']),*groups];plan['manufacturerModuleDimensions']=dict(width=dims[0],height=dims[1],depth=dims[2],unit='mm',basis='official',sourceId='official-docs',scope='Published primary table scope; case/header/port extent can differ.');plan['dimensions']=dict(width=160,height=120,depth=40,unit='mm',basis='calculated',scope='inspection-layout',notes='AUTHORING PLACEHOLDER: freeze actualThree full layout then rebuild before acceptance.');notes.append('Complete detached functional boards displayed separately. Full layout bounds are calculated, not official product size/packing/mating pose; primary case/product checked independently.')
 omissions=spec.get('includedOmissions',[])
 if omissions:
  names='1×HT3.96-4P、2×HT3.96-3P接插件及1×20P针条'if sku=='K012-B-V12'else'1×HT3.96-4P接插件';coverage='有限预览；随附'+names+'尚未建模（功能连接件，非耗材）。';notes.insert(0,coverage);plan['completeness']=dict(status='partial',fullIncludedProductModeled=False,scope=coverage,omittedComponentIds=[x['id']for x in omissions]);plan['omittedComponents']=[dict(**x,role='functional-connector-mate'if'header'not in x['id']else'functional-connector-header',basis='official',sourceIds=['official-docs','photo-1'],reason='Exact supplier/body/tail dimensions missing; no invented mating geometry, functionalnotconsumable.')for x in omissions]
 if sku=='M128':notes.append('Default currentphotoZWEE5pin hasupperDC;3pin dimensionaldrawinglowerDC isdifferentconfiguration. RetainedNeutrikreferenceSTEP/PDF notproductiongeometry; NC3FAHdownload internallyFAH1. Included3pinboard54×23±3mm estimate; exactsupplier/physicalpin1/mating unverified.')
 for side in['front','back']:
  if side not in reg:continue
  n=reg[side]['photo'];source=next(s for s in sources if s['id']=='photo-'+str(n));plan['referencePhotos'].append(dict(sourceId=source['id'],file=source['archiveName'],view=side,sourceSha256=source['sha256']))
 source=next(s for s in sources if s['id']=='photo-0');plan['referencePhotos'].append(dict(sourceId='photo-0',file=source['archiveName'],view='oblique',sourceSha256=source['sha256']));put(out/'model-plan.json',plan)
 now=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z');sch=[s['id']for s in sources if s['kind']in['schematic','component-datasheet']];name='M5Stack '+{'M125':'RCA Module13.2','M013-V11':'Fan Modulev1.1','K012-B-V12':'LAN Modulev1.2','M145':'QR CodeModule','M128':'DMXBase'}[sku]+' · '+sku;chip={'M125':'PCM5102 / MP1584','M013-V11':'STM32F030F4P6 / FAN3004','K012-B-V12':'W5500 / TPS54360 sourceconflict','M145':'M14-Pro / PI4IOE5V6408','M128':'SP3485/SP485E sourceconflict / EL0631+EL0600'}[sku];summary=(plan.get('completeness',{}).get('scope',''))+chip+' 功能配件，主机不随附。独立外观与接口知识；客体路由尚未实现。'
 facts=[dict(id='identity',label='精确SKU与身份',value=dict(sku=sku,controller=chip,hostIncluded=False),basis='official',sourceIds=['official-docs']),dict(id='electrical-boundaries',label='独立供电/逻辑/信号与来源冲突',value=spec['electrical'],basis='official',sourceIds=['official-docs',*sch]),dict(id='dimension-scope',label='主机身与未连接检查布局',value=dict(primary=spec.get('fullDrawingMm',spec.get('publishedMainMm',spec.get('publishedTableMm'))),case=case,modelScope=plan['dimensions']['scope']if'scope'in plan['dimensions']else'primary',hiddenGeometry='Explicit estimates; no manufacturing PCB/layout/fit.'),basis='image-measurement',sourceIds=list(dict.fromkeys(['official-docs',dim_source])),method='Reviewed exactSKU dimensions/photos, separately calculated full actualThree layout.',uncertainty='+/-0.8mm visibleposes,+/-1.5mm hiddenheights; DMX3pinboard+/-3mm; no1:1camera/physicalfit.'),dict(id='native-cad-investigation',label='固定完整树/精确型号/结构链接与footprint调查',value=dict(revision='18de3bb3087ea617c38642ba3eedd10dc9f17cbf',candidatePaths=raw['cadPaths'],review=reg['cadReview'],usedNativeProductionGeometry=False),basis='official',sourceIds=['official-docs','hardware-tree'])]
 audit_fact=module(ROOT/'tools/accessory-batch54/mbus-knowledge.py','mbus_knowledge').make_fact(ROOT,sku,reg)
 if audit_fact:facts.append(audit_fact)
 if sku=='M013-V11':
  facts[1]['sourceIds']+=['fan-firmware-main','fan-firmware-i2c','fan-firmware-tim','photo-8'];facts.append(dict(id='internal-firmware-source-review',label='精确模块内部固件来源与未执行边界',value=dict(revision=spec['electrical']['firmwareRevision'],reviewedFiles=['code/Module-FAN/Core/Src/main.c','code/Module-FAN/Core/Src/i2c_ex.c','code/Module-FAN/Core/Src/tim.c'],addressRange=['0x08','0x77'],defaultAddress='0x18',sourceFrequencyChoicesKHz=[1,12,24,48],scope='Fresh original public source and license retained; no binary downloaded/executed, thermal/airflow/runtime or STM32 flash/hardware acceptance.'),basis='official',sourceIds=['fan-firmware-tree','fan-firmware-main','fan-firmware-i2c','fan-firmware-tim','fan-firmware-license']))
 if sku=='M125':facts[1]['sourceIds']+=['photo-5','photo-6']
 if sku=='K012-B-V12':facts.append(dict(id='included-adapter-supply-boundary',label='附送转接板丝印与逻辑未知项',value=dict(sourceInputSilkscreen=['RX','TX','5V','GND'],scope='Literal suppliedadapter photo5 labels only; no proof of5VRO electricaltolerance, physicalpin1, isolation, RS485/RS232 swapping, sourcecombining or socketmating. Official hostexample RXG5/TXG15 retained independently.',mechanicalResources='DINrail/screws/magnets/installation hardware excluded from separateSKU scope; blank floor is approximate, mountingclip/mechanicalfit unverified.'),basis='image-measurement',sourceIds=['official-docs','photo-5','photo-6'],method='Own suppliedadapter and mounting photographs; no hiddenPCB/voltagetolerance inferred.',uncertainty='Literal photo silkscreen only; physicalpin1, electrical5Vtolerance, exact supplydirection, insertion and mountingfit remain unknown, no numeric electrical measurement.'))
 for i,table in enumerate(raw['tables']):facts.append(dict(id='official-table-'+str(i),label=table['heading']or'官方表格',value=table['rows'],basis='official',sourceIds=['official-docs']))
 software=[r for r in links if any(w in(r['heading']+' '+r['label']).lower()for w in['firmware','arduino','uiflow','burner','source','example'])];facts.append(dict(id='software-and-firmware-investigation',label='具体配件官方软件与内部固件调查',value=dict(links=software,role='Hostexamples/moduleinternalfirmware references, not a new ESP32host or verified factoryimage. No downloaded firmwarebinary/guestroute.',defaultAccessoryFirmware=None),basis='official',sourceIds=['official-docs']))
 knowledge=dict(schemaVersion='1',id=id,kind='accessory',catalogId=id,title=name,summary=summary,summarySourceIds=['official-docs','photo-0'],updatedAt=now,hardwareRevision=sku+'; exact production subrevision unknown',identity=dict(manufacturer='M5Stack',sku=sku,controller=chip),facts=facts,revisions=[],sources=sources,assets=[dict(id='reference-'+str(i),sourceId=s['id'],role='manufacturer-photo',url=s['url'],localUrl='./assets/'+id+'/'+s['archiveName'])for i,s in enumerate(sources)if s['kind']=='manufacturer-photo'],unknowns=[dict(id='guest-route',label='客体路由/协议/输入输出',value=None,basis='unknown',sourceIds=[],notes='Visual/knowledge only; no implemented guest protocol or automaticphysicalmating.'),dict(id='layout-stackup-fit',label='PCB工程/隐藏尺寸/物理pin1与插合',value=None,basis='unknown',sourceIds=[],notes='No electricalPCB/layout/stackup/mating accepted; source images do not establish hiddengeometry.')],collectionNotes=notes);knowledge['unknowns'].append(dict(id='power-source-combination',label='多电源、回供与叠层负载预算',value=None,basis='unknown',sourceIds=[],notes='Multiple powered host/module/DC sources, backfeed/isolation and total loaded5V/3V3 rail budgets are not implemented or approved for any stacked combination. Review each source net/diode/fuse and host limits before permitting sourcecombining; a nominalvoltage label alone is insufficient.'));put(ROOT/'web/platform/knowledge'/(id+'.json'),knowledge)
 dims_entry=dict(width=dims[0],height=dims[1],depth=dims[2],unit='mm');entry=dict(schemaVersion='1',id=id,name=name,manufacturer='M5Stack',sku=sku,hardwareRevision=knowledge['hardwareRevision'],summary=summary,type='communication'if sku not in['M013-V11','M125']else'output',controller=chip,model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='M-Bus30P',voltage=5,voltageScope='Nominal5V supply rail only;3V3logic/otherrails/source boundaries separatefacts, not allpin5Vtolerance.'),knowledgeUrl='./knowledge/'+id+'.json',dimensions=dims_entry,visual=dict(status='estimated-source-geometry',modelUrl='./assets/'+id+'/model.json',limitations=notes),limitations=notes,sources=[dict(title=sku+' official docs',url=next(s['resolvedUrl']for s in sources if s['id']=='official-docs'),checkedAt=now[:10])],compatibility=dict(simulationSupport='unavailable',notes='No exactSKU guest transport/firmware/output/input or verifiedphysicalmating.'))
 if omissions:entry['visual'].update(completeness=plan['completeness'],omittedComponents=plan['omittedComponents'])
 return entry
if __name__=='__main__':
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--registration',type=Path,required=True,help='OwnSKU reviewed sourceSHA/front/back quad/exclusion/CAD-review and LANadapter measurements');ap.add_argument('--candidates',type=Path,required=True);ap.add_argument('--output',type=Path,default=ROOT/'web/platform/assets');ap.add_argument('--only');ap.add_argument('--build',action='store_true');a=ap.parse_args();specs=json.loads(SPEC.read_text())['models'];regs=json.loads(a.registration.read_text());entries=[]
 if a.only:assert a.only in[s['sku']for s in specs];specs=[s for s in specs if s['sku']==a.only];entries=json.loads(a.candidates.read_text())if a.candidates.exists()else[]
 for spec in specs:
  entry=compile_one(spec,a.sources,regs,a.output);entries=[e for e in entries if e['sku']!=spec['sku']]+[entry]
  if a.build:
   assert a.output.resolve()==(ROOT/'web/platform/assets').resolve(),'Build uses declared frozen plans in this worktree; independently rebuild with generic tool.';builder=module(ROOT/'tools/rebuild-accessory-plans.py','plan_rebuild');builder.build(spec['id'],a.output/spec['id'])
  print(spec['sku'],'source-reviewed plan compiled',flush=True)
 put(a.candidates,entries)
