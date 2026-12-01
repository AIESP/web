#!/usr/bin/env python3
"""Fresh public product identity/Includes acquisition; raw HTTP stays private.

This source-only stage is not model, compatibility, guest or CPU acceptance.
"""
import argparse,concurrent.futures,datetime,hashlib,json,re,urllib.error,urllib.parse,urllib.request
from html.parser import HTMLParser
from pathlib import Path
import os
ROOT=Path(os.environ['ESP_ACCESSORY_SOURCE_CACHE']).resolve()
VOID={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
def clean(v):return re.sub(r'\s+',' ',v).strip()
def sha(b):return hashlib.sha256(b).hexdigest()
def utc():return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
class Product(HTMLParser):
 def __init__(self,url):super().__init__(convert_charrefs=True);self.url=url;self.stack=[];self.active=False;self.rootdepth=None;self.title=[];self.body=[];self.heading='';self.hbuf=None;self.anchor=None;self.links=[];self.images=[];self.tables=[];self.table=None;self.row=None;self.cell=None;self.sections={};self.finished=False
 def handle_starttag(self,tag,attrs):
  attrs=dict(attrs)
  if tag=='h1'and self.rootdepth is None:self.rootdepth=len(self.stack);self.active=True
  if tag not in VOID:self.stack.append(tag)
  if not self.active:return
  if tag in['h2','h3','h4']:self.hbuf=[]
  if tag=='a':self.anchor=dict(href=attrs.get('href'),text=[],heading=self.heading)
  if tag=='img':
   src=attrs.get('src')or attrs.get('data-src')
   if src:
    url=urllib.parse.urljoin(self.url,src)
    if url not in[r['url']for r in self.images]:self.images.append(dict(heading=self.heading,alt=attrs.get('alt',''),url=url,status='linked'))
  if tag=='table':self.table=dict(heading=self.heading,rows=[])
  if tag=='tr'and self.table is not None:self.row=[]
  if tag in['td','th']and self.row is not None:self.cell=[]
 def handle_endtag(self,tag):
  if self.active:
   if tag in['h2','h3','h4']and self.hbuf is not None:self.heading=clean(' '.join(self.hbuf));self.hbuf=None
   if tag in['td','th']and self.cell is not None:self.row.append(clean(' '.join(self.cell)));self.cell=None
   if tag=='tr'and self.row is not None:self.table['rows'].append(self.row);self.row=None
   if tag=='table'and self.table is not None:self.tables.append(self.table);self.table=None
   if tag=='a'and self.anchor is not None:
    a=self.anchor
    if a['href']:self.links.append(dict(heading=a['heading'],title=clean(' '.join(a['text'])),url=urllib.parse.urljoin(self.url,a['href']),status='linked'))
    self.anchor=None
  if tag in self.stack:
   while self.stack:
    t=self.stack.pop()
    if t==tag:break
  if self.active and len(self.stack)<self.rootdepth:self.active=False;self.finished=True
 def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs)
 def handle_data(self,text):
  if not self.active or any(t in['script','style','noscript']for t in self.stack):return
  t=clean(text)
  if not t:return
  self.body.append(t)
  if'h1'in self.stack:self.title.append(t)
  if self.hbuf is not None:self.hbuf.append(t)
  if self.anchor is not None:self.anchor['text'].append(t)
  if self.cell is not None:self.cell.append(t)
  if self.hbuf is None:self.sections.setdefault(self.heading,[]).append(t)
def acquire(sku,session):
 private=ROOT/'private-http'/session/sku;private.mkdir(parents=True,exist_ok=False);url='https://docs.m5stack.com/en/products/sku/'+sku;started=utc()
 try:
  req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0','Accept-Encoding':'identity'})
  with urllib.request.urlopen(req,timeout=30)as r:raw=r.read();final=r.url;media=r.headers.get_content_type();status=r.status
  (private/'docs.html').write_bytes(raw);receipt=dict(id='docs-original',title=sku+' official exact-SKU product documentation',url=url,resolvedUrl=final,status='fetched',fetchedAt=utc(),requestStartedAt=started,mediaType=media,httpStatus=status,bytes=len(raw),sha256=sha(raw),archiveName='docs.html',kind='product-doc-original')
 except Exception as e:
  receipt=dict(id='docs-original',title=sku+' official product documentation request',url=url,status='failed',attemptedAt=utc(),error=str(e),kind='product-doc-original');write(private/'docs-http-receipt.json',receipt);return dict(sku=sku,status='failed',error=str(e))
 write(private/'docs-http-receipt.json',receipt);return derive(sku,session,receipt)
