#!/usr/bin/env python3
import argparse,copy,hashlib,json,subprocess,tarfile
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
CORE='e6977a60a28c5e2273d4c8bd27ea0b618b6bb609'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def errors(v,j):return sorted([{'path':'/'+ '/'.join(map(str,e.absolute_path)),'schemaPath':'/'+ '/'.join(map(str,e.absolute_schema_path)),'message':e.message}for e in v.iter_errors(j)],key=lambda r:(r['path'],r['schemaPath'],r['message']))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--central-root',type=Path,required=True);ap.add_argument('--brand-repository',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);ap.add_argument('--prior-tar',type=Path,required=True);a=ap.parse_args();D=a.proposal;schemas={}
 for n in['knowledge','knowledge-index']:
  b=subprocess.check_output(['git','-C',str(a.central_root),'show',CORE+':web/platform/schemas/'+n+'.schema.json']);schemas[n]=(json.loads(b),hashlib.sha256(b).hexdigest())
 kv=Draft202012Validator(schemas['knowledge'][0],format_checker=FormatChecker());iv=Draft202012Validator(schemas['knowledge-index'][0],format_checker=FormatChecker());plan=json.loads((D/'change-plan.json').read_text());assert sha(a.prior_tar)==plan['requiredPriorKnowledgeTarSha256'];rows=[];bodyRows=[]
 for r in plan['sourceBodies']:
  f=r['fixedGit'];b=subprocess.check_output(['git','-C',str(a.brand_repository),'show',f['commit']+':'+f['path']]);assert hashlib.sha256(b).hexdigest()==f['sha256']and len(b)==f['bytes'];bodyRows.append({'sourceId':r['sourceId'],'sha256':f['sha256'],'bytes':len(b),'originalFetchedAt':r['originalFetchedAt'],'fixedMaterialBodyActual':True})
 for f in plan['files']:
  assert sha(D/f['before'])==f['beforeSha256']and sha(D/f['after'])==f['afterSha256'];b=json.loads((D/f['before']).read_text());j=json.loads((D/f['after']).read_text());assert all(j[k]==b[k]for k in b if k not in['facts','sources','updatedAt']);assert j['facts'][:-1]==b['facts']and j['sources'][:-2]==b['sources'];be=errors(kv,b);ae=errors(kv,j);assert not be and not ae,(be,ae);ids={s['id']for s in j['sources']};assert len(ids)==len(j['sources']);assert all(set(x['sourceIds'])<=ids for x in j['facts']+j['unknowns'])
  for source in j['sources'][-2:]:
   r=next(r for r in plan['sourceBodies']if r['sourceId']==source['id']);assert source['sha256']==r['fixedGit']['sha256']and source['bytes']==r['fixedGit']['bytes']and source['fetchedAt']==r['originalFetchedAt']and source['archiveName']==r['originalArchiveName'];assert source['fetchedAt'].endswith('Z')
  rows.append({'id':j['id'],'beforeSha256':f['beforeSha256'],'afterSha256':f['afterSha256'],'beforeErrors':be,'afterErrors':ae,'oldSourcesFactsExactPrefix':True,'allOtherFieldsOutsideFactsSourcesUpdatedAtExact':True,'newSourceRecords':2,'newOriginalPhotoUtcExact':True})
 before=json.loads((D/'before/web/platform/knowledge/index.json').read_text());after=copy.deepcopy(before);actual=json.loads((a.central_root/'web/platform/knowledge/index.json').read_text());actualAfter=copy.deepcopy(actual)
 with tarfile.open(a.prior_tar,'r:gz')as t:
  pp=json.load(t.extractfile('change-plan.json'));compiled=json.load(t.extractfile('before/web/platform/knowledge/index.json'))
  for r in pp['singleIdIndexPatches']:
   p=json.load(t.extractfile(r['file']));entry=next(e for e in compiled['entries']if e['id']==p['id']);assert entry==p['beforeEntry'];entry['updatedAt']=p['proposedUpdatedAt']
  assert compiled==before
 ids={p['id']for p in plan['singleIdIndexPatches']}
 for original,prior in zip(actual['entries'],before['entries']):
  assert original==prior if original['id']not in ids else{k:v for k,v in original.items()if k!='updatedAt'}=={k:v for k,v in prior.items()if k!='updatedAt'}
 for p in plan['singleIdIndexPatches']:
  assert sha(D/p['file'])==p['sha256'];patch=json.loads((D/p['file']).read_text());e=next(e for e in after['entries']if e['id']==patch['id']);assert e==patch['beforeEntry'];e['updatedAt']=patch['proposedUpdatedAt'];e=next(e for e in actualAfter['entries']if e['id']==patch['id']);e['updatedAt']=patch['beforeEntry']['updatedAt'];assert e==patch['beforeEntry'];e['updatedAt']=patch['proposedUpdatedAt']
 be=errors(iv,before);ae=errors(iv,after);abe=errors(iv,actual);aae=errors(iv,actualAfter);assert be==ae and abe==aae;result={'validator':'jsonschema4.25.1 Draft202012Validator + FormatChecker','pinnedCoreCommit':CORE,'schemas':{k:v[1]for k,v in schemas.items()},'records':rows,'newPhotoBodies':bodyRows,'indexBeforeErrors':len(be),'indexAfterErrors':len(ae),'newIndexErrors':0,'actualBaselineIndexErrors':len(abe),'actualBaselineWithRequiredPriorSnapshotAndNewTimestampErrors':len(aae),'actualIndexNewErrors':0,'onlyTwoSingleIdTimestampLeaves':True,'centralWrites':False};(D/'schema-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'knowledge':[(r['id'],len(r['beforeErrors']),len(r['afterErrors']))for r in rows],'newFixedMaterialPhotoBodies':len(bodyRows),'indexBefore':len(be),'indexAfter':len(ae),'new':0}))
if __name__=='__main__':main()
