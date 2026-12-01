#!/usr/bin/env python3
"""Fresh exact-SKU public source acquisition; no model, catalog, firmware binary or execution.

Retain HTTP entity bytes plus per-file URL/finalURL/UTC/MIME/count/SHA receipts.
Discovered links and failed downloads never become fetched sources. GitHub
resources stay linked here: the GitHub connector supplies their pinned source
payloads separately. Raw original pages are recovery cache, not main-app assets.
"""
import argparse,concurrent.futures,datetime,gzip,hashlib,json,re,time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote,urljoin,urlsplit,urlunsplit
from urllib.request import Request,urlopen
SKUS=['M135','K012-C-V12','A004-V3','A003-V3','M122']
utc=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
sha=lambda b:hashlib.sha256(b).hexdigest()
def put(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
class Page(HTMLParser):
 def __init__(self):super().__init__();self.heading='';self.main=None;self.hbuf=None;self.link=None;self.links=[];self.images=[];self.tables=[];self.table=None;self.row=None;self.cell=None;self.sections=[];self.text=[];self.skip=0
 def handle_starttag(self,t,attrs):
  d=dict(attrs)
  if t in['script','style']:self.skip+=1
  if re.fullmatch('h[1-6]',t):self.hbuf=[];self.hlevel=t
  if t=='img'and d.get('src'):self.images.append(dict(url=d['src'],alt=d.get('alt')or'',heading=self.heading))
  if t=='a'and d.get('href'):self.link=dict(url=d['href'],label='',heading=self.heading)
  if t=='table':self.table=dict(heading=self.heading,rows=[])
  if t=='tr'and self.table is not None:self.row=[]
  if t in['td','th']and self.row is not None:self.cell=[]
 def handle_data(self,x):
  if self.skip:return
  self.text.append(x)
  if self.hbuf is not None:self.hbuf.append(x)
  elif self.sections:self.sections[-1]['text'].append(x)
  if self.link is not None:self.link['label']+=x
  if self.cell is not None:self.cell.append(x)
 def handle_endtag(self,t):
  if t in['script','style']:self.skip=max(0,self.skip-1)
  if re.fullmatch('h[1-6]',t)and self.hbuf is not None:
   self.heading=' '.join(''.join(self.hbuf).split());self.sections.append(dict(heading=self.heading,text=[]));self.hbuf=None
   if t=='h1'and self.main is None:self.main=self.heading
  if t=='a'and self.link is not None:self.link['label']=' '.join(self.link['label'].split());self.links.append(self.link);self.link=None
  if t in['td','th']and self.cell is not None:self.row.append(' '.join(''.join(self.cell).split()));self.cell=None
  if t=='tr'and self.row is not None:self.table['rows'].append(self.row);self.row=None
  if t=='table'and self.table is not None:self.tables.append(self.table);self.table=None

def fetch(url,path,id,kind,title,attempts=2):
 receipt=path.with_name(path.name+'.receipt.json');failure=path.with_name(path.name+'.failure.json')
 if path.exists()and receipt.exists():
  old=json.loads(receipt.read_text());raw=path.read_bytes();assert old['url']==url and old['sha256']==sha(raw)and old['bytes']==len(raw),'Existing cache differs from exact source receipt';return old
 prior=json.loads(failure.read_text()).get('attempts',[])if failure.exists()else[]
 for _ in range(attempts):
  requested=utc()
  try:
   req=Request(quote(url,safe=':/?=&%#@+'),headers={'User-Agent':'ESP Online Tester source49 recovery 20261128','Accept-Encoding':'identity'})
   with urlopen(req,timeout=45)as resp:
    raw=resp.read();mime=resp.headers.get_content_type();encoding=resp.headers.get('Content-Encoding','identity');resolved=resp.url
   assert raw,'Empty original response'
   assert encoding in['','identity'],'Unexpected HTTP content encoding; preserve source explicitly rather than silently transform'
   if path.suffix.lower()=='.pdf':assert raw.startswith(b'%PDF-'),'Technical PDF returned another body'
   if kind in['manufacturer-photo','schematic-image','dimensional-image','technical-image']:
    assert raw.startswith((b'\xff\xd8',b'\x89PNG\r\n\x1a\n',b'GIF8',b'RIFF'))or raw.lstrip().startswith(b'<svg'),'Image URL returned nonimage body'
   d=dict(id=id,title=title,url=url,resolvedUrl=resolved,status='fetched',requestedAt=requested,fetchedAt=utc(),mediaType=mime,bytes=len(raw),sha256=sha(raw),archiveName=path.name,kind=kind,transport='publicHTTP-entity-identity')
   if prior:d['priorAttempts']=prior
   path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(raw);put(receipt,d);print(path.parent.name,id,len(raw),'bytes',flush=True);return d
  except Exception as e:
   prior.append(dict(attemptedAt=requested,error=type(e).__name__+': '+str(e)));put(failure,dict(id=id,url=url,status='failed',attempts=prior))
 return dict(id=id,title=title,url=url,status='failed',failureFile=failure.name,kind=kind,notes='No fetched timestamp/hash or model acceptance.')

def acquire(sku,root):
 folder=root/sku;folder.mkdir(parents=True,exist_ok=True);docs=fetch('https://docs.m5stack.com/en/products/sku/'+sku,folder/'docs.html','official-docs','product-doc',sku+' official docs')
 if docs['status']!='fetched':raise RuntimeError('ExactSKU docs unavailable: '+sku)
 p=Page();p.feed((folder/'docs.html').read_text());text=' '.join(' '.join(p.text).split());assert re.search(r'SKU\s*:\s*'+re.escape(sku)+r'(?![\w-])',text,re.I),'Exact docs SKU not found'
 for q in p.links:q['url']=urljoin(docs['resolvedUrl'],q['url'])
 tasks=[];known={docs['url']};photo=0;aux=0;technical=0
 for row in p.images:
  url=urljoin(docs['resolvedUrl'],row['url']);name=urlsplit(url).path.rsplit('/',1)[-1].lower();heading=row['heading'].lower()
  if url in known or row['alt']=='Thumbnail':continue
  is_scheme='schematic'in heading or bool(re.search(r'(sche[_-]|sch[_-]|schematic)',name));is_dim=any(w in heading+' '+row['alt'].lower()for w in['model size','dimension','module size'])
  is_product=row['alt']=='Preview'and row['heading']==p.main
  is_technical=bool(row['heading'])and urlsplit(url).netloc in['static-cdn.m5stack.com','docs.m5stack.com','m5stack-doc.oss-cn-shenzhen.aliyuncs.com','m5stack.oss-cn-shenzhen.aliyuncs.com']and('/resource/docs/'in urlsplit(url).path or urlsplit(url).netloc.endswith('aliyuncs.com'))
  if not(is_scheme or is_dim or is_product or is_technical):continue
  known.add(url);suffix=Path(urlsplit(url).path).suffix or'.webp'
  if is_scheme:id='schematic-image-'+str(technical);technical+=1;kind='schematic-image'
  elif is_dim:id='dimension-image-'+str(technical);technical+=1;kind='dimensional-image'
  elif is_product and any(w in name for w in['weight','package']):id='aux-photo-'+str(aux);aux+=1;kind='manufacturer-photo'
  elif is_product:id='photo-'+str(photo);photo+=1;kind='manufacturer-photo'
  else:id='technical-image-'+str(technical);technical+=1;kind='technical-image'
  tasks.append((url,folder/(id+suffix),id,kind,row['heading']+' '+row['alt']))
 refs=0
 for row in p.links:
  url=row['url'];heading=row['heading'].lower();label=(row['label']+' '+urlsplit(url).path).lower()
  if url in known or not urlsplit(url).path.lower().endswith('.pdf')or not any(w in heading for w in['schematic','model size','datasheet']):continue
  if urlsplit(url).netloc.endswith('github.com'):continue
  known.add(url);kind='schematic'if'schem'in heading or bool(re.search(r'(sche[_-]|sch[_-])',label))else'dimensional-drawing'if'model size'in heading or'dimension'in label else'component-datasheet';id='reference-'+str(refs);refs+=1;tasks.append((url,folder/(id+'.pdf'),id,kind,row['label']))
 shopLinks=[q for q in p.links if urlsplit(q['url']).netloc=='shop.m5stack.com'and'/products/'in urlsplit(q['url']).path]
 mapfile=Path(__file__).with_name('shop-products.json');shopmap=json.loads(mapfile.read_text())if mapfile.exists()else{}
 if not shopLinks and sku in shopmap:shopLinks=[dict(url=shopmap[sku],label='ExactSKU officialshop discovery seed, verified by fetched productJSON variant',heading='Official source discovery')]
 shop=None;shopIdentity=None
 if shopLinks:
  url=shopLinks[0]['url'];u=urlsplit(url);api=urlunsplit((u.scheme,u.netloc,u.path.rstrip('/')+'.json',u.query,''));shop=fetch(api,folder/'shop-product.json','official-shop','product-doc',sku+' officialshop')
  if shop['status']=='fetched':
   product=json.loads((folder/'shop-product.json').read_text())['product'];variants=product.get('variants',[]);shopIdentity=any(v.get('sku')==sku for v in variants);assert shopIdentity,'ExactSKU store variant mismatch'
   for i,image in enumerate(product.get('images',[])):
    url=image['src'];suffix=Path(urlsplit(url).path).suffix or'.jpg';id='shop-photo-'+str(i);tasks.append((url,folder/(id+suffix),id,'manufacturer-photo',sku+' officialshop image'+str(i)))
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:results=list(pool.map(lambda args:fetch(*args),tasks))
 sources=[docs]+([shop]if shop else[])+results;success=[s for s in sources if s['status']=='fetched'];failed=[s for s in sources if s['status']!='fetched']
 includes=[dict(heading=q['heading'],text=' '.join(' '.join(q['text']).split()))for q in p.sections if q['heading'].lower()in['includes','features','specifications','description']]
 cad=[dict(**q,status='linked',fetchedAt=None,sha256=None)for q in p.links if any(w in(q['heading']+' '+q['label']).lower()for w in['structure','hardware design','cad','kicad','3d'])or re.search(r'\.(step|stp|stl|3mf|kicad_mod|zip)(?:$|\?)',q['url'],re.I)]
 firmware=[dict(**q,status='linked',fetchedAt=None,sha256=None)for q in p.links if any(w in(q['heading']+' '+q['label']).lower()for w in['firmware','arduino','protocol','uiflow','xiaozhi','burner','factory','restore'])]
 manifest=dict(schemaVersion='1',sku=sku,generatedAt=utc(),scope='Fresh source-only acquisition, not model/CAD/electrical/guest acceptance.',exactDocsIdentity=True,exactShopVariantIdentity=shopIdentity,mainTitle=p.main,sources=success,failedSources=failed,sections=includes,tables=p.tables,technicalLinks=[q for q in p.links if any(w in q['heading'].lower()for w in['schematic','model size','datasheet','learn','pinmap'])],cadInvestigation=dict(status='source-linked-queue-pending-exact-review',links=cad,notes='Full current officialhardwaretree and exact paths/embedded footprints must be inspected separately; no bounded noCAD claim yet.'),firmwareInvestigation=dict(status='official-entry-investigation-no-execution',links=firmware,notes='Host examples/internalperipheral firmware links are not verified factoryhost images. No firmware binary mirrored, flashed or run.'))
 put(folder/'manifest.json',manifest);put(folder/'minimal-facts.json',dict(schemaVersion='1',sku=sku,sourceIds=['official-docs'],basis='official-source-extraction',status='source-only-not-adapted',title=p.main,includes=[q for q in includes if q['heading'].lower()=='includes'],technicalTables=p.tables,unknowns=['Exact hardware subrevision/wholekit identity must be reviewed','Full nativeCAD completeness/PCBengineering/hiddengeometry/physicalpin1/mating unknown','Power sourcecombination, backfeed andtotalrailbudget unknown','No model/render/guest/runtime/hardware acceptance','TF/microSD declaration pending exact perSKU review; ifpresent local64MiBFAT32 only until transportimplemented']))
 if sku=='M135':
  privateReview=folder/'privacy-review';privateReview.mkdir(exist_ok=True);pcn=fetch('https://content.u-blox.com/sites/default/files/documents/NEO_LaserMarking_PCN_UBXDOC-304424225-19841.pdf',privateReview/'ublox-label-change-pcn.pdf','ublox-label-change-pcn','manufacturer-document','u-blox NEO printed/laser label change PCN UBXDOC-304424225-19841');assert pcn['status']=='fetched','Privacy classification PCN source unavailable; no public-image preparation permitted'
 print('CHECKPOINT_READY',sku,len(success),'fetched,',len(failed),'failed; source-only',flush=True)
 return manifest
if __name__=='__main__':
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--cache',type=Path,required=True);ap.add_argument('--only',choices=SKUS);a=ap.parse_args()
 for sku in[a.only]if a.only else SKUS:acquire(sku,a.cache)
