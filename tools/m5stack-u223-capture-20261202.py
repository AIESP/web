#!/usr/bin/env python3
"""Capture this SKU's actual primary URLs with timestamps and byte receipts; preserve failures."""
import argparse,concurrent.futures,datetime,hashlib,json,urllib.request,urllib.error
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--model',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--receipts',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);a.receipts.parent.mkdir(parents=True,exist_ok=True);rows=json.loads(a.model.read_text())['provenance']['sources'];seen=set();sources=[]
for s in rows:
 if s['url']not in seen:seen.add(s['url']);sources.append(s)
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
def fetch(s):
 ext=Path(s['url'].split('?')[0]).suffix or'.html';name='u223-'+s['id']+ext;r={'id':'u223-'+s['id']+'-recheck-20261202','title':'Own 8Servos2 Chain U223 '+s['id']+' primary-source recheck','kind':s.get('kind','product-page'),'url':s['url'],'archiveName':name,'attemptedAt':now()}
 try:
  req=urllib.request.Request(s['url'],headers={'User-Agent':'AIESP source geometry review'})
  with urllib.request.urlopen(req,timeout=45)as f:b=f.read();r.update(httpStatus=f.status,resolvedUrl=f.url,mediaType=f.headers.get_content_type())
  (a.out/name).write_bytes(b);r.update(status='fetched',fetchedAt=now(),sha256=hashlib.sha256(b).hexdigest(),bytes=len(b));r['checkedAt']=r['fetchedAt'][:10]
 except Exception as e:r.update(status='failed',error=str(e))
 return r
with concurrent.futures.ThreadPoolExecutor(max_workers=6)as ex:results=list(ex.map(fetch,sources))
a.receipts.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'attempted':len(results),'fetched':sum(x['status']=='fetched'for x in results),'failed':[x['id']for x in results if x['status']!='fetched']}))
