#!/usr/bin/env python3
"""Acquire five exact official source packets, original bytes and fresh receipts.

No binary firmware, source edits, catalog mutation or historical receipt reuse.
Caller chooses cache. --extra-source accepts reviewed official source URLs for
CAD/manual links whose download pages need separate investigation.
"""
import argparse,datetime,hashlib,json,re,time
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import urljoin,urlsplit,quote
REV='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
SKUS=['M125','M013-V11','K012-B-V12','M145','M128']
def utc():return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def put(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
class Document(HTMLParser):
 def __init__(self):super().__init__();self.heading='';self.hbuf=None;self.images=[];self.links=[];self.link=None;self.tables=[];self.table=None;self.row=None;self.cell=None
 def handle_starttag(self,tag,attrs):
  d=dict(attrs)
  if re.fullmatch('h[1-6]',tag):self.hbuf=[]
  if tag=='img'and d.get('src'):self.images.append(dict(url=d['src'],alt=d.get('alt')or'',heading=self.heading))
  if tag=='a'and d.get('href'):self.link=dict(url=d['href'],label='',heading=self.heading)
  if tag=='table':self.table=dict(heading=self.heading,rows=[])
  if tag=='tr'and self.table is not None:self.row=[]
  if tag in['th','td']and self.row is not None:self.cell=[]
 def handle_data(self,s):
  if self.hbuf is not None:self.hbuf.append(s)
  if self.link is not None:self.link['label']+=s
  if self.cell is not None:self.cell.append(s)
 def handle_endtag(self,tag):
  if re.fullmatch('h[1-6]',tag)and self.hbuf is not None:self.heading=' '.join(''.join(self.hbuf).split());self.hbuf=None
  if tag=='a'and self.link is not None:self.link['label']=' '.join(self.link['label'].split());self.links.append(self.link);self.link=None
  if tag in['th','td']and self.cell is not None:self.row.append(' '.join(''.join(self.cell).split()));self.cell=None
  if tag=='tr'and self.row is not None:self.table['rows'].append(self.row);self.row=None
  if tag=='table'and self.table is not None:self.tables.append(self.table);self.table=None
def fetch(url,path,id,kind,title=None):
 receipt=path.with_name(path.name+'.receipt.json')
 if path.exists()and receipt.exists():
  d=json.loads(receipt.read_text());assert d['sha256']==sha(path)and d['bytes']==path.stat().st_size;assert d['url']==url;return d
 path.parent.mkdir(parents=True,exist_ok=True);requested=utc();last=None;failure=path.with_name(path.name+'.failure.json');prior=json.loads(failure.read_text()).get('priorAttempts',[])if failure.exists()else[]
 for attempt in range(3):
  try:
   safe=quote(url,safe=':/?=&%#@+');request=Request(safe,headers={'User-Agent':'Mozilla/5.0 source-backed-product-audit'})
   with urlopen(request,timeout=55)as response:
    raw=response.read();d=dict(id=id,title=title or id,url=url,resolvedUrl=response.url,status='fetched',fetchedAt=utc(),requestedAt=requested,mediaType=response.headers.get_content_type(),bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),archiveName=path.name,kind=kind)
   if not raw:raise ValueError('Empty source')
   if prior:d['priorAttempts']=prior
   path.write_bytes(raw);put(receipt,d);return d
  except Exception as e:last=e;prior.append(dict(attemptedAt=utc(),error=str(e)))
 if last:
  put(path.with_name(path.name+'.failure.json'),dict(id=id,url=url,status='failed',attemptedAt=requested,priorAttempts=prior))
  raise RuntimeError('Source acquisition failed: '+url)from last
