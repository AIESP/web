#!/usr/bin/env python3
"""Append this SKU current-doc gallery receipts without overwriting historical URL rechecks."""
import argparse,json,hashlib,datetime,urllib.request,concurrent.futures,re
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--captures',type=Path,required=True);p.add_argument('--receipts',type=Path,required=True);a=p.parse_args();rows=json.loads(a.receipts.read_bytes());doc=next(s for s in rows if s['id']=='a154-official-docs-recheck-20261202');text=(a.captures/doc['archiveName']).read_text();urls=list(dict.fromkeys(re.findall(r'https://[^\s"<>]+/1153/[^\s"<>]+',text)));urls=[u for u in urls if u.endswith(('.webp','.jpg','.png'))];seen={s['url']for s in rows};urls=[u for u in urls if u not in seen];stamp=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
def fetch(pair):
 i,url=pair;name='a154-current-doc-gallery-'+str(i)+Path(url).suffix;r={'id':'a154-current-doc-gallery-'+str(i)+'-20261202','title':'A154 current official documentation gallery '+str(i),'kind':'product-photo' if 'Chain_Return_'not in url else 'dimension-drawing','url':url,'archiveName':name,'attemptedAt':stamp(),'linkedFromSourceId':doc['id']}
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'AIESP source geometry review'}),timeout=45)as f:b=f.read();r.update(httpStatus=f.status,resolvedUrl=f.url,mediaType=f.headers.get_content_type())
  q=a.captures/name;assert not q.exists();q.write_bytes(b);r.update(status='fetched',fetchedAt=stamp(),sha256=hashlib.sha256(b).hexdigest(),bytes=len(b));r['checkedAt']=r['fetchedAt'][:10]
 except Exception as e:r.update(status='failed',error=str(e))
 return r
with concurrent.futures.ThreadPoolExecutor(max_workers=6)as ex:extra=list(ex.map(fetch,enumerate(urls)))
a.receipts.write_text(json.dumps(rows+extra,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'added':len(extra),'success':sum(r['status']=='fetched'for r in extra)}))
