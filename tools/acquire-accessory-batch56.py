#!/usr/bin/env python3
"""Fresh exact-SKU source acquisition for batch056. No model generation.
Raw HTTP bytes/receipts live under research/batch56-inputs. Source-derived public
archives are made separately; receipts never substitute a historical digest/time.
"""
import argparse,datetime,hashlib,json,re,time,urllib.request,urllib.parse,urllib.error
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from html.parser import HTMLParser
ROOT=Path(__file__).resolve().parents[1]
REV='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
SKUS={'K026-B':'m5stack-base26-proto-k026b','M130':'m5stack-module-rs232f-m130'}
HANDLES={'K026-B':'base26-proto-industrial-board-module-v1-1','M130':'rs232-module-13-2-with-db9-female-connector'}
def now():return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
def sha(b):return hashlib.sha256(b).hexdigest()
def put(path,obj):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
class Article(HTMLParser):
 def __init__(self):super().__init__();self.depth=0;self.heading='';self.h=False;self.links=[];self.images=[];self.link=None;self.tables=[];self.table=None;self.row=None;self.cell=None;self.text=[];self.sections={}
 def handle_starttag(self,t,a):
  d=dict(a)
  if t=='div' and 'markdown' in d.get('class','').split():self.depth=1;return
  if not self.depth:return
  if t=='div':self.depth+=1
  if t in ['h1','h2','h3','h4']:self.h=True;self.heading=''
  if t=='a':self.link={'heading':self.heading,'url':d.get('href',''),'title':''}
  if t=='img':self.images.append({'heading':self.heading,'url':d.get('src',''),'title':d.get('alt','')})
  if t=='table':self.table={'heading':self.heading,'rows':[]}
  if t=='tr':self.row=[]
  if t in ['td','th']:self.cell=''
  if t=='br' and self.cell is not None:self.cell+='; '
 def handle_endtag(self,t):
  if not self.depth:return
  if t=='div':self.depth-=1
  if t in ['h1','h2','h3','h4']:self.h=False
  if t=='a' and self.link:self.links.append(self.link);self.link=None
  if t in ['td','th'] and self.row is not None and self.cell is not None:self.row.append(re.sub(r'\s+',' ',self.cell).strip());self.cell=None
  if t=='tr' and self.table is not None and self.row is not None:self.table['rows'].append(self.row);self.row=None
  if t=='table' and self.table:self.tables.append(self.table);self.table=None
 def handle_data(self,s):
  if not self.depth:return
  if self.h:self.heading+=s
  if self.link:self.link['title']+=s
  if self.cell is not None:self.cell+=s
  if s.strip():self.text.append(s.strip());self.sections.setdefault(self.heading,[]).append(s.strip())
 def record(self):return {k:getattr(self,k)for k in ['links','images','tables','text','sections']}
def fetch(folder,sid,url,archive,title,kind='reference'):
 folder.mkdir(parents=True,exist_ok=True);out=folder/archive;receipt=out.with_suffix(out.suffix+'.receipt.json')
 if receipt.exists() and out.exists():
  r=json.loads(receipt.read_text())
  if r.get('sha256')==sha(out.read_bytes()) and r.get('url')==url:return r
 if receipt.exists():
  previous=json.loads(receipt.read_text())
  if previous.get('status')=='failed':
   log=folder/('failure-log-'+sid+'.json');history=json.loads(log.read_text())if log.exists()else[]
   if previous not in history:history.append(previous);put(log,history)
 r={'id':sid,'title':title,'url':url,'kind':kind,'archiveName':archive}
 try:
  req=urllib.request.Request(urllib.parse.quote(url,safe=':/%?=&#+@;,-_~'),headers={'User-Agent':'esp-online-tester source-audit/1.0'})
  with urllib.request.urlopen(req,timeout=60)as res:
   b=res.read(64*1024*1024+1);assert len(b)<=64*1024*1024,'source exceeds64MiB';out.write_bytes(b);r.update(status='fetched',resolvedUrl=res.url,fetchedAt=now(),mediaType=res.headers.get_content_type(),bytes=len(b),sha256=sha(b))
 except Exception as e:r.update(status='failed',attemptedAt=now(),error=str(e)[:400]);r.pop('archiveName',None)
 if r['status']=='failed' and sid=='manufacturer-tree' and REV in url:
  prior=ROOT/'web/platform/assets/m5stack-base-aaa-a122';plan=json.load(open(prior/'model-plan.json'));original=next(x for x in plan['provenance']['sources']if x['id']=='manufacturer-tree');candidate=prior/'manufacturer-tree.json'
  assert original['url']==url and sha(candidate.read_bytes())==original['sha256'],'Immutable prior tree identity mismatch'
  log=folder/('failure-log-'+sid+'.json');history=json.load(open(log))if log.exists()else[]
  if r not in history:history.append(r);put(log,history)
  out.write_bytes(candidate.read_bytes());r={**original,'notes':'Reused byte-verified immutable fixed-commit source actually acquired earlier in this task. Original UTC/SHA/bytes retained; not a new successful HTTP request. Current failed attempt remains failure-log-manufacturer-tree.json.'}
 put(receipt,r);return r
