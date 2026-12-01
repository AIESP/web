#!/usr/bin/env python3
"""Independently replay a combined plan in memory; no central writes."""
import argparse,copy,datetime,hashlib,json,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--plan',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();R=a.source_root;E=a.plan.parent;plan=json.loads(a.plan.read_text())
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_text())
def replay(d,ops):
 d=copy.deepcopy(d)
 for op in ops:
  keys=[x.replace('~1','/').replace('~0','~')for x in op['path'].split('/')[1:]];parent=d
  for key in keys[:-1]:parent=parent[int(key)]if isinstance(parent,list)else parent[key]
  key=int(keys[-1])if isinstance(parent,list)else keys[-1]
  if op['op']=='test':assert parent[key]==op['value']
  else:assert op['op']=='replace';parent[key]=copy.deepcopy(op['value'])
 return d
assert subprocess.check_output(['git','-C',str(R),'rev-parse','HEAD'],text=True).strip()==plan['baseline']['commit'];finalFiles={};copies=[]
for row in plan['assetCopies']:
 path=E/row['source'];assert len(path.read_bytes())==row['bytes']and sha(path.read_bytes())==row['sha256'];before=R/row['target']
 if row['before'].get('mustNotExist'):assert not before.exists()
 else:assert before.stat().st_size==row['before']['bytes']and sha(before.read_bytes())==row['before']['sha256']
 copies.append(row['target'])
for group in plan['finalAssetManifests']:
 for row in group['files']:
  path=E/row['source']['path']if row['source']['kind']=='frozen-brand-payload'else R/row['path'];assert path.stat().st_size==row['bytes']and sha(path.read_bytes())==row['sha256'];finalFiles[row['path']]=path
proposed={};beforeDocs={};fileChecks=[]
for operation in plan['fileOperations']:
 path=R/operation['path'];assert sha(path.read_bytes())==operation['beforeSha256'];beforeDocs[operation['path']]=read(path);after=replay(beforeDocs[operation['path']],operation['jsonPatch']);encoded=(json.dumps(after,ensure_ascii=False,indent=2)+'\n').encode();assert len(encoded)==operation['expectedFinalBytes']and sha(encoded)==operation['expectedFinalSha256'];proposed[operation['path']]=after;fileChecks.append({'path':operation['path'],'expectedFinalSha256':sha(encoded),'bytes':len(encoded),'patchReplayPass':True})
