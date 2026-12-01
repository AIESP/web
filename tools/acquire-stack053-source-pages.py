#!/usr/bin/env python3
"""Official exact stack source acquisitions, private cache only, no raw HTML publication."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request
from lxml import html
parser=argparse.ArgumentParser();parser.add_argument('--private-cache',type=pathlib.Path,required=True);args=parser.parse_args();root=args.private_cache;root.mkdir(parents=True,exist_ok=True)
def get(sku):
 p=root/sku;p.mkdir(exist_ok=True);url='https://docs.m5stack.com/en/products/sku/'+sku;when=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source/1.0'}),timeout=45)as r:b=r.read();rec=dict(id='official-docs',url=url,resolvedUrl=r.url,status='fetched',httpStatus=r.status,fetchedAt=when,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),archiveName='official-docs.html')
 (p/'official-docs.html').write_bytes(b);(p/'official-docs.receipt.json').write_text(json.dumps(rec,indent=2)+'\n');tree=html.fromstring(b);article=tree.xpath('//h1')[0].getparent();links=[dict(url=a.get('href'),title=a.text_content().strip())for a in article.xpath('.//a[@href]')];text=' '.join(article.text_content().split());return dict(sku=sku,receipt=rec,title=tree.xpath('//h1')[0].text_content(),links=links)
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as pool:
 for r in pool.map(get,['M139','M031-A']):print(json.dumps(r,ensure_ascii=False))
