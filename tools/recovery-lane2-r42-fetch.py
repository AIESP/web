#!/usr/bin/env python3
"""Acquire NEW exact-SKU sources into a caller-owned PRIVATE directory.

Raw product pages and gallery may contain contact footers or sample identifiers.
They must not be committed. Every fresh request has a distinct HTTP receipt; a
public excerpt/redaction is a derivative, never relabelled as the HTTP original.
"""
import argparse, datetime, hashlib, json, urllib.parse, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
PACKET=ROOT/'docs/platform/research/accessory-recovery-lane2-r42'
SKUS=['M127','M148','A014-C-V13','M036','M031-B']
def write(p,v):
 p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def now():return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
def fetch(url,path,ident,kind,title):
 url=url.replace(' ','%20');path.parent.mkdir(parents=True,exist_ok=True)
 if path.exists()or Path(str(path)+'.receipt.json').exists():raise RuntimeError('New acquisition directory required: '+str(path))
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=60)as r:body=r.read();final=r.url;media=r.headers.get_content_type()
  path.write_bytes(body);v=dict(id=ident,title=title,url=url,resolvedUrl=final,status='fetched',fetchedAt=now(),mediaType=media,bytes=len(body),sha256=hashlib.sha256(body).hexdigest(),archiveName=path.name,kind=kind)
 except Exception as e:v=dict(id=ident,title=title,url=url,status='failed',attemptedAt=now(),error=str(e),kind=kind)
 write(Path(str(path)+'.receipt.json'),v);return v
def main():
 import lxml.html
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--private',type=Path,required=True);p.add_argument('--sku',choices=SKUS,required=True);a=p.parse_args()
 if a.private.resolve()==ROOT.resolve()or ROOT.resolve()in a.private.resolve().parents:p.error('Private raw acquisition must be outside the Git worktree')
 urls=json.load(open(PACKET/'linked-sources.json')).get(a.sku,{'docs':'https://docs.m5stack.com/en/products/sku/'+a.sku});out=a.private/a.sku;out.mkdir(parents=True,exist_ok=True);sources=[]
 sources.append(fetch(urls['docs'],out/'docs.html','docs','product-doc',a.sku+' official exact-SKU documentation'))
 if sources[-1]['status']!='fetched':raise RuntimeError('Exact-SKU docs failed; inspect new HTTP receipt')
 doc=lxml.html.fromstring((out/'docs.html').read_bytes());head=doc.xpath('//h1');assert head,'No product h1'
 article=head[0].getparent();heading='';links=[];images=[];tables=[]
 for el in article.iter():
  if el.tag in ['h2','h3','h4']:heading=el.text_content().strip()
  if el.tag=='a'and el.get('href'):links.append(dict(heading=heading,title=el.text_content().strip(),url=urllib.parse.urljoin(sources[0]['resolvedUrl'],el.get('href'))))
  if el.tag=='img':
   u=el.get('src')or el.get('data-src')
   if u:
    u=urllib.parse.urljoin(sources[0]['resolvedUrl'],u)
    if u not in[x['url']for x in images]:images.append(dict(heading=heading,title=el.get('alt',''),url=u))
  if el.tag=='table':tables.append(dict(heading=heading,rows=[[c.text_content().strip()for c in row.xpath('./th|./td')]for row in el.xpath('.//tr')]))
 write(out/'article.json',dict(title=head[0].text_content(),text=article.text_content(),links=links,images=images,tables=tables))
 if'shop'in urls:sources.append(fetch(urls['shop'],out/'shop.json','shop','shop-product',a.sku+' exact product listing'))
 for n,im in enumerate(x for x in images if x['heading']==''):
  ext=Path(urllib.parse.urlparse(im['url']).path).suffix or'.webp';sources.append(fetch(im['url'],out/('photo-'+str(n)+ext),'photo-'+str(n),'product-photo',a.sku+' current official gallery '+str(n)))
 for words,prefix,kind in [(['schematic'],'schematic','schematic'),(['model size','dimension'],'dimensions','dimension-drawing'),(['protocol'],'protocol-image','protocol')]:
  for n,im in enumerate(x for x in images if any(w in x['heading'].lower()for w in words)):
   ext=Path(urllib.parse.urlparse(im['url']).path).suffix or'.png';ident=prefix+('-'+str(n)if n else'');sources.append(fetch(im['url'],out/(ident+ext),ident,kind,a.sku+' '+ident))
 known=set()
 for key,ident,kind in [('schematic','schematic-pdf','schematic'),('dimensions','dimensions-pdf','dimension-drawing'),('protocol','protocol-pdf','protocol'),('mcuDatasheet','mcu-datasheet','component-datasheet'),('radioDatasheet','radio-datasheet','component-datasheet'),('chargerDatasheet','charger-datasheet','component-datasheet'),('driverDatasheet','driver-datasheet','component-datasheet'),('micDatasheet','mic-datasheet','component-datasheet')]:
  if key in urls:known.add(urls[key]);sources.append(fetch(urls[key],out/(ident+'.pdf'),ident,kind,a.sku+' '+ident))
 # M031-B source URLs are deliberately discovered, not guessed from COM.X Z.
 for n,row in enumerate(x for x in links if urllib.parse.urlparse(x['url']).path.lower().endswith('.pdf')and x['url']not in known):
  ident='linked-pdf-'+str(n);sources.append(fetch(row['url'],out/(ident+'.pdf'),ident,'manufacturer-document',a.sku+' '+row['title']))
 write(out/'all-sources.json',sources);print(a.sku,':',sum(x['status']=='fetched'for x in sources),'NEW HTTP acquisitions; private originals only')
if __name__=='__main__':main()