schema=read(R/'web/platform/schemas/knowledge.schema.json');validator=Draft202012Validator(schema,format_checker=FormatChecker());knowledgeChecks=[];assetSourceChecks=[];catalog=proposed['web/platform/catalog/products.json'];beforeCatalog=beforeDocs['web/platform/catalog/products.json'];profiles=proposed['web/platform/catalog/accessory-connections.json'];beforeProfiles=beforeDocs['web/platform/catalog/accessory-connections.json'];index=proposed['web/platform/knowledge/index.json']
for sku in plan['onlyTheseSkus']:
 record=proposed['web/platform/knowledge/'+sku+'.json'];validator.validate(record);sources={s['id']:s for s in record['sources']};assert len(sources)==len(record['sources']);updated=datetime.datetime.fromisoformat(record['updatedAt'].replace('Z','+00:00'))
 for source in sources.values():
  assert source.get('title')and source.get('kind')
  if source.get('status')=='fetched':assert source['fetchedAt'].endswith('Z')and datetime.datetime.fromisoformat(source['fetchedAt'].replace('Z','+00:00'))<=updated
  if source.get('discoveredFrom'):assert source['discoveredFrom']in sources
 assert len(set(f['id']for f in record['facts']+record['unknowns']))==len(record['facts']+record['unknowns'])
 for f in record['facts']+record['unknowns']:
  assert all(s in sources for s in f['sourceIds'])
  if f['basis'].endswith('-measurement'):assert f.get('method')
  if f['basis']=='image-measurement':assert f.get('uncertainty')
 for asset in record['assets']:
  source=sources[asset['sourceId']];assert asset['url']==source['url']
  if asset.get('localUrl'):
   target='web/platform/'+asset['localUrl'].removeprefix('./');path=finalFiles.get(target,R/target);assert path.exists()and sha(path.read_bytes())==source['sha256'],(sku,asset['id'],'local asset is not exact source bytes');assetSourceChecks.append({'sku':sku,'sourceId':source['id'],'path':target,'sha256':sha(path.read_bytes()),'matchesRawSource':True})
 entry=next(x for x in index['entries']if x['id']==sku);assert entry['updatedAt']==record['updatedAt'];product=next(x for x in catalog['items']if x['id']==sku);old=next(x for x in beforeCatalog['items']if x['id']==sku);assert all(next(x for x in product['interfaces']if x['id']==p['id'])['pins']==p['pins']for p in old['interfaces']);assert all(product[k]==old[k]for k in old if k not in['interfaces','sources'])
 model=read(finalFiles['web/platform/assets/'+sku+'/model.json']);modelSources={s['id']for s in model['provenance']['sources']};productSources={s['id']for s in product['sources']}
 for interface in product['interfaces']:
  if interface.get('sourceIds'):assert set(interface['sourceIds'])<=productSources
  if interface.get('modelAnchorId'):
   aid=interface['modelAnchorId'];anchor=next((p for p in model.get('connectorAnchors',[])if p['id']==aid),None);visual=next((p for p in model['derivedParts']if p['id']==aid and p.get('kind')=='connector-visual'),None);assert anchor or visual;typ=anchor['type']if anchor else visual['connectorType'];assert typ==interface.get('modelAnchorType',interface['type']);assert set((anchor or visual).get('sourceIds',[]))<=modelSources
 for name,digest in model['artifacts'].items():assert sha(finalFiles['web/platform/assets/'+sku+'/'+name].read_bytes())==digest
 host=next(x for x in profiles['hosts']if x.get('productId')==sku);oldHost=next(x for x in beforeProfiles['hosts']if x.get('productId')==sku);assert len(host['ports'])==len(oldHost['ports'])
 for row,original in zip(host['ports'],oldHost['ports']):assert all(row.get(k)==original.get(k)for k in['id','direction','pins','protocols','sourceIds','connector'])
 if sku.endswith('-se'):
  for id in['port-b','port-c']:assert next(x for x in product['interfaces']if x['id']==id)['external']is False and next(x for x in product['interfaces']if x['id']==id)['legacyUnmapped']is True;assert not any(x['id']==id for x in host['ports'])
 knowledgeChecks.append({'sku':sku,'schemaPass':True,'sourceRefsAndUtcPass':True,'knowledgeIndexSynchronized':True,'oldGraphIdsPinsRuntimeAndProfileRolesUnchanged':True,'finalModelSha256':sha(finalFiles['web/platform/assets/'+sku+'/model.json'].read_bytes())})
receipt={'schemaVersion':1,'planSha256':sha(a.plan.read_bytes()),'baselineCommit':plan['baseline']['commit'],'assetCopyCount':len(copies),'finalDirectoryFileCount':len(finalFiles),'jsonFileChecks':fileChecks,'knowledgeChecks':knowledgeChecks,'rawSourceLocalAssetChecks':assetSourceChecks,'baselineUnrelatedIndexSchemaIssuesRetained':plan['validation']['baselineUnrelatedIndexSchemaIssuesRetained'],'noCentralWrites':True,'status':'pass; only pre-existing unrelated index-schema issues retained'};a.out.write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'status':receipt['status'],'assetCopies':len(copies),'finalFiles':len(finalFiles),'knowledgeRecords':len(knowledgeChecks),'rawSourceLocalAssets':len(assetSourceChecks),'jsonFiles':len(fileChecks)},indent=2))
