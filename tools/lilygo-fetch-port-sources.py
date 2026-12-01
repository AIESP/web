#!/usr/bin/env python3
"""Fetch official per-product documentation; retain receipt and discovery tokens."""
import argparse,concurrent.futures,datetime,hashlib,json,re,urllib.request
from pathlib import Path

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);args=ap.parse_args();here=Path(__file__).resolve().parents[1]
 targets=json.loads((here/'docs/platform/evidence/ports-lilygo-20261201/targets.json').read_text()); products={x['id']:x for x in json.loads((args.source_root/'web/platform/catalog/products.json').read_text())['items']}
 def fetch(t):
  p=products[t['id']]; sources=p.get('sources',[])
  wiki=next((s.get('url') for s in sources if 'wiki.lilygo.cc' in s.get('url','')),None)
  if not wiki: wiki=next((s.get('url') for s in sources if 'Xinyuan-LilyGO' in s.get('url','') and 'README' in s.get('url','')),None)
  result={'id':t['id'],'url':wiki,'status':'no-official-page-selected','reviewStatus':'fetched-token-discovery-is-not-physical-inventory'}
  if not wiki:return result
  try:
   with urllib.request.urlopen(urllib.request.Request(wiki,headers={'User-Agent':'AIESP source audit'}),timeout=30) as f:
    raw=f.read();result.update(status='fetched',resolvedUrl=f.url,fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),mediaType=f.headers.get('Content-Type'),bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest())
   text=raw.decode('utf-8','replace');text=re.sub('<[^>]+>',' ',text);text=re.sub(r'\s+',' ',text)
   result['connectorSearchTokens']={term:bool(re.search(term,text,re.I)) for term in ['USB','battery','JST','Qwiic','Grove','microSD','TF card','antenna','SIM card','RJ45','header','FPC']}
   result['cadLinks']=sorted(set(re.findall(r'https?[^\s"<>]+\.(?:step|stp|stl|dwg|dxf|zip)(?:\?[^\s"<>]*)?',raw.decode('utf-8','replace'),re.I)))
  except Exception as e:result.update(status='failed',error=str(e))
  return result
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool: rows=list(pool.map(fetch,targets))
 args.output.mkdir(parents=True,exist_ok=True);(args.output/'official-page-receipts.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n');print({s:sum(x['status']==s for x in rows) for s in sorted(set(x['status'] for x in rows))})
if __name__=='__main__':main()
