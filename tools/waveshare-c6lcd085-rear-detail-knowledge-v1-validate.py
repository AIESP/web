#!/usr/bin/env python3
import argparse,copy,hashlib,json,subprocess,tarfile
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
CORE='e6977a60a28c5e2273d4c8bd27ea0b618b6bb609'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def errors(v,j):return sorted([{'path':'/'+ '/'.join(map(str,e.absolute_path)),'schemaPath':'/'+ '/'.join(map(str,e.absolute_schema_path)),'message':e.message}for e in v.iter_errors(j)],key=lambda r:(r['path'],r['schemaPath'],r['message']))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--central-root',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);ap.add_argument('--prior-tar',type=Path,required=True);a=ap.parse_args();D=a.proposal;schemas={}
 for n in['knowledge','knowledge-index']:
  b=subprocess.check_output(['git','-C',str(a.central_root),'show',CORE+':web/platform/schemas/'+n+'.schema.json']);schemas[n]=(json.loads(b),hashlib.sha256(b).hexdigest())
 kv=Draft202012Validator(schemas['knowledge'][0],format_checker=FormatChecker());iv=Draft202012Validator(schemas['knowledge-index'][0],format_checker=FormatChecker());plan=json.loads((D/'change-plan.json').read_text());rows=[]
 for f in plan['files']:
  assert sha(D/f['before'])==f['beforeSha256']and sha(D/f['after'])==f['afterSha256'];b=json.loads((D/f['before']).read_text());j=json.loads((D/f['after']).read_text());assert all(j[k]==b[k]for k in b if k not in['facts','sources','updatedAt']);assert j['facts'][:-1]==b['facts']and j['sources']==b['sources'];be=errors(kv,b);ae=errors(kv,j);assert not be and not ae,(be,ae);ids={s['id']for s in j['sources']};assert len(ids)==len(j['sources']);assert all(set(x['sourceIds'])<=ids for x in j['facts']+j['unknowns']);new=j['sources'][-1];assert new['fetchedAt']=='2026-12-02T05:42:26.912887Z'and new['sha256']=='e4d2bd1de8848a878c4335b942eb7edaa57785c62187d0e9ccbe097d4d97adec';rows.append({'id':j['id'],'beforeErrors':be,'afterErrors':ae,'oldSourcesFactsExactPrefix':True,'oldAssetsRawRuntimeSummaryUnknownsPreserved':True,'originalNewBoardPhotoUtcExact':True})
 before=json.loads((D/'before/web/platform/knowledge/index.json').read_text());after=copy.deepcopy(before);actual=json.loads((a.central_root/'web/platform/knowledge/index.json').read_text());actualAfter=copy.deepcopy(actual);ids=set()
 assert sha(a.prior_tar)==plan['requiredPriorKnowledgeTarSha256']
 with tarfile.open(a.prior_tar,'r:gz')as t:
  pp=json.load(t.extractfile('change-plan.json'));body=t.extractfile('raw/current-onboard-resources.webp').read();assert len(body)==67094 and hashlib.sha256(body).hexdigest()=='e4d2bd1de8848a878c4335b942eb7edaa57785c62187d0e9ccbe097d4d97adec'
  for p in pp['singleIdIndexPatches']:
   patch=json.load(t.extractfile(p['file']));entry=next(e for e in actualAfter['entries']if e['id']==patch['id']);assert entry==patch['beforeEntry'];entry['updatedAt']=patch['proposedUpdatedAt']
 assert actualAfter==before
 for p in plan['singleIdIndexPatches']:
  assert sha(D/p['file'])==p['sha256'];patch=json.loads((D/p['file']).read_text());ids.add(patch['id'])
  for index in[after,actualAfter]:
   entry=next(e for e in index['entries']if e['id']==patch['id']);assert entry==patch['beforeEntry'];entry['updatedAt']=patch['proposedUpdatedAt']
 for b,j in zip(before['entries'],after['entries']):assert b==j if b['id']not in ids else{k:v for k,v in b.items()if k!='updatedAt'}=={k:v for k,v in j.items()if k!='updatedAt'}
 be=errors(iv,before);ae=errors(iv,after);abe=errors(iv,actual);aae=errors(iv,actualAfter);assert be==ae and abe==aae;result={'validator':'jsonschema4.25.1 Draft202012Validator + FormatChecker','pinnedCoreCommit':CORE,'schemas':{k:v[1]for k,v in schemas.items()},'records':rows,'indexBeforeErrors':len(be),'indexAfterErrors':len(ae),'newIndexErrors':0,'actualIndexBeforeErrors':len(abe),'actualIndexAfterErrors':len(aae),'actualIndexNewErrors':0,'onlyTwoSingleIdTimestampLeaves':True,'centralWrites':False};(D/'schema-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'knowledge':[(r['id'],len(r['beforeErrors']),len(r['afterErrors']))for r in rows],'indexBefore':len(be),'indexAfter':len(ae),'new':0}))
if __name__=='__main__':main()