def extension(url,default='.bin'):
 x=Path(urllib.parse.urlparse(url).path).suffix.lower();return x if x in ['.pdf','.jpg','.jpeg','.png','.webp','.stl','.step','.stp','.json','.zip','.svg','.html','.txt']else default
def acquire(sku,mode):
 folder=ROOT/'research/batch56-inputs'/SKUS[sku]
 r=fetch(folder,'official-docs','https://docs.m5stack.com/en/products/sku/'+sku,'official-docs.html','M5Stack official exact SKU '+sku,'official-docs')
 assert r['status']=='fetched',r
 a=Article();a.feed((folder/'official-docs.html').read_text());article=a.record();article['sourceReceipt']=r;put(folder/'article.json',article)
 html=(folder/'official-docs.html').read_text()
 if mode in ['all','photos']:
  shops=list(dict.fromkeys(re.findall(r'https://shop\.m5stack\.com/products/[A-Za-z0-9_\-]+',html)))
  if not shops:shops=['https://shop.m5stack.com/products/'+HANDLES[sku]]
  put(folder/'shop-discovery.json',{'discoveredFrom':'official-docs when linked; otherwise exact-SKU handle from retained complete-queue snapshot','urls':shops})
  for i,u in enumerate(shops[:1]):
   s=fetch(folder,'product-page',u+'.json','shop-product.json','Official M5Stack storefront product JSON '+sku,'product-page')
   if s['status']=='fetched':
    product=json.loads((folder/'shop-product.json').read_text())['product'];assert any(v.get('sku')==sku for v in product['variants']),('Storefront exact-SKU mismatch',sku);put(folder/'shop-product-selected.json',{'id':product['id'],'title':product['title'],'handle':product['handle'],'variants':product['variants'],'imageCount':len(product['images'])})
    jobs=[(folder,'photo-'+str(n),image['src'],'reference-photo-'+str(n)+extension(image['src']),sku+' official product photograph '+str(n),'product-photo')for n,image in enumerate(product['images'],1)]
    with ThreadPoolExecutor(max_workers=4)as pool:list(pool.map(lambda args:fetch(*args),jobs))
 if mode in ['all','linked']:
  urls={}
  for link in a.links+a.images:
   u=urllib.parse.urljoin(r['resolvedUrl'],link['url'])
   if u.startswith('https://')and re.search(r'(?:\.pdf|\.stl|\.step|\.stp|\.png|\.webp|\.jpg|\.jpeg|\.zip)(?:\?|$)',u,re.I):urls.setdefault(u,link)
  jobs=[]
  for n,(u,l)in enumerate(urls.items(),1):
   ext=extension(u);stem=urllib.parse.unquote(Path(urllib.parse.urlparse(u).path).stem);stem=re.sub(r'[^a-zA-Z0-9._-]','-',stem)[:110]
   kind='dimension-drawing' if re.search('dimension|size|cad',l['heading']+' '+l['title']+' '+u,re.I)else'schematic' if re.search(r'schematic|sch\.',u+' '+l['heading'],re.I)else'datasheet' if ext=='.pdf'else'product-image'
   jobs.append((folder,'doc-linked-'+str(n),u,'linked-'+str(n)+'-'+stem+ext,(l['title']or l.get('heading')or stem)+' — '+sku,kind))
  with ThreadPoolExecutor(max_workers=4)as pool:list(pool.map(lambda args:fetch(*args),jobs))
 return {'sku':sku,'id':SKUS[sku],'links':len(a.links),'images':len(a.images),'tables':len(a.tables)}