def acquire(sku,root,extra):
 folder=root/sku;folder.mkdir(parents=True,exist_ok=True);sources=[];failures=[]
 docs=fetch('https://docs.m5stack.com/en/products/sku/'+sku,folder/'docs.html','official-docs','product-doc');sources.append(docs);doc=Document();doc.feed((folder/'docs.html').read_text());photos=[];seen=set();primary=None;aux=0
 for row in doc.images:
  url=urljoin(docs['resolvedUrl'],row['url'])
  if row['alt']=='Preview'and url not in seen:
   parent=url.rsplit('/',1)[0]
   if primary is None:primary=parent
   suffix=Path(urlsplit(url).path).suffix or'.webp'
   auxiliary=any(word in url.rsplit('/',1)[-1].lower()for word in['weight','package','schematic','sch_','sch-'])
   if parent==primary and not auxiliary:
    i=len(photos);sources.append(fetch(url,folder/('photo-'+str(i)+suffix),'photo-'+str(i),'manufacturer-photo'));photos.append(row)
   else:
    sid='aux-image-'+str(aux);kind='schematic'if'sch'in url.lower()else'manufacturer-photo';sources.append(fetch(url,folder/(sid+suffix),sid,kind));aux+=1
   seen.add(url)
 if not photos:raise ValueError('ExactSKU gallery missing: '+sku)
 # Store photography can supply actual exposed board/adapter views omitted by
 # the documentation gallery. Preserve a distinct ID namespace; the reviewer
 # binds each model face to exact bytes instead of assuming either gallery order.
 catalog=Path(__file__).resolve().parents[1]/'web/platform/catalog/accessory-audit.json';listing=next(q for q in json.loads(catalog.read_text())['listings']if sku in q['skus']);shop=fetch(listing['productUrl']+'.json',folder/'shop-product.json','official-shop','product-doc');sources.append(shop);product=json.loads((folder/'shop-product.json').read_text())['product'];assert any(v.get('sku')==sku for v in product['variants']),'Storevariant identity mismatch'
 for i,row in enumerate(product['images']):
  url=row['src'];suffix=Path(urlsplit(url).path).suffix or'.jpg';sid='shop-photo-'+str(i)
  try:sources.append(fetch(url,folder/(sid+suffix),sid,'manufacturer-photo'))
  except RuntimeError:failures.append(json.loads((folder/(sid+suffix+'.failure.json')).read_text()));print(sku,sid,'unavailable; preserved failed attempts, continuing other sources',flush=True)
 links=[{**row,'url':urljoin(docs['resolvedUrl'],row['url'])}for row in doc.links];seen_urls={s['url']for s in sources};ref=0
 for row in links:
  url=row['url'];path=urlsplit(url).path
  if not path.lower().endswith('.pdf')or url in seen_urls:continue
  seen_urls.add(url);label=(row['heading']+' '+row['label']+' '+path).lower();kind='schematic'if any(w in label for w in['schem','sch_','sch.'])else'dimensional-drawing'if any(w in label for w in['dimension','size'])else'component-datasheet';sources.append(fetch(url,folder/('reference-'+str(ref)+'.pdf'),'reference-'+str(ref),kind,row['label']));ref+=1
 ti=0
 for row in doc.images:
  url=urljoin(docs['resolvedUrl'],row['url']);label=(row['heading']+' '+row['alt']).lower()
  if url in seen_urls or row['alt']in['Preview','Thumbnail']or not any(w in label for w in['size','dimension','schematic','pinmap']):continue
  if urlsplit(url).netloc not in['static-cdn.m5stack.com','docs.m5stack.com','m5stack-doc.oss-cn-shenzhen.aliyuncs.com','m5stack.oss-cn-shenzhen.aliyuncs.com']:continue
  seen_urls.add(url);suffix=Path(urlsplit(url).path).suffix or'.png';kind='dimensional-drawing'if any(w in label for w in['size','dimension'])else'technical-image';sources.append(fetch(url,folder/('technical-image-'+str(ti)+suffix),'technical-image-'+str(ti),kind,row['alt']));ti+=1
 tree=fetch('https://api.github.com/repos/m5stack/M5_Hardware/git/trees/'+REV+'?recursive=1',root/'shared/hardware-tree.json','hardware-tree','repository-tree');raw=(root/'shared/hardware-tree.json').read_bytes();(folder/'hardware-tree.json').write_bytes(raw);sources.append(tree);put(folder/'hardware-tree.json.receipt.json',tree);data=json.loads(raw);assert data['sha']==REV and not data['truncated']
 license=fetch('https://raw.githubusercontent.com/m5stack/M5_Hardware/'+REV+'/LICENSE',root/'shared/LICENSE-M5Stack.txt','license','license');(folder/license['archiveName']).write_bytes((root/'shared'/license['archiveName']).read_bytes());sources.append(license)
 for item in extra.get(sku,[]):sources.append(fetch(item['url'],folder/item['file'],item['id'],item['kind'],item.get('title')))
 cadpaths=[t['path']for t in data['tree']if sku.casefold()in t['path'].casefold()]
 put(folder/'prepared.json',dict(schemaVersion='1',sku=sku,acquiredAt=utc(),sources=sources,failedSources=failures,tables=doc.tables,links=links,photos=photos,cadPaths=cadpaths,scope='Fresh original receipts; missing photography is not silently replaced or markedfetched. Repository substring paths are investigation candidates, not native suitability confirmation; inspect exactfolders/footprints before accepting noCAD.'))
 print(sku,len(photos),'photos',len(sources),'sources',flush=True)
if __name__=='__main__':
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--only',choices=SKUS);ap.add_argument('--extra-source',type=Path,help='Reviewed exact official URLs bySKU:[{id,url,file,kind,title}]');args=ap.parse_args();extra=json.loads(args.extra_source.read_text())if args.extra_source else{}
 for sku in[args.only]if args.only else SKUS:acquire(sku,args.output,extra)
