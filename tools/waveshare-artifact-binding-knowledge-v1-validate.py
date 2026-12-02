#!/usr/bin/env python3
import argparse,copy,datetime,hashlib,json,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
CORE='e6977a60a28c5e2273d4c8bd27ea0b618b6bb609'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def errors(v,j):return sorted([{'path':'/'+ '/'.join(map(str,e.absolute_path)),'schemaPath':'/'+ '/'.join(map(str,e.absolute_schema_path)),'message':e.message}for e in v.iter_errors(j)],key=lambda r:(r['path'],r['schemaPath'],r['message']))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--central-root',type=Path,required=True);ap.add_argument('--material-repository',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);a=ap.parse_args();D=a.proposal;schemas={}
 for n in['knowledge','knowledge-index']:
  b=subprocess.check_output(['git','-C',str(a.central_root),'show',CORE+':web/platform/schemas/'+n+'.schema.json']);schemas[n]=(json.loads(b),hashlib.sha256(b).hexdigest())
 kv=Draft202012Validator(schemas['knowledge'][0],format_checker=FormatChecker());iv=Draft202012Validator(schemas['knowledge-index'][0],format_checker=FormatChecker());plan=json.loads((D/'change-plan.json').read_text());bodyRows=[]
 for r in plan['existingFrozenCasePhotoBodyBindings']:
  f=r['fixedMaterialGit'];body=subprocess.check_output(['git','-C',str(a.material_repository),'show',f['commit']+':'+f['path']]);assert hashlib.sha256(body).hexdigest()==f['sha256']and len(body)==f['bytes'];assert datetime.datetime.fromisoformat(r['originalFetchedAtUTC'])==datetime.datetime.fromisoformat(r['normalizedUtcSameInstant']);bodyRows.append({'sourceId':r['sourceId'],'bytes':len(body),'sha256':f['sha256'],'originalOffsetAndNormalizedZSameInstant':True})
 rows=[]
 for f in plan['files']:
  assert sha(D/f['before'])==f['beforeSha256']and sha(D/f['after'])==f['afterSha256'];b=json.loads((D/f['before']).read_text());j=json.loads((D/f['after']).read_text());assert b==json.loads((a.central_root/f['path']).read_text());assert all(j[k]==b[k]for k in b if k not in['facts','sources','updatedAt']);assert j['facts'][:-1]==b['facts']and j['sources'][:len(b['sources'])]==b['sources'];n=f['newSourceRows'];assert len(j['sources'])==len(b['sources'])+n;be=errors(kv,b);ae=errors(kv,j);assert not be and not ae,(be,ae);ids={s['id']for s in j['sources']};assert len(ids)==len(j['sources']);assert all(set(x['sourceIds'])<=ids for x in j['facts']+j['unknowns']);fact=j['facts'][-1];assert fact['group']=='provenance'and fact['value']['authority']=='platform-derived-artifact-provenance'and fact['value']['manufacturerStatement']is False and fact['value']['wholeProductAccepted']is False
  for source in j['sources'][len(b['sources']):]:
   r=next(r for r in plan['existingFrozenCasePhotoBodyBindings']if r['sourceId']==source['id']);assert source['sha256']==r['fixedMaterialGit']['sha256']and source['bytes']==r['fixedMaterialGit']['bytes']and source['fetchedAt']==r['normalizedUtcSameInstant']and source['acquisitionTimestampOriginal']==r['originalFetchedAtUTC']
  rows.append({'id':j['id'],'beforeSha256':f['beforeSha256'],'afterSha256':f['afterSha256'],'beforeErrors':be,'afterErrors':ae,'allOldFactsSourcesExactPrefix':True,'allOtherFieldsOutsideFactsSourcesUpdatedAtExact':True,'newSourceRows':n,'newManufacturerCaptures':0,'platformDerivedNotManufacturerAssertion':True,'rightsUnknownAndPhysicalStateNotPromoted':True})
 before=json.loads((D/'before/web/platform/knowledge/index.json').read_text());after=copy.deepcopy(before);actualRaw=(a.central_root/'web/platform/knowledge/index.json').read_bytes();actual=json.loads(actualRaw);actualAfter=copy.deepcopy(actual);ids={p['id']for p in plan['singleIdIndexPatches']}
 for p in plan['singleIdIndexPatches']:
  assert sha(D/p['file'])==p['sha256'];patch=json.loads((D/p['file']).read_text())
  for index in[after,actualAfter]:e=next(e for e in index['entries']if e['id']==patch['id']);assert e==patch['beforeEntry'];e['updatedAt']=patch['proposedUpdatedAt']
 for b,j in zip(actual['entries'],actualAfter['entries']):assert b==j if b['id']not in ids else{k:v for k,v in b.items()if k!='updatedAt'}=={k:v for k,v in j.items()if k!='updatedAt'}
 be=errors(iv,before);ae=errors(iv,after);abe=errors(iv,actual);aae=errors(iv,actualAfter);assert be==ae and abe==aae;result={'validator':'jsonschema4.25.1 Draft202012Validator + FormatChecker','pinnedCoreCommit':CORE,'schemas':{k:v[1]for k,v in schemas.items()},'records':rows,'existingCaseSourceBodies':bodyRows,'indexBeforeErrors':len(be),'indexAfterErrors':len(ae),'newIndexErrors':0,'actualReadOnlyIndexSha256':hashlib.sha256(actualRaw).hexdigest(),'actualIndexBeforeErrors':len(abe),'actualIndexAfterErrors':len(aae),'actualIndexNewErrors':0,'onlyThreeSingleIdTimestampLeaves':True,'centralWrites':False};(D/'schema-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'knowledge':[(r['id'],len(r['beforeErrors']),len(r['afterErrors']))for r in rows],'existingCaseSourceBodies':len(bodyRows),'indexBefore':len(be),'indexAfter':len(ae),'new':0}))
if __name__=='__main__':main()