def acquire_fixed(sku):
 folder=ROOT/'research/batch56-inputs'/SKUS[sku]
 tree=fetch(folder,'manufacturer-tree','https://api.github.com/repos/m5stack/M5_Hardware/git/trees/'+REV+'?recursive=1','manufacturer-tree.json','Complete pinned M5_Hardware tree','manufacturer-tree')
 fetch(folder,'manufacturer-license','https://raw.githubusercontent.com/m5stack/M5_Hardware/'+REV+'/LICENSE','LICENSE-M5Stack.txt','M5_Hardware source license','license')
 for file in ['product_base_compatible.json','product_module_compatible.json','product_core_define.json']:
  fetch(folder,'compat-'+Path(file).stem,'https://docs.m5stack.com/compatible/'+file,file,'Official compatibility data '+file,'compatibility-data')
 if sku=='K026-B' and tree['status']=='fetched':
  for path in [x['path']for x in json.loads((folder/'manufacturer-tree.json').read_text())['tree']if x['path'].startswith('Products/K026_Base26/Structures/')and x['type']=='blob']:
   fetch(folder,'related-base26-'+Path(path).suffix[1:],'https://raw.githubusercontent.com/m5stack/M5_Hardware/'+REV+'/'+path,'related-'+Path(path).name,'Older K026Base26 enclosure candidate; not certified K026-Bv1.1 CAD','related-cad')
 if sku=='A180' and tree['status']=='fetched':
  paths=[x['path']for x in json.loads((folder/'manufacturer-tree.json').read_text())['tree']if x['path'].startswith('Products/K151_StackChan/Structures/')and x['path'].lower().endswith('.stl')]
  assert len(paths)==10,paths
  for path in paths:fetch(folder,'native-'+Path(path).stem.lower(),'https://raw.githubusercontent.com/m5stack/M5_Hardware/'+REV+'/'+path,'cad-'+Path(path).name,'Official A180 doc-linked K151 structure '+Path(path).name,'manufacturer-cad')
 repos=[]
 if sku=='M137':repos=[('M5Module-PPS','3ee0c12bb46a58d874413e2a9c40b50b4878ca68'),('M5Module-PPS-UserDemo','3cfd92842d5bd26ce274179eb346394c24514b4c'),('M5Module-PPS-Internal-FW','37940a4d5b64ba5ccb2886f6a9b51bf09b1175dd')]
 if sku=='A180':repos=[('StackChan-BSP','e2f3b02dbe7f28e26a02adc72bef3aa2c545e4a0')]
 for repo,rev in repos:
  prefix='fw-'+repo.lower();r=fetch(folder,prefix+'-tree','https://api.github.com/repos/m5stack/'+repo+'/git/trees/'+rev+'?recursive=1',prefix+'-tree.json','Pinned '+repo+' complete source tree','firmware-source')
  if r['status']!='fetched':continue
  paths=[]
  for x in json.loads((folder/r['archiveName']).read_text())['tree']:
   path=x['path'];ext=Path(path).suffix.lower()
   if x['type']!='blob':continue
   keep=path in ['README.md','LICENSE','library.json','platformio.ini']or(ext in ['.c','.h','.cpp','.hpp']and(path.startswith(('src/','Core/Inc/','Core/Src/','code/Core/Inc/','code/Core/Src/','examples/'))))
   if repo=='M5Module-PPS-UserDemo':keep=path in ['README.md','LICENSE','platformio.ini','src/main.cpp']
   if keep:paths.append(path)
  jobs=[(folder,prefix+'-source-'+str(n),'https://raw.githubusercontent.com/m5stack/'+repo+'/'+rev+'/'+path,prefix+'-'+path.replace('/','__'),repo+' '+path+' at '+rev,'firmware-source')for n,path in enumerate(paths)]
  with ThreadPoolExecutor(max_workers=4)as pool:list(pool.map(lambda args:fetch(*args),jobs))
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--mode',choices=['docs','photos','linked','fixed','standards','all'],default='all');ap.add_argument('skus',nargs='*',choices=SKUS);ap.add_argument('--pinned-tree-file',type=Path);ap.add_argument('--pinned-tree-receipt',type=Path);a=ap.parse_args()
 if a.pinned_tree_file or a.pinned_tree_receipt:
  assert a.pinned_tree_file and a.pinned_tree_receipt,'Supply both source tree and original receipt'
  rec=json.load(open(a.pinned_tree_receipt));data=a.pinned_tree_file.read_bytes();assert rec['status']=='fetched'and len(data)==rec['bytes']and sha(data)==rec['sha256'];tree=json.loads(data);assert tree['truncated']is False
  for sku in a.skus or SKUS:
   folder=ROOT/'research/batch56-inputs'/SKUS[sku];folder.mkdir(parents=True,exist_ok=True);(folder/'hardware-tree.json').write_bytes(data);put(folder/'hardware-tree.json.receipt.json',{**rec,'id':'manufacturer-tree-current','archiveName':'hardware-tree.json','title':'Complete current pinned M5_Hardware tree','notes':'Reused verified immutable fixed-commit bytes. Original URL/UTC/SHA/bytes preserved, not a new HTTP request. Original receipt id='+rec['id']})
  return
 if a.mode=='standards':
  print(json.dumps(fetch(ROOT/'research/batch56-inputs/shared','qwiic-spec','https://www.sparkfun.com/qwiic','qwiic-spec.html','SparkFun Qwiic official mechanical/electrical standard','interface-standard')));return
 for sku in a.skus or SKUS:
  if a.mode=='fixed':acquire_fixed(sku);print(json.dumps({'sku':sku,'fixed':'done'}),flush=True)
  else:
   print(json.dumps(acquire(sku,a.mode),ensure_ascii=False),flush=True)
   if a.mode=='all':acquire_fixed(sku)
if __name__=='__main__':main()
