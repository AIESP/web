#!/usr/bin/env python3
"""Fresh official source acquisition for one existing behavioral accessory at a time.
Writes raw materials only to caller scratch; never mutates an existing model/binary or catalog.
"""
import argparse,concurrent.futures,datetime,hashlib,json,pathlib,re,urllib.parse,urllib.request
from lxml import html
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--id',required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();plan=json.loads((R/'docs/platform/research/m5-accessory-legacy-a-review-plan.json').read_bytes());x=next(x for x in plan['items']if x['id']==a.id);out=a.output/x['sku'];out.mkdir(parents=True,exist_ok=True)
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def fetch(row):
 sid,url,filename,kind=row;dest=out/filename;rp=out/(filename+'.receipt.json')
 if dest.exists()and rp.exists():
  d=json.loads(rp.read_bytes());assert d['sha256']==hashlib.sha256(dest.read_bytes()).hexdigest();return d
 d={'id':sid,'url':url,'archiveName':filename,'kind':kind,'attemptedAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}
 if rp.exists():
  old=json.loads(rp.read_bytes());d['priorAttempts']=old.get('priorAttempts',[])+[{k:v for k,v in old.items()if k!='priorAttempts'}]
 try:
  url=urllib.parse.quote(url,safe=':/?=&%');req=urllib.request.Request(url,headers={'User-Agent':'ESP Online Tester exact legacy source review'})
  with urllib.request.urlopen(req,timeout=45)as response:b=response.read();d.update(status='fetched',resolvedUrl=response.url,fetchedAt=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),mediaType=response.headers.get_content_type())
  dest.write_bytes(b)
 except Exception as e:d.update(status='failed',error=str(e))
 write(rp,d);return d
fetch(('official-docs',x['officialDoc'],'official-docs.html','product-documentation'));root=html.parse(str(out/'official-docs.html')).xpath('//div[@class="markdown"]')[0];assert re.search(r'SKU:\s*'+re.escape(x['sku'])+r'\b',root.text_content(),re.I)
jobs=[('manufacturer-cad',x['manufacturerCadUrl'],'source.stl','manufacturer-cad'),('cad-license',x['cadLicenseUrl'],'LICENSE-M5Stack.txt','license'),('manufacturer-cad-current',x['currentManufacturerCadUrl'],'source-current.stl','manufacturer-cad'),('cad-license-current',x['currentCadLicenseUrl'],'LICENSE-current-M5Stack.txt','license')];urls=[]
for im in root.xpath('.//img[@src]'):
 url=urllib.parse.urljoin(x['officialDoc'],im.get('src'))
 if url not in urls:urls.append(url)
for i,url in enumerate(urls):jobs.append(('article-image-'+str(i),url,'article-image-'+str(i)+('.png'if'.png'in url.lower()else'.webp'if'.webp'in url.lower()else'.jpg'),'documentation-image'))
for i,e in enumerate(root.xpath('.//a[@href]')):
 url=urllib.parse.urljoin(x['officialDoc'],e.get('href'))
 if url.lower().endswith('.pdf'):jobs.append(('technical-'+str(i),url,'technical-'+str(i)+'.pdf','technical-document'))
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as executor:list(executor.map(fetch,jobs))
write(out/'acquisition-summary.json',{'schemaVersion':'1','sku':x['sku'],'id':x['id'],'existingBehaviorModelId':x['behaviorModelId'],'identity':'ExactSKU article confirmed. Image roles/crops and CAD buffers still require independent review.','sources':[json.loads(p.read_bytes())for p in sorted(out.glob('*.receipt.json'))],'rawHtmlCommitPolicy':'Minimize article to exactSKU technical facts/links before committing; rawsharedfooter/contact omitted.','modelOrBehaviorChanged':False});print(x['sku'],'fresh sources acquired; no model/behavior acceptance claimed.')
