#!/usr/bin/env python3
"""Read-only integration planner for five frozen SKUs against an exact baseline.

Writes only the requested combined plan. JSON Patch operations are replayed and
schema-checked in memory; no central catalog, source, asset or index is mutated.
"""
import argparse,copy,datetime,hashlib,json,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence-dir',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--baseline',required=True);p.add_argument('--updated-at',required=True);a=p.parse_args()
E=a.evidence_dir;R=a.source_root;stamp=a.updated_at;assert stamp.endswith('Z');datetime.datetime.fromisoformat(stamp.replace('Z','+00:00'))
def sha(b):return hashlib.sha256(b).hexdigest()
def encode(d):return(json.dumps(d,ensure_ascii=False,indent=2)+'\n').encode()
def read(p):return json.loads(p.read_text())
def fileinfo(path,label=None):return{'path':label or path.as_posix(),'sha256':sha(path.read_bytes()),'bytes':path.stat().st_size}
def canonical(d):return sha(json.dumps(d,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode())
baseline=subprocess.check_output(['git','-C',str(R),'rev-parse',a.baseline],text=True).strip();assert subprocess.check_output(['git','-C',str(R),'rev-parse','HEAD'],text=True).strip()==baseline
productsPath='web/platform/catalog/products.json';profilesPath='web/platform/catalog/accessory-connections.json';indexPath='web/platform/knowledge/index.json';products=read(R/productsPath);profiles=read(R/profilesPath);index=read(R/indexPath);originals={productsPath:copy.deepcopy(products),profilesPath:copy.deepcopy(profiles),indexPath:copy.deepcopy(index)};patches={productsPath:[],profilesPath:[],indexPath:[]};sourceNormalizations=[];items=[];assetCopies=[];allManifests=[]
schemas={n:read(R/('web/platform/schemas/'+n+'.schema.json'))for n in['catalog','knowledge','knowledge-index']};sourceAllowed=set(schemas['knowledge']['$defs']['source']['properties']);knowledgeValidator=Draft202012Validator(schemas['knowledge'],format_checker=FormatChecker());catalogValidator=Draft202012Validator(schemas['catalog'],format_checker=FormatChecker())
def utc(s):return datetime.datetime.fromisoformat(s.replace('Z','+00:00')).astimezone(datetime.timezone.utc).isoformat().replace('+00:00','Z')
def normalize(s,sku,where):
 old=copy.deepcopy(s);s={k:copy.deepcopy(v)for k,v in s.items()if k in sourceAllowed};assert s.get('id') and s.get('url');s.setdefault('title',sku+' official '+s['id']);s.setdefault('kind','manufacturer-cad'if s['id'].startswith('manufacturer-cad')else'product-photo'if s['id'].startswith('product-photo')else'official-source')
 for field in['fetchedAt','attemptedAt']:
  if field in s:s[field]=utc(s[field])
 if 'checkedAt'in s and'T'in s['checkedAt']:s['checkedAt']=utc(s['checkedAt'])
 if s.get('status')=='fetched':s.setdefault('checkedAt',s['fetchedAt'][:10])
 if s['id']=='official-accessory-bus-pinmap'and not s.get('archiveName'):
  retained=read(E/'sources/combined-core-pinmap-receipt.json')[0];assert all(s[k]==retained[k]for k in['url','sha256','bytes']);s['archiveName']=retained['archiveName'];s['notes']='Archive filename assigned by actual2026-12-01 hash-matching re-fetch; historical2026-11-26 acquisition instant preserved. Independent recheck receipt:sources/combined-core-pinmap-receipt.json.'
 if s!=old:sourceNormalizations.append({'sku':sku,'location':where,'sourceId':s['id'],'beforeObjectSha256':canonical(old),'afterObjectSha256':canonical(s),'changedFields':{k:{'before':old.get(k),'after':s.get(k)}for k in set(old)|set(s)if old.get(k)!=s.get(k)},'note':'UTC normalization preserves actual acquisition instant; title/kind/check-date decoration does not imply a new download.'})
 return s
def upsert(seq,entry):
 pos=next((i for i,x in enumerate(seq)if x.get('id')==entry['id']),None)
 if pos is None:seq.append(copy.deepcopy(entry))
 else:seq[pos]=copy.deepcopy(entry)
def replace(file,path,value):patches[file].append({'op':'replace','path':path,'value':copy.deepcopy(value)})
def fact(id,label,value,sources,method,uncertainty,basis='image-measurement',unit=None):
 d={'id':id,'label':label,'group':'mechanical','value':value,'basis':basis,'sourceIds':list(dict.fromkeys(sources)),'method':method,'uncertainty':uncertainty}
 if unit:d['unit']=unit
 return d
flat=read(E/'cores3-flat-change-plan.json')['items'];specs=[('m5stack-k128-se',next(x for x in flat if x['itemId']=='m5stack-k128-se'),'cores3-flat','51e43a0f'),('m5stack-k128-lite',next(x for x in flat if x['itemId']=='m5stack-k128-lite'),'cores3-flat','51e43a0f'),('m5stack-k132',read(E/'cardputer-original-change-plan.json'),'cardputer-original','f79cfc458e24ae8fcdc8e53402216766e87e533b'),('m5stack-k132-v11',read(E/'cardputer-v11-change-plan.json'),'cardputer-v11','92da26a40e3f4b2fa81d08d6885d9b5385482eca'),('m5stack-k132-adv',read(E/'cardputer-adv-change-plan.json'),'cardputer-adv','3ca2ce99cac36b5a330c68dbd65bf8c296f5a2bb')]
for sku,prior,prefix,commit in specs:
 pi=next(i for i,x in enumerate(products['items'])if x['id']==sku);product=products['items'][pi];beforeProduct=copy.deepcopy(product);knowledgePath='web/platform/knowledge/'+sku+'.json';knowledge=read(R/knowledgePath);originals[knowledgePath]=copy.deepcopy(knowledge);patches[knowledgePath]=[{'op':'test','path':'/id','value':sku}];patches[productsPath].append({'op':'test','path':f'/items/{pi}/id','value':sku});base=R/'web/platform/assets'/sku
 # Original frozen plans remain immutable. v1.1 final geometry folds the paper follow-up.
 overlay={Path(k).name:E/'payload/platform/assets'/sku/Path(k).name for k in prior['payloadFiles']}
 chain=[{'stage':'baseline','modelSha256':sha((base/'model.json').read_bytes()),'commit':baseline}]
 for path,digest in prior['preconditions'].items():assert (R/path).exists()and sha((R/path).read_bytes())==digest,(sku,path,'baseline differs from original freeze')
 for path,digest in prior['payloadFiles'].items():assert sha((E/'payload'/Path(path).relative_to('web')).read_bytes())==digest
 commit=subprocess.check_output(['git','-C',str(R),'rev-parse',commit],text=True).strip();chain.append({'stage':'frozen-repair','commit':commit,'originalPlan':prefix+'-change-plan.json','modelSha256':prior['payloadFiles']['web/platform/assets/'+sku+'/model.json']})
 if sku=='m5stack-k132-v11':
  follow=read(E/'cardputer-v11-paper-change-plan.json')
  for path,digest in follow['preconditions'].items():assert sha(overlay[Path(path).name].read_bytes())==digest
  for path,digest in follow['payloadFiles'].items():overlay[Path(path).name]=E/'payload-paper'/Path(path).relative_to('web');assert sha(overlay[Path(path).name].read_bytes())==digest
  chain.append({'stage':'paper-followup-final','commit':'b4c776eb1c5a38ed7ac414fbff87ef2346194004','originalPlan':'cardputer-v11-paper-change-plan.json','modelSha256':follow['payloadFiles']['web/platform/assets/'+sku+'/model.json']})
 model=read(overlay['model.json']);finalPaths={p.name:p for p in base.iterdir()if p.is_file()};finalPaths.update(overlay);manifest=[]
 for name,path in sorted(finalPaths.items()):
  target='web/platform/assets/'+sku+'/'+name;entry=fileinfo(path,target);entry['source']={'kind':'frozen-brand-payload','path':path.relative_to(E).as_posix()}if name in overlay else{'kind':'baseline-inherited','commit':baseline,'path':target};manifest.append(entry)
  if name in overlay:assetCopies.append({'target':target,'source':path.relative_to(E).as_posix(),'sha256':entry['sha256'],'bytes':entry['bytes'],'before':fileinfo(base/name,target)if(base/name).exists()else{'path':target,'mustNotExist':True}})
 for name,digest in model.get('artifacts',{}).items():assert name in finalPaths and sha(finalPaths[name].read_bytes())==digest,(sku,name,'artifact mismatch')
 allManifests.append({'sku':sku,'files':manifest,'allDeclaredArtifactHashesMatch':True});newSources=[normalize(s,sku,'frozen-plan-productSources')for s in prior['productSources']]
 cadId={'m5stack-k128-se':'manufacturer-cad-24a13c9912','m5stack-k128-lite':'manufacturer-cad-d8e384acb5','m5stack-k132':'manufacturer-cad-124e5d10c0','m5stack-k132-v11':'manufacturer-cad-8669cf8369','m5stack-k132-adv':'manufacturer-cad-857d1fe18f'}[sku]
 if not any(s['id']==cadId for s in newSources):newSources.append(normalize(next(s for s in model['provenance']['sources']if s['id']==cadId),sku,'retained-model-cad-source'))
 # Replace id-less legacy link by its exact same-URL fetched receipt, preserving identity.
 catalogSources=[]
 for s in product['sources']:
  if not s.get('id'):
   replacement=next(x for x in newSources if x['url']==s['url']);sourceNormalizations.append({'sku':sku,'location':'catalog/sources','beforeObjectSha256':canonical(s),'afterObjectSha256':canonical(replacement),'sourceId':replacement['id'],'note':'Id-less same-URL legacy link enriched from retained actual corpus receipt; no changed acquisition URL or invented fetch.'});upsert(catalogSources,replacement)
  else:upsert(catalogSources,normalize(s,sku,'catalog-existing-source'))
 for s in newSources:upsert(catalogSources,s)
 product['sources']=catalogSources
 for change in prior['catalogUpdates']:
  if 'interfaceId'in change:
   row=next(x for x in product['interfaces']if x['id']==change['interfaceId']);row.update(copy.deepcopy(change['merge']))
  else:
   row=change['appendInterface'];assert not any(x['id']==row['id']for x in product['interfaces']);product['interfaces'].append(copy.deepcopy(row))
 # Every source-backed interface remains explicit; never change old endpoint IDs/pins.
 assert all(any(x['id']==old['id']and x['pins']==old['pins']for x in product['interfaces'])for old in beforeProduct['interfaces'])
 replace(productsPath,f'/items/{pi}/interfaces',product['interfaces']);replace(productsPath,f'/items/{pi}/sources',product['sources'])
 sources=[]
 for s in knowledge['sources']:upsert(sources,normalize(s,sku,'knowledge-existing-source'))
 for s in product['sources']:upsert(sources,s)
 knowledge['sources']=sources;sourceMap={s['id']:s for s in sources};usedIds=list(dict.fromkeys([s['id']for s in newSources]));cad=next(s['id']for s in newSources if s['id'].startswith('manufacturer-cad'));front=next(s for s in model['presentation']['screen'].get('sourceIds',[])if s.startswith('product-photo'))if model['presentation']['screen'].get('sourceIds')else('product-photo-1e2f137118'if sku.endswith('-se')else'product-photo-af04ae64eb')
 # Raw-source assets point only to exact raw downloads, never masked derived textures/models.
 assets=copy.deepcopy(knowledge['assets'])
 for asset in assets:
  source=sourceMap[asset['sourceId']];asset['url']=source['url'];candidates=[name for name,path in finalPaths.items()if source.get('sha256')==sha(path.read_bytes())]
  if candidates:
   name=sorted(candidates,key=lambda n:(not n.startswith(('reference-','source.')),n))[0];asset['localUrl']='./assets/'+sku+'/'+name
  elif asset.get('localUrl')and not(asset['localUrl'].startswith('./assets/'+sku+'/')and Path(asset['localUrl']).name in finalPaths):asset.pop('localUrl',None)
 knowledge['assets']=assets;frames=[]
 for interface in product['interfaces']:
  aid=interface.get('modelAnchorId')
  if not aid:continue
  visual=next((x for x in model.get('derivedParts',[])if x['id']==aid and x.get('kind')=='connector-visual'),None);anchor=next((x for x in model.get('connectorAnchors',[])if x['id']==aid),None);assert visual or anchor,(sku,aid)
  frames.append({'portId':interface['id'],'modelAnchorId':aid,'modelAnchorType':interface.get('modelAnchorType',interface['type']),'frame':copy.deepcopy(anchor)if anchor else{'rootCenterMm':visual['geometry']['centerMm'],'eulerXYZrad':visual['geometry'].get('rotation',[0,0,0]),'connectorType':visual['connectorType'],'sourceIds':visual.get('sourceIds',[])},'allowConnections':False})
 facts=[fact('physical-mouth-review-20261201','实体口沿与稳定接口映射',{'modelSha256':sha(overlay['model.json'].read_bytes()),'ports':frames,'status':'source-bound observing frames; pin1/complete mating unverified'},usedIds,'Explicit existing graph IDs matched to actual model connector mouth objects; source CAD/photo frame checks, root rotation, explosion and reset recorded in '+prefix+'-browser'+('.json'if prefix=='cores3-flat'else'-check.json')+'.','CAD centers follow retained source coordinates; photo location/hidden housing dimensions are estimates. Pin1, full mating and board tolerances unverified.')]
 screen=copy.deepcopy(model['presentation']['screen']);facts.append(fact('screen-shell-fit-20261201','屏幕有效区、模组周边与外壳开口',{'screen':screen,'sourceEvidence':prefix+'-source-check.json','finalModelSha256':sha(overlay['model.json'].read_bytes()),'staticSourcePhotoOverFramebuffer':False},[cad,front],'Native aperture sections and independent exact-SKU front-photo landmarks, followed by actual renderer aperture/active-area rays and rotated/exploded/reset fit checks. See '+prefix+'-source-check.json and frozen browser evidence.','CoreS3 SE/Lite photo center±0.5mm; Cardputer photo/CAD-constrained active footprint is estimated, nominal diagonal is not a module drawing. Hidden glass/backing thickness and manufacturing tolerances unverified.'))
 if sku=='m5stack-k128-se':facts.append(fact('standalone-external-ports-20261201','SE 单机端口与旧 B/C 身份',{'externalGroveIds':['port-a'],'legacySignalIds':['port-b','port-c'],'discreteBCSockets':False,'MbusSignalsRetained':True},['official-docs','product-photo-774eb24563','product-photo-4320b335d4','product-photo-368eb5776a','product-photo-72ae2aefdc','product-photo-3734ff3126'],'Independent complete standalone SE exterior gallery and Includes; original B/C graph IDs/electrical table retained as internal legacy entries.','Gallery establishes standalone casing has no separate B/C Grove sockets; no claim that B/C electrical signals are absent from M-BUS.'))
 if sku in['m5stack-k132','m5stack-k132-v11','m5stack-k132-adv']:
  keyboard=next(x for x in model['derivedParts']if x['id']=='keyboard-paper-strips');facts.append(fact('paper-carrier-fit-20261201','纸贴承载面与原图保留',{'keyboardPaperRootZmm':keyboard['geometry']['centerMm'][2],'sourceNormalSupportZmm':5.96 if sku.endswith('-v11') else 6,'estimatedOffsetMm':.025,'sourceRgbUnpainted':True,'negativeEvidence':'Old keyboard paper floated1.05mm for original/v1.1; Adv native decal projected false holes through continuous printed legends. Original K132 source alpha endedY302 and clipped Mic icon; corrected own-photo mask endsY318 with screw notch.'},[cad,front],'Native support-plane intersections and exact original-photo paper boundaries; original RGB/alpha retention or exact mask recipe verified independently; paper checked through explosion/reset.','Offset0.025mm is an explicit visual estimate, not measured adhesive thickness; photo paper boundary uncertainty approximately1pixel.'))
 if sku=='m5stack-k132-adv':facts.append({'id':'headphone-output-role-20261201','label':'耳机口数据方向','group':'interfaces','value':{'direction':'output','insertionDisablesSpeakerAmplifier':True,'contactCount':'unverified','modelIsHollowBarrelOnly':True},'basis':'official','sourceIds':['official-docs'],'notes':'Exact official description specifies headphone/external-speaker audio output. Do not infer microphone input, TRS/TRRS pin count or codec simulation.'})
 for f in facts:
  assert not any(x['id']==f['id']for x in knowledge['facts']+knowledge['unknowns']);knowledge['facts'].append(f)
 knowledge['unknowns'].append({'id':'hidden-port-mechanics-20261201','label':'隐藏机械尺寸、针序与插合','value':None,'basis':'unknown','sourceIds':usedIds,'notes':'Visible mouth/source binding does not establish populated PCB layout, exact hidden holder/depth, geometric pin1, screen stack manufacturing tolerances or complete mating. Removable core pads/docks remain uncalibrated on Cardputer models.'});knowledge['collectionNotes'].append('2026-12-01：采用冻结的实体口沿与屏壳修复；模型观察锚点不授予连线、固件或完整机械插合认证。独立来源与负面结果保留在本批证据中。');knowledge['updatedAt']=stamp
 knowledgeValidator.validate(knowledge);assert all(sid in sourceMap for f in knowledge['facts']+knowledge['unknowns']for sid in f['sourceIds']);assert all(asset['url']==sourceMap[asset['sourceId']]['url']for asset in assets)
 for key in['sources','assets','facts','unknowns','collectionNotes','updatedAt']:replace(knowledgePath,'/'+key,knowledge[key])
 hi=next(i for i,x in enumerate(profiles['hosts'])if x.get('productId')==sku);host=profiles['hosts'][hi];beforeHost=copy.deepcopy(host)
 for port in host['ports']:
  matched=next(x for x in product['interfaces']if x['id']==port['id']);port['interfaceAudit']=copy.deepcopy(matched)
  if matched.get('legacyUnmapped'):port['legacyUnmapped']=True
 for old,new in zip(beforeHost['ports'],host['ports']):assert all(old.get(k)==new.get(k)for k in['id','direction','protocols','pins','connector','sourceIds'])
 patches[profilesPath].append({'op':'test','path':f'/hosts/{hi}/id','value':host['id']});replace(profilesPath,f'/hosts/{hi}',host)
 ei=next(i for i,x in enumerate(index['entries'])if x['id']==sku);patches[indexPath].append({'op':'test','path':f'/entries/{ei}/id','value':sku});replace(indexPath,f'/entries/{ei}/updatedAt',stamp);index['entries'][ei]['updatedAt']=stamp
 items.append({'sku':sku,'frozenHashChain':chain,'finalModelSha256':sha(overlay['model.json'].read_bytes()),'finalAssetCount':len(manifest),'catalogItemIndex':pi,'catalogInterfaceIdsBefore':[x['id']for x in beforeProduct['interfaces']],'catalogInterfaceIdsAfter':[x['id']for x in product['interfaces']],'newKnowledgeFactIds':[f['id']for f in facts],'profileHostId':host['id'],'profilePortIdsUnchanged':[p['id']for p in host['ports']],'profileAbsentLegacyIds':['port-b','port-c']if sku.endswith('-se')else[],'scope':'partial source-backed repair; brand-wide inventory/mating not complete'})
index['updatedAt']=stamp;replace(indexPath,'/updatedAt',stamp);catalogValidator.validate(products);indexValidator=Draft202012Validator(schemas['knowledge-index'],format_checker=FormatChecker());baselineIndexIssues=sorted((list(e.absolute_path),e.message)for e in indexValidator.iter_errors(originals[indexPath]));finalIndexIssues=sorted((list(e.absolute_path),e.message)for e in indexValidator.iter_errors(index));assert finalIndexIssues==baselineIndexIssues;entryValidator=Draft202012Validator(schemas['knowledge-index']['properties']['entries']['items'],format_checker=FormatChecker());[entryValidator.validate(x)for x in index['entries']if x['id']in[x[0]for x in specs]]
def replay(doc,ops):
 d=copy.deepcopy(doc)
 for op in ops:
  keys=[x.replace('~1','/').replace('~0','~')for x in op['path'].split('/')[1:]];parent=d
  for key in keys[:-1]:parent=parent[int(key)]if isinstance(parent,list)else parent[key]
  key=int(keys[-1])if isinstance(parent,list)else keys[-1]
  if op['op']=='test':assert parent[key]==op['value']
  else:assert op['op']=='replace';parent[key]=copy.deepcopy(op['value'])
 return d
fileOperations=[]
for path,ops in patches.items():
 after=replay(originals[path],ops);fileOperations.append({'path':path,'beforeSha256':sha((R/path).read_bytes()),'beforeBytes':(R/path).stat().st_size,'jsonPatch':ops,'expectedFinalSha256':sha(encode(after)),'expectedFinalBytes':len(encode(after))})
evidenceNames=['cores3-flat-change-plan.json','cores3-flat-source-check.json','cores3-flat-browser.json','cores3-flat-rebuild.json','cores3-flat.md','cardputer-module-face-check.json']+[prefix+'-'+suffix+'.json'for prefix in['cardputer-original','cardputer-v11','cardputer-v11-paper','cardputer-adv']for suffix in['change-plan','source-check','browser-check','verification']];evidenceFiles=[fileinfo(E/n,n)for n in evidenceNames];recheckNames=['se-additional-views.json','cardputer-original-receipts.json','cardputer-v11-receipts.json','cardputer-v11-more-receipts.json','cardputer-v11-key-receipts.json','cardputer-adv-receipts.json','combined-core-pinmap-receipt.json'];rechecks=[]
for name in recheckNames:
 path=E/'sources'/name;rows=read(path)
 for row in rows:
  if row.get('fetchedAt'):row['fetchedAt']=utc(row['fetchedAt'])
 rechecks.append({'rawReceiptFile':fileinfo(path,'sources/'+name),'normalizedRecheckRecords':rows,'policy':'Additional actual download validations; retained original source IDs/acquisition records are not overwritten. UTC conversion preserves instants.'})
plan={'schemaVersion':1,'type':'five-sku-combined-next-plan','baseline':{'commit':baseline,'mustMatchHeadBeforeIntegration':True},'createdAt':stamp,'serialization':{'encoding':'UTF-8','indentSpaces':2,'ensureAscii':False,'trailingNewline':True},'onlyTheseSkus':[x[0]for x in specs],'excludedUnfrozenSkus':['m5stack-c156'],'assetCopies':assetCopies,'finalAssetManifests':allManifests,'fileOperations':fileOperations,'items':items,'sourceNormalizations':sourceNormalizations,'sourceRechecks':rechecks,'evidenceFiles':evidenceFiles,'validation':{'assetCopyCount':len(assetCopies),'schemaChecked':['catalog/products.json','5 knowledge records','5 changed knowledge/index entries'],'jsonPatchReplayInMemory':True,'allFinalArtifactHashesMatch':True,'oldGraphIdsAndPinsPreserved':True,'profilePortIdsDirectionProtocolsPinsUnchanged':True,'seBCProfilePortsAbsentAtBaseline':True,'noCentralFilesWritten':True,'baselineUnrelatedIndexSchemaIssuesRetained':[{'path':path,'message':message}for path,message in baselineIndexIssues],'newIndexSchemaIssues':0},'integrationNotes':['Apply17 asset copies only after every before/mustNotExist assertion passes. Source paths resolve relative to this plan evidence directory. Inherited asset entries are not writes.','Apply each JSON Patch under its full before-fileSHA guard; output serialization above gives exact expected final hashes. Knowledge/index timestamps are planned record update time, never source acquisition time.','v1.1 intermediate92da26a4 and finalb4c776eb model hashes remain in frozenHashChain; source negative/ablation evidence is retained. Original batch plans are unchanged.','Existing saved graph IDs/electrical pins/runtime/default firmware remain. No new USB/audio automatic routing profile is created; profile interfaceAudit reflects precise catalog binding only.','SE B/C graph entries retained internal and legacyUnmapped; baseline host profiles already omit B/C, so no synthetic legacy host port is added.','Root integration owns material submodule commits, manifest/core lock refresh and broad platform/browser checks. This plan does not publish, push or initialize material modules.']}
assert len(assetCopies)==17;assert subprocess.check_output(['git','-C',str(R),'rev-parse','HEAD'],text=True).strip()==baseline;a.out.write_bytes(encode(plan));print(json.dumps({'planSha256':sha(a.out.read_bytes()),'bytes':a.out.stat().st_size,'assetCopies':len(assetCopies),'finalDirectoryFiles':sum(len(x['files'])for x in allManifests),'jsonFiles':len(fileOperations),'sourceNormalizations':len(sourceNormalizations)},indent=2))