def derive(sku,session,receipt):
 private=ROOT/'private-http'/session/sku;raw=(private/'docs.html').read_bytes();assert sha(raw)==receipt['sha256']and len(raw)==receipt['bytes'];final=receipt['resolvedUrl'];doc=Product(final);doc.feed(raw.decode('utf-8'));body=clean(' '.join(doc.body));title=clean(' '.join(doc.title));identity=bool(re.search(r'\bSKU\s*:\s*'+re.escape(sku)+r'(?![A-Za-z0-9-])',body));article=dict(title=title,text=body,sections={k:clean(' '.join(v))for k,v in doc.sections.items()},tables=doc.tables,links=doc.links,images=doc.images,exactSkuMatched=identity);write(private/'article-private.json',article)
 if not identity:return dict(sku=sku,status='identity-blocked',title=title,docsSha256=receipt['sha256'])
 includes=next((v for k,v in article['sections'].items()if k.lower()=='includes'),None);tables=[t for t in doc.tables if any(w in t['heading'].lower()for w in['specification','pinmap','m5-bus','voice pyramid','hy2','si5351','ws2812','aw87559','pt2042'])];links=[r for r in doc.links if any(w in r['heading'].lower()for w in['schematic','datasheet','model size','structure','firmware','software','protocol','arduino','uiflow','tutorial','learn'])];images=doc.images
 public=ROOT/'public-source-packets'/sku;public.mkdir(parents=True,exist_ok=True);excerpt=dict(schemaVersion='1',sku=sku,title=title,exactSkuMatched=True,includesLiteral=includes,technicalTables=tables,derivation='Necessary product identity/Includes and technical fact tables extracted from own product h1 parent only. No wholepage/footer/social scripts. This JSON is independently derived, not original HTTP bytes. Manufacturer descriptions are not copied whole.',originalAcquisition=receipt);encoded=(json.dumps(excerpt,ensure_ascii=False,indent=2)+'\n').encode();(public/'docs-excerpt.json').write_bytes(encoded)
 manifest=dict(schemaVersion='1',sku=sku,status='fresh-identity-Includes-source-only; zero completed models',originalHttpAcquisitions=[receipt],publicDerivatives=[dict(id='docs-excerpt',archiveName='docs-excerpt.json',kind='necessary-product-fact-excerpt',sha256=sha(encoded),bytes=len(encoded),originalSourceId='docs-original',originalSha256=receipt['sha256'])],linkedOnlySources=links,linkedOnlyImages=images,privateScope='Original HTML, full product body and raw gallery stay outside futureGit. Images with device identifiers require inspected independent redaction before public retention.',rights='Manufacturer source copyright retained; no new source-image/CAD redistribution license verified. No transfer under project procedural-code license.',acceptance='Identity/body factual extraction only; interface/model/CPU/firmware/physical validation still required.')
 write(public/'source-manifest.json',manifest);return dict(sku=sku,status='identity-and-includes-fetched',title=title,includesLiteral=includes,technicalTables=len(tables),linkedImages=len(images),linkedSources=len(links),originalSha256=receipt['sha256'],excerptSha256=sha(encoded),fetchedAt=receipt['fetchedAt'])
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--skus',nargs='+',default=['A091','A167','K116','M012','M124']);p.add_argument('--session',required=True);p.add_argument('--derive-only',action='store_true');a=p.parse_args()
 with concurrent.futures.ThreadPoolExecutor(max_workers=5)as executor:
  for result in executor.map(lambda s:derive(s,a.session,json.loads((ROOT/'private-http'/a.session/s/'docs-http-receipt.json').read_bytes()))if a.derive_only else acquire(s,a.session),a.skus):print(json.dumps(result,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
