#!/usr/bin/env python3
"""Strict reversible71-stage knowledge import, exact index/catalogue leaves, optional actualfinal145 asset closure."""
import argparse,pathlib,json,hashlib,copy,datetime,re,subprocess,gzip,sys
if sys.flags.optimize:raise RuntimeError("Run without -O; exact assertion guards are required")
sha=lambda b:hashlib.sha256(b).hexdigest();enc=lambda v:(json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode();canon=lambda v:json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode();read=lambda p:json.loads(p.read_text())
def utc(v):
 assert isinstance(v,str)and re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z',v),v
 return datetime.datetime.fromisoformat(v[:-1]+'+00:00')
def validateDates(k):
 utc(k['updatedAt'])
 for s in k['sources']:
  for key in['fetchedAt','attemptedAt']:
   if key in s:utc(s[key])
def changeKB(raw,row,reverse=False):
 assert sha(raw)==row['afterSha256'if reverse else'beforeSha256'],(row['id'],'wrong explicit input state');k=json.loads(raw);assert k['id']==row['id'];validateDates(k);assert k['updatedAt']==row['afterUpdatedAt'if reverse else'beforeUpdatedAt'];original=copy.deepcopy(k)
 for key in['facts','sources','collectionNotes']:
  n=row['prefixCounts'][key];suffix=row['append'][key]
  if reverse:assert len(k[key])==n+len(suffix)and k[key][n:]==suffix;k[key]=k[key][:n]
  else:assert len(k[key])==n;k[key].extend(copy.deepcopy(suffix))
 k['updatedAt']=row['beforeUpdatedAt'if reverse else'afterUpdatedAt'];validateDates(k);assert all(k[key]==original[key]for key in original if key not in['facts','sources','collectionNotes','updatedAt']);out=enc(k);assert sha(out)==row['beforeSha256'if reverse else'afterSha256'];return out

def changeIndex(index,row,reverse=False):
 entry=next(e for e in index['entries']if e['id']==row['id']);p=row['index'];assert sha(canon(entry))==p['expectedAfterCanonicalSha256'if reverse else'expectedBeforeCanonicalSha256'];old=copy.deepcopy(entry);entry['updatedAt']=p['beforeEntry']['updatedAt']if reverse else p['set']['updatedAt'];utc(entry['updatedAt']);assert {k:v for k,v in old.items()if k!='updatedAt'}=={k:v for k,v in entry.items()if k!='updatedAt'};assert sha(canon(entry))==p['expectedBeforeCanonicalSha256'if reverse else'expectedAfterCanonicalSha256']

def changeCatalog(catalog,plan,reverse=False):
 for row in plan['products']:
  entity=next(e for e in catalog['items']if e['id']==row['productId']);old=copy.deepcopy(entity);sources=entity['sources'];assert sha(canon(sources))==row['afterSourcesCanonicalSha256'if reverse else'expectedBeforeSourcesCanonicalSha256']
  if reverse:
   for app in reversed(row['sourceActions']):
    if app['operation']=='append-if-id-absent':assert sources[-1]==app['source'];sources.pop()
    else:assert next(s for s in sources if s['id']==app['id'])['url']==app['url']
  else:
   for app in row['sourceActions']:
    if app['operation']=='append-if-id-absent':assert app['source']['id']not in{s['id']for s in sources};sources.append(copy.deepcopy(app['source']))
    else:assert next(s for s in sources if s['id']==app['id'])['url']==app['url']
  assert sha(canon(sources))==row['expectedBeforeSourcesCanonicalSha256'if reverse else'afterSourcesCanonicalSha256']
  for leaf in row['interfaceLeaves']:
   iface=next(i for i in entity['interfaces']if i['id']==leaf['interfaceId']);assert sha(canon(iface))==leaf['afterCanonicalSha256'if reverse else'expectedBeforeCanonicalSha256'];before=copy.deepcopy(iface)
   if reverse:iface.clear();iface.update(copy.deepcopy(leaf['before']))
   else:iface.update(copy.deepcopy(leaf['set']))
   assert sha(canon(iface))==leaf['expectedBeforeCanonicalSha256'if reverse else'afterCanonicalSha256'];assert {k:v for k,v in before.items()if k not in leaf['set']}=={k:v for k,v in iface.items()if k not in leaf['set']}
  assert {k:v for k,v in old.items()if k not in['sources','interfaces']}=={k:v for k,v in entity.items()if k not in['sources','interfaces']}

def checkFinal(KB,plan,A):
 count=0;ports=0
 for r in plan['finalTargets']:
  raw=KB[r['id']];assert sha(raw)==r['finalKnowledgeSha256'];k=json.loads(raw);fact=k['facts'][-1];value=fact['value'];assert fact['id']==('round07-fpc50-current-model-mechanical-review'if r['id'].startswith('seeed-xiao-epaper-ee04')else'round07-j3-current-model-mechanical-review');assert value['frozenModelEvidence']['commit']==r['modelEvidence']['commit'];bindings={x['file']:x['sha256']for x in r['assets']};assert value['modelSha256']==bindings['model.json'];assert value['sourceArtifacts']==[{**x,'url':'./assets/'+r['id']+'/'+x['file']}for x in r['assets']];assert value['wholeProductMechanicalComplete']is False and value['firmwareSupportAdded']is False;assert value['mechanicalReview']['batteryJ3']['exactSupplierRevisionProven']is False
  if r['id'].startswith('seeed-xiao-epaper-ee04'):assert value['mechanicalReview']['FPC50']['exactMPNAndShipmentRevisionProven']is False and value['mechanicalReview']['FPC50']['ownPhotoExteriorEstimateUncertaintyMm']==.5
  if A is None:continue
  for f in r['assets']:
   b=(A/f['path']).read_bytes();assert sha(b)==f['sha256']and len(b)==f['bytes'];count+=1
  model=read(A/('web/platform/assets/'+r['id']+'/model.json'));sm=read(A/('web/platform/assets/'+r['id']+'/source-manifest.json'));assert sm==model['provenance']['sources'];ms={s['id']:s for s in sm};ks={s['id']:s for s in k['sources']};cross=value['sameSourceAssertions']['sourceReceipts'];mapping={x['modelSourceId']:x['knowledgeSourceId']for x in cross}
  for rec in cross:
   q=ms[rec['modelSourceId']];s=ks[rec['knowledgeSourceId']];assert sha(canon(q))==rec['sourceRecordCanonicalSha256']
   if q.get('status')=='extracted':assert q['sha256']==rec['extractedMemberSha256']and s['sha256']==ms[q['archiveSourceId']]['sha256']
   elif rec['relationship']=='same-raw-SHA-artifact':assert q['sha256']==s['sha256']and s['status']=='fetched'and rec['modelReceiptFetchedAt']==q['fetchedAt']and rec['knowledgeReceiptFetchedAt']==s['fetchedAt']
   else:assert q['url']==s['url']and s['status']=='linked'
  expected=[]
  for anchor in model['connectorAnchors']:
   assert anchor['allowConnections']is False;port={x:copy.deepcopy(anchor[x])for x in['id','type','parentPart','positionMm','normal','tangent','mouthViewSamplesMm','basis','allowConnections']if x in anchor};port.update(readonly=True,sourceIds=list(dict.fromkeys(mapping[s]for s in anchor['sourceIds'])),modelSourceIds=anchor['sourceIds'],modelNotesSha256=sha(anchor.get('notes','').encode()));expected.append(port)
  assert value['observablePorts']==expected;ports+=len(expected)
 return count,ports

def main():
 p=argparse.ArgumentParser();p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--knowledge-root',type=pathlib.Path);p.add_argument('--material-repo',type=pathlib.Path);p.add_argument('--material-ref');p.add_argument('--index',type=pathlib.Path);p.add_argument('--catalog',type=pathlib.Path);p.add_argument('--asset-root',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--reverse',action='store_true');p.add_argument('--from-stage',choices=['00-initial29','01-j3','02-fpc50'],default='00-initial29');a=p.parse_args();assert bool(a.knowledge_root)!=bool(a.material_repo),'Choose exact knowledge directory or pinned material Git input';E=a.evidence.resolve();O=a.output.resolve();assert a.knowledge_root is None or O/'web/platform/knowledge'!=a.knowledge_root.resolve(),'Use separate output';plan=read(E/'replay-plan.json');deltaPacked=(E/plan['deltaPath']).read_bytes();assert sha(deltaPacked)==plan['deltaFileSha256'];deltaRaw=gzip.decompress(deltaPacked);assert sha(deltaRaw)==plan['deltaSha256'];delta=json.loads(deltaRaw);KB={}
 for r in plan['finalTargets']:
  if a.knowledge_root:KB[r['id']]=(a.knowledge_root/(r['id']+'.json')).read_bytes()
  else:
   assert not a.reverse and a.from_stage=='00-initial29'and(a.material_ref or plan['initialMaterialRef'])==plan['initialMaterialRef'];KB[r['id']]=subprocess.check_output(['git','show',plan['initialMaterialRef']+':'+plan['initialMaterialPathPrefix']+r['id']+'.json'],cwd=a.material_repo)
 index=read(a.index)if a.index else None;catalog=read(a.catalog)if a.catalog else None;catalogBefore=copy.deepcopy(catalog);indexBefore=copy.deepcopy(index);catalogPlans={s['id']:read(E/s['path'])for s in plan['catalogStages']}
 for s in plan['catalogStages']:assert sha((E/s['path']).read_bytes())==s['sha256']
 checkedReverse=checkFinal(KB,plan,a.asset_root)if a.reverse else(0,0)
 selected=delta['sourceStages'][next(i for i,s in enumerate(delta['sourceStages'])if s['id']==a.from_stage):];stages=list(reversed(selected))if a.reverse else selected;rows=[]
 for stage in stages:
  records=list(reversed(stage['records']))if a.reverse else stage['records']
  for row in records:
   KB[row['id']]=changeKB(KB[row['id']],row,a.reverse)
   if index is not None:changeIndex(index,row,a.reverse)
   rows.append({'stage':stage['id'],'id':row['id'],'sha256':sha(KB[row['id']]),'exact':True})
  if catalog is not None and stage['id']in catalogPlans:changeCatalog(catalog,catalogPlans[stage['id']],a.reverse)
 count,ports=checkedReverse
 if not a.reverse:count,ports=checkFinal(KB,plan,a.asset_root)
 out=O/'web/platform/knowledge';out.mkdir(parents=True,exist_ok=True)
 for pid,b in KB.items():(out/(pid+'.json')).write_bytes(b)
 if index is not None:
  changed={r['id']for r in plan['finalTargets']}
  for b,k in zip(indexBefore['entries'],index['entries']):assert b==k if b['id']not in changed else {x:v for x,v in b.items()if x!='updatedAt'}=={x:v for x,v in k.items()if x!='updatedAt'}
  (out/'index.json').write_bytes(enc(index))
 if catalog is not None:
  changed={r['id']for r in plan['finalTargets']}
  for b,k in zip(catalogBefore['items'],catalog['items']):
   if b['id']not in changed:assert b==k
  d=O/'web/platform/catalog';d.mkdir(parents=True,exist_ok=True);(d/'products.json').write_bytes(enc(catalog))
 for invalid in['2026-02-30T01:00:00Z','2026-13-01T01:00:00Z','2026-12-02T25:00:00Z','2026-12-02T01:00:00+00:00','2026-12-02']:
  try:utc(invalid)
  except(AssertionError,ValueError):pass
  else:raise AssertionError('InvalidUTC/calendar accepted')
 report={'schemaVersion':1,'direction':'explicit-reverse'if a.reverse else'forward','deltaSha256':sha(deltaRaw),'fromStage':a.from_stage,'stageDocumentCount':len(rows),'targetCount':len(KB),'allExactBeforeAfterGuards':True,'actualFinalAssetFilesChecked':count,'actualFinalReadonlyPortsChecked':ports,'onlyExactIDIndexUpdatedAtLeaves':index is not None,'onlyGuardedCatalogueSourcesAndInterfaceLeaves':catalog is not None,'explicitUTCCalendarNegativeChecks':True,'noRawBodiesOrOldFullKBRequiredInEvidence':True,'rows':rows};(O/'replay-report.json').write_bytes(enc(report));print(json.dumps({k:v for k,v in report.items()if k!='rows'}))
if __name__=='__main__':main()
