#!/usr/bin/env python3
"""Official exact stack source acquisitions, private cache only, no raw HTML publication."""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.request,urllib.parse
from lxml import html
parser=argparse.ArgumentParser();parser.add_argument('--private-cache',type=pathlib.Path,required=True);args=parser.parse_args();root=args.private_cache;root.mkdir(parents=True,exist_ok=True)
def get(job):
 sku,sid,url,name=job;p=root/sku;p.mkdir(exist_ok=True);when=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source/1.0'}),timeout=45)as r:b=r.read();rec=dict(id=sid,url=url,resolvedUrl=r.url,status='fetched',httpStatus=r.status,fetchedAt=when,mediaType=r.headers.get_content_type(),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),archiveName=name)
  (p/name).write_bytes(b)
 except Exception as e:rec=dict(id=sid,url=url,status='failed',attemptedAt=when,error=str(e))
 (p/(sid+'.receipt.json')).write_text(json.dumps(rec,indent=2)+'\n');return sku,rec
shops={'M139':'https://shop.m5stack.com/products/pwrcan-13-2-module-with-isolated-2-ch-can-1-ch-rs485.json','M031-A':'https://shop.m5stack.com/products/com-lte-modulesim7600g.json'}
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as pool:
 for sku,rec in pool.map(get,[(s,'official-shop',u,'shop-product.json')for s,u in shops.items()]):print(json.dumps(dict(sku=sku,id=rec['id'],status=rec['status'])))
jobs=[]
for sku in shops:
 p=root/sku;product=json.loads((p/'shop-product.json').read_text())['product'];assert sku in [v['sku']for v in product['variants']]
 for i,img in enumerate(product['images']):u=img['src'];jobs.append((sku,'shop-photo-'+str(i),u,'shop-photo-'+str(i)+pathlib.Path(urllib.parse.urlsplit(u).path).suffix))
 node=html.fromstring((p/'official-docs.html').read_bytes()).xpath('//h1')[0].getparent();base=json.loads((p/'official-docs.receipt.json').read_text())['resolvedUrl'];seen=set()
 for i,img in enumerate(node.xpath('.//img[@src]')):
  u=urllib.parse.urljoin(base,img.get('src'))
  if u in seen:continue
  seen.add(u);jobs.append((sku,'doc-image-'+str(i),u,'doc-image-'+str(i)+pathlib.Path(urllib.parse.urlsplit(u).path).suffix))
 for i,link in enumerate(node.xpath('.//a[@href]')):
  u=urllib.parse.urljoin(base,link.get('href'));suffix=pathlib.Path(urllib.parse.urlsplit(u).path).suffix.lower()
  if suffix=='.pdf'and(sku=='M139'or any(k in u for k in ['MODLUE-COMX','Series_SPEC','AT%20Command'])):jobs.append((sku,'doc-resource-'+str(i),u,'doc-resource-'+str(i)+'.pdf'))
  if suffix=='.exe':jobs.append((sku,'host-easyloader',u,'host-easyloader.exe'))
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
 for sku,rec in pool.map(get,jobs):print(json.dumps(dict(sku=sku,id=rec['id'],status=rec['status'],bytes=rec.get('bytes'))))
