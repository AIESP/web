#!/usr/bin/env python3
"""Read-only schema/source-prefix and exact direct/previous-after convergence checks."""
import argparse,copy,hashlib,json,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
CORE='e6977a60a28c5e2273d4c8bd27ea0b618b6bb609'
def sha(b):return hashlib.sha256(b).hexdigest()
def write(p,j):p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def errors(v,j):return sorted([{'path':'/'+ '/'.join(map(str,e.absolute_path)),'schemaPath':'/'+ '/'.join(map(str,e.absolute_schema_path)),'message':e.message}for e in v.iter_errors(j)],key=lambda x:(x['path'],x['schemaPath'],x['message']))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--central-root',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);a=ap.parse_args();D=a.proposal;schemas={}
 for key in ['knowledge','knowledge-index']:
  raw=subprocess.check_output(['git','-C',str(a.central_root),'show',CORE+':web/platform/schemas/'+key+'.schema.json']);schemas[key]=(json.loads(raw),sha(raw))
 kv=Draft202012Validator(schemas['knowledge'][0],format_checker=FormatChecker());iv=Draft202012Validator(schemas['knowledge-index'][0],format_checker=FormatChecker());plan=json.loads((D/'change-plan.json').read_text());rows=[]
 for f in plan['files']:
  bb=(D/f['before']).read_bytes();pb=(D/f['beforeAfterPrior']).read_bytes();ab=(D/f['after']).read_bytes();assert sha(bb)==f['beforeSha256']and sha(pb)==f['beforePreviousAfterSha256']and sha(ab)==f['afterSha256'];b=json.loads(bb);p=json.loads(pb);j=json.loads(ab);assert all(j[k]==b[k]for k in b if k not in ['facts','sources','updatedAt']);assert j['facts'][:-1]==p['facts']and j['facts'][:len(b['facts'])]==b['facts'];assert j['sources'][:len(b['sources'])]==b['sources']and j['sources']==p['sources'];assert len(j['facts'])==len(p['facts'])+1;be=errors(kv,b);pe=errors(kv,p);ae=errors(kv,j);assert not be and not pe and not ae,(be,pe,ae);ids={s['id']for s in j['sources']};assert len(ids)==len(j['sources']);assert all(set(x['sourceIds'])<=ids for x in j['facts']+j['unknowns']);assert all(s['fetchedAt'].endswith('Z')and s['archiveName']and s['sha256']and s['bytes']>0 for s in j['sources']if s['status']=='fetched');rows.append({'id':j['id'],'beforeStrictErrors':be,'previousAfterStrictErrors':pe,'afterStrictErrors':ae,'originalSourcesExactPrefix':True,'allPreviousDepthUsbTfEstimatedSocWireFactsExact':True,'allOriginalFieldsOutsideFactsSourcesUpdatedAtExact':True,'sourceRowDifferenceFromPinnedBaseline':len(j['sources'])-len(b['sources']),'newSourceRecordsThisStage':0,'afterSha256':sha(ab)})
 before=json.loads((D/'before/web/platform/knowledge/index.json').read_text());direct=copy.deepcopy(before);via=copy.deepcopy(before);actualRaw=(a.central_root/'web/platform/knowledge/index.json').read_bytes();actual=json.loads(actualRaw);actualAfter=copy.deepcopy(actual)
 def apply(index,p):
  e=next(e for e in index['entries']if e['id']==p['id']);assert e==p['beforeEntry'];e['updatedAt']=p['proposedUpdatedAt']
 for p in plan['singleIdIndexPatches']:
  patch=json.loads((D/p['file']).read_text());apply(direct,patch);e=next(e for e in actualAfter['entries']if e['id']==p['id']);assert e['url']==patch['beforeEntry']['url']and e['updatedAt']==patch['beforeEntry']['updatedAt'];e['updatedAt']=patch['proposedUpdatedAt']
 for p in plan['singleIdIndexPatchesAfterPrior']:
  patch=json.loads((D/p['file']).read_text());entry=next(e for e in via['entries']if e['id']==p['id']);entry['updatedAt']=patch['beforeEntry']['updatedAt'];apply(via,patch)
 assert direct==via;be=errors(iv,before);ae=errors(iv,direct);assert be==ae;abe=errors(iv,actual);aae=errors(iv,actualAfter);assert abe==aae;ids={r['id']for r in rows}
 for b,j in zip(actual['entries'],actualAfter['entries']):assert b==j if b['id']not in ids else{k:v for k,v in b.items()if k!='updatedAt'}=={k:v for k,v in j.items()if k!='updatedAt'}
 write(D/'schema-checks.json',{'validator':'jsonschema4.25.1 Draft202012Validator + FormatChecker','pinnedCoreCommit':CORE,'knowledgeSchemaSha256':schemas['knowledge'][1],'indexSchemaSha256':schemas['knowledge-index'][1],'records':rows,'fullIndexBaselineErrorCount':len(be),'fullIndexAfterErrorCount':len(ae),'newIndexErrors':0,'actualReadOnlyIndexSha256':sha(actualRaw),'actualIndexBeforeErrors':len(abe),'actualIndexAfterErrors':len(aae),'actualIndexNewErrors':0,'oneSingleIdTimestampLeafOnly':True,'directAndPreviousAfterRoutesExactlyConverge':True,'noWholeIndexReplacementOrCentralWrites':True});print(json.dumps({'strictAfterErrors':[len(r['afterStrictErrors'])for r in rows],'sourceRowDifferenceFromPinnedBaseline':[r['sourceRowDifferenceFromPinnedBaseline']for r in rows],'newSourceRowsThisStage':0,'indexBefore':len(be),'after':len(ae),'new':0,'actualIndexBefore':len(abe),'actualAfter':len(aae),'routesConverge':True}))
if __name__=='__main__':main()
