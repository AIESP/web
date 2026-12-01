#!/usr/bin/env python3
"""Acquire own official images/PDF/CAD to private cache for source inspection.

Nothing here publishes raw photographs or treats a linked source as fetched.
"""
import argparse,concurrent.futures,datetime,hashlib,json,urllib.parse,urllib.request
from pathlib import Path
import os
ROOT=Path(os.environ['ESP_ACCESSORY_SOURCE_CACHE']).resolve()
WANTED={'A091':list(range(8)),'A167':[0,1,4,5,6,7,8,9,16,17,18,19,20,21],'K116':[0,1,3,4,5,6],'M012':[0,1,2,5,8,9],'M124':[0,1,3,4,5,6,7,8,9,10,11]}
def utc():return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def get(record,private):
 url=urllib.parse.quote(record['url'],safe=':/?&=%+#');archive=record['archiveName'];file=private/archive;receipt=private/(archive+'.receipt.json')
 if file.exists()or receipt.exists():raise RuntimeError('Refusing repeated/overwritten acquisition '+str(file))
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0','Accept-Encoding':'identity'}),timeout=30)as r:raw=r.read();final=r.url;media=r.headers.get_content_type();status=r.status
  file.write_bytes(raw);result=dict(record,url=url,resolvedUrl=final,status='fetched',fetchedAt=utc(),bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),mediaType=media,httpStatus=status)
 except Exception as e:result=dict(record,url=url,status='failed',attemptedAt=utc(),error=str(e));result.pop('archiveName',None)
 write(receipt,result);return result
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--session',required=True);p.add_argument('--skus',nargs='+',default=['A091']);a=p.parse_args()
 for sku in a.skus:
  manifest=json.loads((ROOT/'public-source-packets'/sku/'source-manifest.json').read_bytes());private=ROOT/'private-http'/a.session/sku/'materials';private.mkdir(parents=True,exist_ok=False);records=[]
  for n in WANTED[sku]:
   image=manifest['linkedOnlyImages'][n];ext=Path(urllib.parse.urlsplit(image['url']).path).suffix.lower()or'.bin';kind='official-product-photo'if not image['heading']else'official-technical-diagram';records.append(dict(id='image-'+str(n),title=sku+' '+(image['heading']or'gallery')+' '+str(n),url=image['url'],archiveName='image-'+str(n)+ext,kind=kind,discovery=dict(sourceId='docs-original',originalDocsSha256=manifest['originalHttpAcquisitions'][0]['sha256'],heading=image['heading'])))
  for n,row in enumerate(x for x in manifest['linkedOnlySources']if urllib.parse.urlsplit(x['url']).path.lower().endswith('.pdf')):records.append(dict(id='linked-pdf-'+str(n),title=sku+' '+row['title'],url=row['url'],archiveName='linked-pdf-'+str(n)+'.pdf',kind='official-linked-document',discovery=dict(sourceId='docs-original',originalDocsSha256=manifest['originalHttpAcquisitions'][0]['sha256'],heading=row['heading'])))
  if sku=='K116':records.append(dict(id='manufacturer-cad',title='K116 exact native bottom-shell CAD at immutable official commit',url='https://raw.githubusercontent.com/m5stack/M5_Hardware/18de3bb3087ea617c38642ba3eedd10dc9f17cbf/Products/K116_Base_AC_Power/Structures/Base_AC_Power_Bottom_Shell.stl',archiveName='native-bottom-shell.stl',kind='manufacturer-cad',commit='18de3bb3087ea617c38642ba3eedd10dc9f17cbf',repoPath='Products/K116_Base_AC_Power/Structures/Base_AC_Power_Bottom_Shell.stl'))
  if sku=='M012':records.append(dict(id='lm2596-datasheet',title='TI LM2596 family datasheet; exact populated suffix not inferred',url='https://www.ti.com/lit/ds/symlink/lm2596.pdf',archiveName='lm2596-family.pdf',kind='component-datasheet',discovery=dict(sourceId='image-2',reason='Source-visible LM2596S marker; photo must be reinspected before identity adoption.')))
  with concurrent.futures.ThreadPoolExecutor(max_workers=4)as executor:results=list(executor.map(lambda r:get(r,private),records))
  write(private/'material-acquisitions.json',dict(sku=sku,status='private acquisition only; originals not public/model acceptance',sources=results));print(json.dumps(dict(sku=sku,fetched=sum(s['status']=='fetched'for s in results),failed=[dict(id=s['id'],error=s['error'])for s in results if s['status']=='failed']),ensure_ascii=False),flush=True)
if __name__=='__main__':main()
