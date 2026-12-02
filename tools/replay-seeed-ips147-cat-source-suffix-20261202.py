#!/usr/bin/env python3
"""Apply only four guarded catalogue-source metadata leaves to a caller-owned copy."""
import argparse,pathlib,json,hashlib,copy,datetime,re

def require(v,s):
 if not v:raise ValueError(s)
def canon(j):return json.dumps(j,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def sha(b):return hashlib.sha256(b).hexdigest()
def date(s):
 require(isinstance(s,str)and re.fullmatch(r'\d{4}-\d{2}-\d{2}',s),'Exact ISO calendar date required');datetime.date.fromisoformat(s)
def apply(catalog,plan,reverse=False):
 out=copy.deepcopy(catalog);products=[p for p in out['items']if p['id']==plan['productId']];require(len(products)==1,'Unique owned product ID');p=products[0];changed=[]
 for row in plan['sourceUpdates']:
  matches=[s for s in p['sources']if s['id']==row['sourceId']];require(len(matches)==1,'Unique owned source ID');s=matches[0];before=copy.deepcopy(s);require(sha(canon(s))==row['expectedAfterCanonicalJSONSha256'if reverse else'expectedBeforeCanonicalJSONSha256'],'Exact whole source guard '+row['sourceId']);require(set(row['set'])=={'title','checkedAt'},'Four-leaf scope only');date(row['set']['checkedAt']);require(isinstance(row['set']['title'],str)and row['set']['title'],'Nonempty source label')
  if reverse:
   require(all(s[k]==v for k,v in row['set'].items()),'Reverse exact leaf guard')
   for k in row['set']:del s[k]
  else:
   require(all(k not in s for k in row['set']),'Expected absent leaves');s.update(copy.deepcopy(row['set']))
  require(sha(canon(s))==row['expectedBeforeCanonicalJSONSha256'if reverse else'expectedAfterCanonicalJSONSha256'],'Result source guard');require({k:v for k,v in s.items()if k not in row['set']}=={k:v for k,v in before.items()if k not in row['set']},'Original source fields altered');changed.append(row['sourceId'])
 # No product model/KB/runtime/index or other sources are altered.
 baseline=copy.deepcopy(out)
 for row in plan['sourceUpdates']:
  src=next(s for s in baseline['items']if s['id']==plan['productId']);i=next(i for i,s in enumerate(src['sources'])if s['id']==row['sourceId']);src['sources'][i]=copy.deepcopy(next(s for s in catalog['items']if s['id']==plan['productId'])['sources'][i])
 require(baseline==catalog,'Unowned catalogue fields changed');return out,changed

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--catalog',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--reverse',action='store_true');a=p.parse_args();require(a.catalog.resolve()!=a.output.resolve(),'Never mutate input');plan=json.loads((a.evidence/'suffix-plan.json').read_text());data=json.loads(a.catalog.read_text());after,ids=apply(data,plan,a.reverse);body=(json.dumps(after,ensure_ascii=False,indent=2)+'\n').encode();require(not a.output.exists()or a.output.read_bytes()==body,'Conflicting output refused');a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_bytes(body);print(json.dumps({'direction':'reverse'if a.reverse else'forward','productId':plan['productId'],'sourcesChanged':ids,'leafChanges':4,'modelKBAssetsRuntimeIndexWrites':0,'outputSha256':sha(body)}))
if __name__=='__main__':main()
