#!/usr/bin/env python3
"""Reacquire exact-SKU source51 official inputs with NEW receipts after cold restart.
Historical ordinal/UV data are candidates only: manually inspect newly fetched image bytes before use.
No firmware binaries downloaded. No current source bytes are claimed to match lost historical hashes.
"""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,re,urllib.request,urllib.parse
from lxml import html
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--parameters',type=pathlib.Path,required=True);p.add_argument('--urls',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();items=json.loads(a.parameters.read_bytes())['items'];links=json.loads(a.urls.read_bytes());out=a.output;out.mkdir(parents=True,exist_ok=True)
def write(path,d):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def fetch(job):
 sku,id,url,filename,kind=job;folder=out/sku;folder.mkdir(exist_ok=True);dest=folder/filename;rp=folder/(filename+'.receipt.json')
 if dest.exists()and rp.exists():
  previous=json.loads(rp.read_bytes())
  if previous.get('sha256')==hashlib.sha256(dest.read_bytes()).hexdigest():return previous
  raise ValueError('Existing source differs from saved receipt: '+str(dest))
 rec={'id':id,'url':url,'archiveName':filename,'kind':kind,'attemptedAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}
 if rp.exists():
  previous=json.loads(rp.read_bytes());rec['priorAttempts']=previous.get('priorAttempts',[])+[{k:v for k,v in previous.items()if k!='priorAttempts'}]
 try:
  requestUrl=urllib.parse.quote(url,safe=':/?=&%')
  with urllib.request.urlopen(urllib.request.Request(requestUrl,headers={'User-Agent':'ESP Online Tester source51 recovery'}),timeout=45)as response:data=response.read();rec.update(status='fetched',resolvedUrl=response.url,fetchedAt=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),bytes=len(data),sha256=hashlib.sha256(data).hexdigest(),mediaType=response.headers.get_content_type())
  dest.write_bytes(data)
 except Exception as e:rec.update(status='failed',error=str(e))
 write(rp,rec);return rec
jobs=[]
for x in items:jobs.extend([(x['sku'],'official-docs',x['doc'],'official-docs.html','product-documentation'),(x['sku'],'shop-product',x['shop'],'shop-product.json','shop-product')])
with concurrent.futures.ThreadPoolExecutor(max_workers=5)as executor:list(executor.map(fetch,jobs))
jobs=[]
for x in items:
 sku=x['sku'];folder=out/sku;root=html.parse(str(folder/'official-docs.html')).xpath('//div[@class="markdown"]')[0];assert re.search(r'SKU:\s*'+re.escape(sku)+r'\b',root.text_content(),re.I);shop=json.loads((folder/'shop-product.json').read_bytes());assert sku in[v['sku']for v in shop['variants']]
 for i,image in enumerate(shop.get('images',[])):
  url=image if isinstance(image,str)else image['src'];url='https:'+url if url.startswith('//')else url;jobs.append((sku,f'photo-{i+1}',url,f'photo-{i+1}.jpg','product-photo'))
 seen=[]
 for image in root.xpath('.//img[@src]'):
  url=urllib.parse.urljoin(x['doc'],image.get('src'));url=urllib.parse.quote(url,safe=':/?=&%')
  if url not in seen:seen.append(url)
 for i,url in enumerate(seen):jobs.append((sku,f'article-image-{i}',url,f'article-image-{i}'+('.png'if'.png'in url.lower()else'.jpg'),'documentation-image'))
 for key,value in links[sku].items():
  candidates=value if isinstance(value,list)else[value]
  for j,url in enumerate(candidates):
   if not isinstance(url,str):continue
   if url.lower().endswith('.pdf'):jobs.append((sku,key+str(j),url,key+str(j)+'.pdf','technical-document'))
   elif key in['officialReadme','internalFirmwareReadme','hostExample','hostTutorial']:jobs.append((sku,key,url,key+('.html'if'docs.m5stack.com'in url else'.txt'),'official-program-source'))
 write(folder/'historical-photo-ordinals-review-required.json',{'sku':sku,'historicalFrontBackSide':x['frontBackSidePhotoOrdinals'],'historicalQuadOrLandmarks':x['frontMountCentersPixels'],'currentImageBytesReviewed':False,'requirement':'Visually inspect new actual images; image order or crop can change. Never autoassert a historicalUV crop matches current bytes.'})
with concurrent.futures.ThreadPoolExecutor(max_workers=6)as executor:list(executor.map(fetch,jobs))
fetch(('shared','official-hardware-tree',links['hardwareIndex'],'hardware-tree.json','repository-index'))
for x in items:write(out/x['sku']/'sources.json',[json.loads(f.read_bytes())for f in(out/x['sku']).glob('*.receipt.json')])
print('Fresh source receipts saved; officialphotos require manual review, no model or historicalSHA verification claimed.')
