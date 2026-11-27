#!/usr/bin/env python3
"""Validate isolated accessory candidates/knowledge and retained source identities.
This does not mutate a shared catalog or imply electrical/guest compatibility.
"""
import argparse,json,hashlib,datetime
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from m5_accessory_knowledge import timestamp
ROOT=Path(__file__).resolve().parents[1]
def research_archive(source,plan,directory,cache):
 assert cache,'Missing explicit source cache'
 docs=plan.get('publicDocumentationEvidence',{})
 if source['id']==docs.get('sourceId'):
  assert docs['originalPublicHtmlOmitted'];entry=dict(cacheFile='official-docs.html',derivedEvidence=docs)
 else:
  rows=[x for x in plan.get('researchOnlySourceArchives',[])if x['sourceId']==source['id']];assert len(rows)==1,'Missing/ambiguous research-only source declaration';entry=rows[0]
 name=entry['cacheFile'];assert isinstance(name,str)and Path(name).name==name and name not in['.','..'],'Unsafe research source cache file'
 derived=entry['derivedEvidence'];file=derived['file'];assert Path(file).name==file and file not in['.','..'],'Unsafe derived evidence file';excerpt=directory/file;assert hashlib.sha256(excerpt.read_bytes()).hexdigest()==derived['sha256']
 origin=json.loads(excerpt.read_text())['originalAcquisition']
 assert all(origin[k]==source[k]for k in['id','url','resolvedUrl','mediaType','bytes','sha256','archiveName']),'Derived evidence acquisition differs from source'
 original=source.get('acquisitionTimestampOriginal',source['fetchedAt'])
 assert original==origin['fetchedAt'],'Original acquisition precision changed'
 assert source['fetchedAt']in[original,timestamp(original).strftime('%Y-%m-%dT%H:%M:%SZ')],'Canonical acquisition time changed'
 return cache/plan['sku']/name
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('candidates',type=Path);p.add_argument('--write',type=Path);p.add_argument('--source-cache',type=Path);a=p.parse_args();items=json.load(open(a.candidates))['items'];ids=[x['id']for x in items];assert len(set(ids))==len(ids);v=Draft202012Validator(json.load(open(ROOT/'web/platform/schemas/knowledge.schema.json')),format_checker=FormatChecker());results=[]
 for e in items:
  id=e['id'];k=json.load(open(ROOT/'web/platform/knowledge'/str(id+'.json')));v.validate(k);assert k['catalogId']==id and k['kind']=='accessory';src={s['id']:s for s in k['sources']};assert len(src)==len(k['sources']);facts=k['facts']+k['unknowns'];assert len({f['id']for f in facts})==len(facts)
  for f in facts:
   assert all(x in src for x in f['sourceIds'])
   if f['basis']!='unknown':assert any(src[x]['status']=='fetched'for x in f['sourceIds'])
  for asset in k['assets']:assert src[asset['sourceId']]['url']==asset['url']
  for s in src.values():
   if s.get('discoveredFrom'):assert s['discoveredFrom']in src
   if s['status']=='fetched':
    assert s['fetchedAt']<=k['updatedAt'];archive=ROOT/'web/platform/assets'/id/s['archiveName']
    if not archive.exists():
     directory=ROOT/'web/platform/assets'/id;plan=json.load(open(directory/'model-plan.json'));archive=research_archive(s,plan,directory,a.source_cache)
    b=archive.read_bytes();assert len(b)==s['bytes']and hashlib.sha256(b).hexdigest()==s['sha256']
  results.append(dict(id=id,knowledgeSchema='passed',sourceReferences='passed',archiveHashes='passed',sourceCount=len(src)))
 out=dict(method=__doc__,results=results);print(json.dumps(out,indent=2))
 if a.write:a.write.parent.mkdir(exist_ok=True,parents=True);a.write.write_text(json.dumps(out,indent=2)+'\n')
if __name__=='__main__':main()
