#!/usr/bin/env python3
import argparse,copy,hashlib,json,subprocess,tarfile
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
CORE='e6977a60a28c5e2273d4c8bd27ea0b618b6bb609'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def err(v,j):return sorted([{'path':'/'+ '/'.join(map(str,e.absolute_path)),'schemaPath':'/'+ '/'.join(map(str,e.absolute_schema_path)),'message':e.message}for e in v.iter_errors(j)],key=lambda x:(x['path'],x['schemaPath'],x['message']))
ap=argparse.ArgumentParser();ap.add_argument('--central-root',type=Path,required=True);ap.add_argument('--brand-repository',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);ap.add_argument('--prior-tar',type=Path,required=True);a=ap.parse_args();D=a.proposal;p=json.loads((D/'change-plan.json').read_text());assert sha(a.prior_tar)==p['requiredPriorKnowledgeTarSha256'];schemas={}
for n in['knowledge','knowledge-index']:
 b=subprocess.check_output(['git','-C',str(a.central_root),'show',CORE+':web/platform/schemas/'+n+'.schema.json']);schemas[n]=(json.loads(b),hashlib.sha256(b).hexdigest())
kv=Draft202012Validator(schemas['knowledge'][0],format_checker=FormatChecker());iv=Draft202012Validator(schemas['knowledge-index'][0],format_checker=FormatChecker());rows=[]
for f in p['files']:
 assert sha(D/f['before'])==f['beforeSha256']and sha(D/f['after'])==f['afterSha256'];before=json.loads((D/f['before']).read_text());after=json.loads((D/f['after']).read_text());assert after['sources'][:-1]==before['sources']and after['facts'][:-1]==before['facts']and all(after[k]==before[k]for k in before if k not in['facts','sources','updatedAt']);be=err(kv,before);ae=err(kv,after);assert not be and not ae,(be,ae);ids={s['id']for s in after['sources']};assert all(set(x['sourceIds'])<=ids for x in after['facts']+after['unknowns']);v=after['facts'][-1]['value'];assert v['manufacturerStatement']is False and v['newNetworkCaptures']==0 and v['physicalUsbContactFrameAccepted']is False
 for k in['finalModel','finalModelPlan']:
  r=v[k];b=subprocess.check_output(['git','-C',str(a.brand_repository),'show',r['commit']+':'+r['path']]);assert hashlib.sha256(b).hexdigest()==r['sha256']and len(b)==r['bytes']
 rows.append({'id':after['id'],'beforeSha256':f['beforeSha256'],'afterSha256':f['afterSha256'],'beforeErrors':be,'afterErrors':ae,'allPriorSourcesExactPrefixAndOtherFieldsExceptFactsSourcesUpdatedAtExact':True,'allPriorFactsExactPrefix':True,'newSourceRecords':1})
bodyRows=[]
for ref in p['adoptedEarlierRawBodies']:
 f=ref['fixedGit'];body=subprocess.check_output(['git','-C',str(a.brand_repository),'show',f['commit']+':'+f['path']]);assert hashlib.sha256(body).hexdigest()==f['sha256']and len(body)==f['bytes'];bodyRows.append({'sourceId':ref['sourceId'],'sha256':f['sha256'],'bytes':f['bytes'],'originalFetchedAt':ref['originalFetchedAt'],'fixedMaterialRawBodyActual':True})
 for row in p['files']:
  j=json.loads((D/row['after']).read_text());source=j['sources'][-1];assert source['id']==ref['sourceId']and source['sha256']==f['sha256']and source['bytes']==f['bytes']and source['archiveName']==ref['originalArchiveName']and source['fetchedAt']==ref['originalFetchedAt'];assert source['fetchedAt']=='2026-12-02T12:45:54.179496Z'
before=json.loads((D/'before/web/platform/knowledge/index.json').read_text());after=copy.deepcopy(before)
with tarfile.open(a.prior_tar,'r:gz')as t:
 prior=json.load(t.extractfile('change-plan.json'));compiled=json.load(t.extractfile('before/web/platform/knowledge/index.json'))
 for r in prior['singleIdIndexPatches']:
  q=json.load(t.extractfile(r['file']));entry=next(e for e in compiled['entries']if e['id']==q['id']);assert entry==q['beforeEntry'];entry['updatedAt']=q['proposedUpdatedAt']
 assert compiled==before
for r in p['singleIdIndexPatches']:
 assert sha(D/r['file'])==r['sha256'];q=json.loads((D/r['file']).read_text());entry=next(e for e in after['entries']if e['id']==q['id']);assert entry==q['beforeEntry'];entry['updatedAt']=q['proposedUpdatedAt']
be=err(iv,before);ae=err(iv,after);assert be==ae;actual=json.loads((a.central_root/'web/platform/knowledge/index.json').read_text());actualAfter=copy.deepcopy(actual)
for r in p['singleIdIndexPatches']:
 q=json.loads((D/r['file']).read_text());entry=next(e for e in actualAfter['entries']if e['id']==q['id']);assert {k:v for k,v in entry.items()if k!='updatedAt'}=={k:v for k,v in q['beforeEntry'].items()if k!='updatedAt'};entry['updatedAt']=q['proposedUpdatedAt']
abe=err(iv,actual);aae=err(iv,actualAfter);assert abe==aae;out={'validator':'jsonschema4.25.1 Draft202012Validator+FormatChecker','pinnedCoreCommit':CORE,'schemas':{k:v[1]for k,v in schemas.items()},'records':rows,'indexBeforeErrors':len(be),'indexAfterErrors':len(ae),'newIndexErrors':0,'actualBaselineIndexErrors':len(abe),'actualAfterTimestampErrors':len(aae),'actualIndexNewErrors':0,'onlyTwoSingleIdTimestampLeaves':True,'newNetworkCaptures':0,'adoptedEarlierPhotoBodyChecks':bodyRows,'centralWrites':False};(D/'schema-checks.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({'KBbefore':0,'KBafter':0,'indexBefore':len(be),'indexAfter':len(ae),'newErrors':0}))
