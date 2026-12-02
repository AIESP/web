#!/usr/bin/env python3
"""Replay only the single guarded IPS147 SKTA knowledge deltas into a separate directory.
No manufacturer raw files, geometry, renderer or input root is mutated.
"""
import argparse,copy,datetime,gzip,hashlib,json,pathlib,re,io,zipfile

def require(v,n):
 if not v:raise ValueError(n)
def sha(b):return hashlib.sha256(b).hexdigest()
def canon(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def encode(v):return (json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
def utc(s):
 require(isinstance(s,str)and re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z',s),'UTC-Z required')
 datetime.datetime.fromisoformat(s[:-1]+'+00:00')
def dates(v):
 if isinstance(v,list):
  for x in v:dates(x)
 elif isinstance(v,dict):
  for k,x in v.items():
   if k in['updatedAt','fetchedAt','attemptedAt','generatedAt']and isinstance(x,str):utc(x)
   dates(x)
def source_closure(k):
 sources={s['id']:s for s in k['sources']};require(len(sources)==len(k['sources']),'Duplicate source ID');dates(k)
 for fact in k['facts']+k['unknowns']:
  require(set(fact['sourceIds'])<=set(sources),'Dangling knowledge source')
  if fact['basis']!='unknown':require(any(sources[s]['status']=='fetched'for s in fact['sourceIds']),'Missing actual fetched basis')
 value=k['facts'][-1]['value'];require(value['wholeProductMechanicalComplete']is False and value['firmwareSupportAdded']is False,'Unsupported completion');require(all(p['readonly']is True and p['allowConnections']is False for p in value['observablePorts']),'Readonly observation upgraded')
def verify_model(k,root):
 val=k['facts'][-1]['value'];actual={}
 for row in val['sourceArtifacts']:
  raw=(root/row['path']).read_bytes();require(sha(raw)==row['sha256']and len(raw)==row['bytes'],'Actual final artifact mismatch '+row['path']);actual[row['file']]=raw
 m=json.loads(actual['model.json']);require(sha(actual['model.json'])==val['modelSha256'],'Current model mismatch')
 for name,h in m['artifacts'].items():require(sha(actual[name])==h,'Model artifact closure')
 require(json.loads(actual['source-manifest.json'])==m['provenance']['sources'],'Model source manifest');require(m['presentation']==val['screenPresentation'],'Screen or carrier mismatch');cross=val['sameSourceAssertions']['sourceReceipts'];mapping={r['modelSourceId']:r['knowledgeSourceId']for r in cross};ports=[]
 for a in m['connectorAnchors']:
  r=copy.deepcopy(a);r['modelSourceIds']=r.pop('sourceIds');r['sourceIds']=list(dict.fromkeys(mapping[x]for x in r['modelSourceIds']));r['readonly']=True;ports.append(r)
 require(ports==val['observablePorts'],'Actual port position/normal/source/RO mismatch');ms={s['id']:s for s in m['provenance']['sources']};ks={s['id']:s for s in k['sources']};require(set(mapping)==set(ms),'Incomplete source mapping')
 for r in cross:
  q=ms[r['modelSourceId']];s=ks[r['knowledgeSourceId']];require(sha(canon(q))==r['sourceRecordCanonicalSha256'],'Source record mismatch')
  if q['status']=='extracted':require(s['sha256']==ms[q['archiveSourceId']]['sha256']and r['memberSha256']==q['sha256'],'Extracted receipt mismatch')
  elif q['status']=='fetched':require(s['status']=='fetched'and s['sha256']==q['sha256']and s['url']==q['url'],'Same-source mismatch')
  else:require(s['status']=='linked'and s['url']==q['url'],'Linked source mismatch')
 for q in ms.values():
  if q.get('status')=='extracted':
   parent=ms[q['archiveSourceId']];require(parent['status']=='fetched','Extracted source parent mustbe fetched');member=zipfile.ZipFile(io.BytesIO(actual[parent['file']])).read(q['archiveMember']);require(sha(member)==q['sha256']and member==actual[q['file']],'Actual archive member byte closure')
 return len(actual),len(ports)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--evidence',type=pathlib.Path,default=pathlib.Path(__file__).resolve().parents[1]/'docs/platform/evidence/seeed-ips147-skta-knowledge-20261202');p.add_argument('--root',type=pathlib.Path,required=True,help='Caller-owned assembled before (or after for --reverse)');p.add_argument('--output-root',type=pathlib.Path,required=True);p.add_argument('--asset-root',type=pathlib.Path,help='Optional actual final assembled assets, exact all-artifact/port verification');p.add_argument('--reverse',action='store_true');p.add_argument('--emit-index',action='store_true',help='Also emit a private derived full index for verification. Default emits only one leaf patch.');args=p.parse_args();E=args.evidence.resolve();root=args.root.resolve();out=args.output_root.resolve();require(root!=out and not out.is_relative_to(root),'Output must be outside input root');plan=json.loads((E/'replay-plan.json').read_text());raw=(E/'knowledge-deltas.json.gz').read_bytes();require(sha(raw)==plan['deltaGzipSha256'],'Delta gzip guard');decoded=gzip.decompress(raw);require(sha(decoded)==plan['deltaJsonSha256'],'Delta decoded guard');d=json.loads(decoded);require(len(d['products'])==1 and d['products'][0]['id']=='seeed-xiao-ips-147','Single147 ID only');index=json.loads((root/'web/platform/knowledge/index.json').read_text());originalIndex=copy.deepcopy(index);writes=[];rows=[];totalAssets=totalPorts=0
 for row in d['products']:
  pid=row['id'];rel='web/platform/knowledge/'+pid+'.json';beforeRaw=(root/rel).read_bytes();require(sha(beforeRaw)==row['afterSha256'if args.reverse else'beforeSha256'],'Exact KB input guard '+pid);k=json.loads(beforeRaw);original=copy.deepcopy(k);patch=row['indexPatch'];entry=next(e for e in index['entries']if e['id']==pid);oldEntry=copy.deepcopy(entry)
  if args.reverse:
   require(entry['updatedAt']==patch['set']['updatedAt'],'Reverse index timestamp');source_closure(k)
   if args.asset_root:
    na,np=verify_model(k,args.asset_root.resolve());totalAssets+=na;totalPorts+=np
   require(k['facts'][row['expectedOldFactsCount']:]==row['newFacts']and k['sources'][row['expectedOldSourceCount']:]==row['newSources'],'Reverse exact append guard');n=len(row['appendCollectionNotes']);require(k['collectionNotes'][-n:]==row['appendCollectionNotes'],'Reverse notes guard');k['facts']=k['facts'][:row['expectedOldFactsCount']];k['sources']=k['sources'][:row['expectedOldSourceCount']];k['collectionNotes']=k['collectionNotes'][:-n];k['updatedAt']=patch['expectedBeforeUpdatedAt'];entry['updatedAt']=patch['expectedBeforeUpdatedAt'];require(sha(canon(entry))==patch['expectedBeforeEntrySha256'],'Reverse exact index entry guard')
  else:
   require(len(k['facts'])==row['expectedOldFactsCount']and len(k['sources'])==row['expectedOldSourceCount'],'Prefix counts');require(sha(canon(entry))==patch['expectedBeforeEntrySha256']and entry['updatedAt']==patch['expectedBeforeUpdatedAt'],'ID index before guard');k['facts']+=copy.deepcopy(row['newFacts']);k['sources']+=copy.deepcopy(row['newSources']);k['collectionNotes']+=row['appendCollectionNotes'];k['updatedAt']=row['updatedAt'];entry.update(patch['set']);source_closure(k)
   if args.asset_root:
    na,np=verify_model(k,args.asset_root.resolve());totalAssets+=na;totalPorts+=np
  output=encode(k);require(sha(output)==row['beforeSha256'if args.reverse else'afterSha256'],'Exact reconstructed output '+pid);require({x:v for x,v in original.items()if x not in['facts','sources','collectionNotes','updatedAt']}=={x:v for x,v in k.items()if x not in['facts','sources','collectionNotes','updatedAt']},'Non-append fields changed');writes.append((out/rel,output));leaf={'id':pid,'expectedBeforeEntrySha256':sha(canon(oldEntry)),'expectedBeforeUpdatedAt':oldEntry['updatedAt'],'set':{'updatedAt':entry['updatedAt']}};writes.append((out/'index-patches'/(pid+'.json'),encode(leaf)));rows.append({'id':pid,'inputSha256':sha(beforeRaw),'outputSha256':sha(output)})
 for b,a in zip(originalIndex['entries'],index['entries']):
  require({k:v for k,v in b.items()if k!='updatedAt'}=={k:v for k,v in a.items()if k!='updatedAt'},'Other index fields changed')
  if b['id']not in{r['id']for r in d['products']}:require(b==a,'Other index entry changed')
 require({k:v for k,v in index.items()if k!='entries'}=={k:v for k,v in originalIndex.items()if k!='entries'},'Global index metadata changed')
 if args.emit_index:writes.append((out/'web/platform/knowledge/index.json',encode(index)))
 for f,b in writes:require(not f.exists()or f.read_bytes()==b,'Refusing conflicting output '+str(f))
 for f,b in writes:f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(b)
 print(json.dumps({'direction':'reverse'if args.reverse else'forward','knowledgeRecords':len(rows),'singleIDIndexPatches':len(rows),'actualFinalArtifactsChecked':totalAssets,'actualReadonlyPortsChecked':totalPorts,'rows':rows,'inputRootNotMutated':True,'noBrowserRunOrRuntimeSupportClaim':True}))
if __name__=='__main__':main()
