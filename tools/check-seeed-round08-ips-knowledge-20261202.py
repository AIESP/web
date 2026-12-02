#!/usr/bin/env python3
"""Strict schema delta and unchanged-prefix acceptance for the three IPS KBs."""
import argparse,copy,datetime,gzip,hashlib,json,pathlib,re
import jsonschema

def require(v,n):
 if not v:raise ValueError(n)
def sha(b):return hashlib.sha256(b).hexdigest()
def canon(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def utc(s):
 require(isinstance(s,str)and re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z',s),'UTC-Z required');datetime.datetime.fromisoformat(s[:-1]+'+00:00')
def dates(v):
 if isinstance(v,list):
  for x in v:dates(x)
 elif isinstance(v,dict):
  for k,x in v.items():
   if k in['updatedAt','fetchedAt','attemptedAt','generatedAt']and isinstance(x,str):utc(x)
   dates(x)
def errors(v,k):return sorted([{'path':'/'.join(map(str,e.absolute_path)),'validator':e.validator,'message':e.message}for e in v.iter_errors(k)],key=lambda v:json.dumps(v,sort_keys=True))
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--evidence',type=pathlib.Path,default=pathlib.Path(__file__).resolve().parents[1]/'docs/platform/evidence/seeed-round08-ips-knowledge-closure-20261202');p.add_argument('--before-root',type=pathlib.Path,required=True);p.add_argument('--after-root',type=pathlib.Path,required=True);p.add_argument('--schema-root',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence;receipt=json.loads((E/'baseline-source-receipt.json').read_text());plan=json.loads((E/'replay-plan.json').read_text());raw=(E/'knowledge-deltas.json.gz').read_bytes();require(sha(raw)==plan['deltaGzipSha256'],'Delta gzip');decoded=gzip.decompress(raw);require(sha(decoded)==plan['deltaJsonSha256'],'Delta JSON');d=json.loads(decoded);fc=jsonschema.FormatChecker();schemas={}
 for name in ['knowledge.schema.json','knowledge-index.schema.json']:
  path='web/platform/schemas/'+name;body=(a.schema_root/path).read_bytes();require(sha(body)==next(r['sha256']for r in receipt['commonSources']if r['path']==path),'Pinned schema changed');schemas[name]=jsonschema.Draft202012Validator(json.loads(body),format_checker=fc)
 rows=[]
 for row in d['products']:
  path='web/platform/knowledge/'+row['id']+'.json';rb=(a.before_root/path).read_bytes();ra=(a.after_root/path).read_bytes();require(sha(rb)==row['beforeSha256']and sha(ra)==row['afterSha256'],'KB exact guards');before=json.loads(rb);after=json.loads(ra);be=errors(schemas['knowledge.schema.json'],before);ae=errors(schemas['knowledge.schema.json'],after);require(not[e for e in ae if e not in be],'New strict error');dates(after);require(after['facts'][:len(before['facts'])]==before['facts']and after['sources'][:len(before['sources'])]==before['sources']and after['collectionNotes'][:len(before['collectionNotes'])]==before['collectionNotes'],'Old prefixes changed');require({k:v for k,v in before.items()if k not in['facts','sources','collectionNotes','updatedAt']}=={k:v for k,v in after.items()if k not in['facts','sources','collectionNotes','updatedAt']},'Old assets/unknown/runtime field changed');rows.append({'id':row['id'],'beforeStrictErrors':len(be),'afterStrictErrors':len(ae),'newErrors':0,'prefixExact':True})
 ibody=(a.before_root/'web/platform/knowledge/index.json').read_bytes();require(sha(ibody)==next(r['sha256']for r in receipt['commonSources']if r['path']=='web/platform/knowledge/index.json'),'Index baseline bytes');index=json.loads(ibody);ie=errors(schemas['knowledge-index.schema.json'],index);before=copy.deepcopy(index)
 for row in d['products']:
  patch=row['indexPatch'];entry=next(e for e in index['entries']if e['id']==row['id']);require(sha(canon(entry))==patch['expectedBeforeEntrySha256'],'Index leaf guard');entry.update(patch['set'])
 ae=errors(schemas['knowledge-index.schema.json'],index);require(ie==ae,'Index old error fingerprint changed');require({k:v for k,v in before.items()if k!='entries'}=={k:v for k,v in index.items()if k!='entries'},'Global index fields');negative=0
 for s in ['2027-02-30T12:00:00Z','2026-13-01T01:00:00Z','2026-12-02T25:00:00Z','2026-12-02T01:61:00Z','2026-12-02T01:00:61Z','2026-12-02T01:00:00+00:00','2026-12-02']:
  try:utc(s)
  except ValueError:negative+=1
  else:raise ValueError('Calendar negative accepted')
 print(json.dumps({'knowledgeCount':len(rows),'knowledgeNewErrors':0,'rows':rows,'indexBeforeErrors':len(ie),'indexAfterErrors':len(ae),'indexBeforeFingerprintSha256':sha(canon(ie)),'indexAfterFingerprintSha256':sha(canon(ae)),'explicitUTCCalendarNegativesRejected':negative,'optionalDatetimePluginActive':fc.conforms('2027-02-30T25:99:99Z','date-time')is False,'noSourceSchemaOrCentralWrites':True}))
if __name__=='__main__':main()
