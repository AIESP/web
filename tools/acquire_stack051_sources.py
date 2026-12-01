#!/usr/bin/env python3
"""Collect current official source bytes into a caller-selected private cache.

Does not publish full HTML, commerce payloads, package photos or binary firmware.
Use prepare_stack051_sources.py for the separately hashed public derivatives.
"""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,urllib.parse,urllib.request
from lxml import html
P=argparse.ArgumentParser();P.add_argument('--private-cache',type=pathlib.Path,required=True);args=P.parse_args();root=args.private_cache;root.mkdir(parents=True,exist_ok=True)
targets={'M002':('https://docs.m5stack.com/en/products/sku/M002','https://shop.m5stack.com/products/battery-module.json'),'K012-C-V12':('https://docs.m5stack.com/en/products/sku/K012-C-V12','https://shop.m5stack.com/products/lan-module-w5500-with-poe-v12.json')}
def get(job):
    directory,sid,url,name=job;directory.mkdir(parents=True,exist_ok=True);utc=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'esp-online-tester-source/1.0'}),timeout=45)as response:
            body=response.read();receipt=dict(id=sid,url=url,resolvedUrl=response.url,status='fetched',httpStatus=response.status,fetchedAt=utc,mediaType=response.headers.get_content_type(),bytes=len(body),sha256=hashlib.sha256(body).hexdigest(),archiveName=name)
        (directory/name).write_bytes(body);(directory/(sid+'.receipt.json')).write_text(json.dumps(receipt,indent=2)+'\n');return receipt
    except Exception as error:
        receipt=dict(id=sid,url=url,status='failed',attemptedAt=utc,error=str(error));(directory/(sid+'.failed.json')).write_text(json.dumps(receipt,indent=2)+'\n');return receipt
for sku,(docs,shop)in targets.items():
    directory=root/sku;receipts=[get((directory,'official-docs',docs,'official-docs.html')),get((directory,'official-shop',shop,'shop-product.json'))]
    assert all(x['status']=='fetched'for x in receipts),sku
    node=html.fromstring((directory/'official-docs.html').read_bytes()).xpath('//h1')[0].getparent();base=receipts[0]['resolvedUrl'];jobs=[];seen=set()
    for i,img in enumerate(node.xpath('.//img[@src]')):
        url=urllib.parse.urljoin(base,img.get('src'))
        if url in seen:continue
        seen.add(url);name='doc-image-'+str(i)+pathlib.Path(urllib.parse.urlsplit(url).path).suffix;jobs.append((directory,'doc-image-'+str(i),url,name))
    for i,link in enumerate(node.xpath('.//a[@href]')):
        url=urllib.parse.urljoin(base,link.get('href'))
        if url.endswith('.pdf')and('battery.pdf'in url or'W5500'in url):jobs.append((directory,'doc-resource-'+str(i),url,'doc-resource-'+str(i)+'.pdf'))
    product=json.loads((directory/'shop-product.json').read_text())['product'];assert sku in [v['sku']for v in product['variants']]
    for i,image in enumerate(product['images']):
        url=image['src'];jobs.append((directory,'shop-photo-'+str(i),url,'shop-photo-'+str(i)+pathlib.Path(urllib.parse.urlsplit(url).path).suffix))
    with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:
        for receipt in pool.map(get,jobs):print(json.dumps({k:receipt[k]for k in ['id','url','status']}))
get((root,'m5-hardware-tree','https://api.github.com/repos/m5stack/M5_Hardware/git/trees/master?recursive=1','m5-hardware-tree.json'))
get((root,'manufacturer-burner-device-metadata','https://burner.m5stack.com/api/v1/devices','burner-devices.json'))
