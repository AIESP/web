#!/usr/bin/env python3
"""Apply only declared A155 leaves/sources to private fixed-core catalog copy; never write central."""
import argparse,copy,json,hashlib,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--core-ref',default='70594c6dd10fadf28897f26a6c74308fba9bdfaa');p.add_argument('--evidence',type=Path,required=True);a=p.parse_args();E=a.evidence;O=E/'a155-catalog-prospective-private';O.mkdir(exist_ok=True);H=lambda b:hashlib.sha256(b).hexdigest();enc=lambda x:(json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode();blob=lambda path:subprocess.check_output(['git','-C',str(a.source_root),'show',a.core_ref+':'+path]);raw=blob('web/platform/catalog/accessories.json');schemaRaw=blob('web/platform/schemas/catalog.schema.json');before=json.loads(raw);after=copy.deepcopy(before);schema=json.loads(schemaRaw);d=json.loads((E/'a155-change-plan-draft.json').read_bytes());id=d['itemId'];item=next(x for x in after['items']if x['id']==id);oldItem=copy.deepcopy(item);applied=[]
for op in d['catalogLeafUpdates']:
 assert op['itemId']==id and op['path']=='web/platform/catalog/accessories.json'
 for leaf in op['leaves']:
  q=item
  for key in leaf['path'][:-1]:q=q[key]
  assert q[leaf['path'][-1]]==leaf['before'],leaf['path'];q[leaf['path'][-1]]=copy.deepcopy(leaf['after']);applied.append(copy.deepcopy(leaf))
u=d['catalogSourceUpdates'];assert u['itemId']==id and item['sources']==u['beforeSources'];known={s.get('id'):s for s in item['sources']if s.get('id')};added=[]
sourceSchema=schema['$defs']['entry']['properties']['sources']['items'];SV=Draft202012Validator(sourceSchema,format_checker=FormatChecker())
for source in u['appendSources']:
 assert source in d['accessorySources'];SV.validate(source);assert source['title'].strip()and source['checkedAt']==source['fetchedAt'][:10]and source['status']=='fetched'and source['fetchedAt'].endswith('Z')
 if source['id']in known:assert known[source['id']]==source;continue
 item['sources'].append(copy.deepcopy(source));known[source['id']]=source;added.append(source['id'])
assert item['sources'][:len(oldItem['sources'])]==oldItem['sources']and len(added)==12
for b,n in zip(before['items'],after['items']):
 if b['id']!=id:assert b==n
assert all(after[k]==val for k,val in before.items()if k!='items')
schemaPaths=subprocess.check_output(['git','-C',str(a.source_root),'ls-tree','-r','--name-only',a.core_ref,'web/platform/schemas'],text=True).splitlines();registry=Registry();dependencies=[]
for path in schemaPaths:
 if not path.endswith('.json'):continue
 content=blob(path);doc=json.loads(content);name=Path(path).name;registry=registry.with_resource(name,Resource.from_contents(doc));dependencies.append({'path':path,'sha256':H(content),'bytes':len(content)});q=O/'schemas'/name;q.parent.mkdir(exist_ok=True);q.write_bytes(content)
V=Draft202012Validator(schema,format_checker=FormatChecker(),registry=registry);AV=Draft202012Validator({'$ref':'#/$defs/accessory','$defs':schema['$defs']},format_checker=FormatChecker(),registry=registry);problems=lambda validator,x:[{'path':list(e.path),'schemaPath':list(e.schema_path),'validator':e.validator,'message':e.message}for e in validator.iter_errors(x)];bp=problems(V,before);ap=problems(V,after);ib=problems(AV,oldItem);ia=problems(AV,item);assert ap==bp and ia==ib
for name,b in [('catalog.schema.json',schemaRaw),('before-accessories.json',raw),('after-accessories.json',enc(after)),('before-item.json',enc(oldItem)),('after-item.json',enc(item)),('baseline-diagnostics.json',enc(bp)),('after-diagnostics.json',enc(ap))]:(O/name).write_bytes(b)
report={'itemId':id,'status':'PASS_ACTUAL_PRIVATE_CATALOG_PROSPECTIVE_NO_NEW_SCHEMA_ERRORS','coreCommit':a.core_ref,'actualBaselineCatalogSha256':H(raw),'catalogSchemaSha256':H(schemaRaw),'actualLocalSchemaDependencies':dependencies,'remoteSchemaFetches':0,'afterCatalogSha256':H(enc(after)),'completeItemBeforeSha256':H(enc(oldItem)),'completeItemAfterSha256':H(enc(item)),'declaredLeavesActuallyApplied':applied,'sourceOperation':u['operation'],'oldCatalogSourcesUnchanged':len(oldItem['sources']),'newSourceRecords':12,'addedSourceIds':added,'allAddedSourceRecordsValidateActualCatalogSourceSchema':True,'allTitlesAndCheckedDatesAlreadyPresentFromActualSourceReceipts':True,'sourceUrlHashFetchedUtcAndStatusUnchanged':True,'fullCatalogBeforeSchemaProblems':len(bp),'fullCatalogAfterSchemaProblems':len(ap),'targetItemBeforeSchemaProblems':len(ib),'targetItemAfterSchemaProblems':len(ia),'newProblems':0,'unrelatedItemsAndTopLevelUnchanged':True,'writesOnlyPrivateEvidenceCopies':True};(O/'report.json').write_bytes(enc(report));print(json.dumps({'status':report['status'],'baselineProblems':len(bp),'afterProblems':len(ap),'targetProblems':[len(ib),len(ia)],'newSources':12,'reportSha256':H(enc(report))}))
