#!/usr/bin/env python3
"""Acquire current primary A035 source bytes/receipts; no public catalog mutation.
Pass a task-owned source cache. Existing complete acquisitions are immutable and
validated, not silently refreshed. No third-party firmware binary is downloaded.
"""
import argparse,concurrent.futures,datetime,hashlib,json,re,urllib.request
from pathlib import Path
COMPARISON_REVISION='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
SDK_COMMIT='e4e05109297c193559562b62ee4b5f276bc19b01'
def write(p,x):p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();a.output.mkdir(parents=True,exist_ok=True)
 def fetch(job):
  name,url,id=job;dest=a.output/name;rp=a.output/(name+'.source.json')
  if dest.exists()and rp.exists():
   old=json.loads(rp.read_text());b=dest.read_bytes();assert old['status']=='fetched'and hashlib.sha256(b).hexdigest()==old['sha256']and len(b)==old['bytes'];assert old['url']==url and old['id']==id;return old
  now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
  try:
   request=urllib.request.Request(url,headers={'User-Agent':'M5Stack-accessory-source-audit/1.0'})
   with urllib.request.urlopen(request,timeout=50)as response:b=response.read();final=response.url;media=response.headers.get_content_type()
   dest.write_bytes(b);receipt=dict(id=id,url=url,finalUrl=final,status='fetched',fetchedAt=now,mediaType=media,bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),archiveName=name)
  except Exception as e:receipt=dict(id=id,url=url,status='failed',attemptedAt=now,error=str(e))
  write(rp,receipt);return receipt
 initial=[('official-docs.html','https://docs.m5stack.com/en/unit/Unit_RGB_LED','official-docs'),('storefront-original.json','https://shop.m5stack.com/products/sk6812-rgb-led-flex-strip.json','storefront-original'),('hardware-tree.json',f'https://api.github.com/repos/m5stack/M5_Hardware/git/trees/{COMPARISON_REVISION}?recursive=1','manufacturer-hardware-tree'),('hardware-branch.json','https://api.github.com/repos/m5stack/M5_Hardware/branches/master','manufacturer-hardware-branch'),('sdk-source-0.txt',f'https://raw.githubusercontent.com/m5stack/M5Stack/{SDK_COMMIT}/examples/Unit/RGB_LED_SK6812/display_rainbow/display_rainbow.ino','sdk-source-0')]
 with concurrent.futures.ThreadPoolExecutor(max_workers=4)as executor:results=list(executor.map(fetch,initial))
 branch=json.loads((a.output/'hardware-branch.json').read_text());commit=branch['commit']['sha'];treeSha=branch['commit']['commit']['tree']['sha']
 results.append(fetch(('hardware-current-tree.json',f'https://api.github.com/repos/m5stack/M5_Hardware/git/trees/{commit}?recursive=1','manufacturer-hardware-current-tree')))
 results.append(fetch(('hardware-current-tree-object.json',f'https://api.github.com/repos/m5stack/M5_Hardware/git/trees/{treeSha}?recursive=1','manufacturer-hardware-current-tree-object')))
 current=json.loads((a.output/'hardware-current-tree-object.json').read_text());byCommit=json.loads((a.output/'hardware-current-tree.json').read_text());assert current['sha']==treeSha and current.get('truncated')is False and byCommit.get('truncated')is False
 projection=lambda j:[(x['path'],x['mode'],x['type'],x['sha'],x.get('size'))for x in j['tree']]
 assert projection(current)==projection(byCommit),'Commit-ref and explicit Git tree object differ'
 product=json.loads((a.output/'storefront-original.json').read_text())['product'];assert {v['sku']for v in product['variants']}=={'A035','A035-B','A035-C','A035-D','A035-E'}
 images=[]
 for i,q in enumerate(product['images']):
  url=q['src'];extension='.webp'if'.webp'in url.lower()else'.jpg';images.append((f'photo-{i}'+extension,url,'photo-'+str(i)))
 images += [('docs-poster.webp','https://static-cdn.m5stack.com/resource/docs/products/unit/neopixel/neopixel_01.webp','docs-poster'),('docs-package.jpg','https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/762/A035-package.jpg','docs-package')]
 with concurrent.futures.ThreadPoolExecutor(max_workers=6)as executor:results+=list(executor.map(fetch,images))
 write(a.output/'acquisition-results.json',results);print(json.dumps({'sources':len(results),'fetched':sum(x['status']=='fetched'for x in results),'failed':[x for x in results if x['status']!='fetched']},indent=2))
if __name__=='__main__':main()
