#!/usr/bin/env python3
"""Check exact source receipts and decode originals without modifying source bytes."""
import argparse,datetime,hashlib,json,re,subprocess,unicodedata
from pathlib import Path
from PIL import Image
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--folder',type=Path,required=True);a=ap.parse_args();d=json.loads((a.folder/'manifest.json').read_text());sources=d['sources'];assert len({s['id']for s in sources})==len(sources);rows=[]
for s in sources:
 p=a.folder/s['archiveName'];raw=p.read_bytes();assert len(raw)==s['bytes']and hashlib.sha256(raw).hexdigest()==s['sha256'];assert datetime.datetime.fromisoformat(s['fetchedAt']);row=dict(id=s['id'],file=p.name,bytes=len(raw),sha256=s['sha256'],receipt='passed')
 if s['kind']in['manufacturer-photo','schematic-image','dimensional-image','technical-image']:
  with Image.open(p)as im:im.load();row['imageSizePx']=list(im.size);row['imageMode']=im.mode
 elif p.suffix.lower()=='.pdf':
  info=subprocess.run(['pdfinfo',str(p)],capture_output=True,text=True,check=True).stdout;row['pages']=int(re.search(r'^Pages:\s*(\d+)',info,re.M).group(1));row['pdfStructure']='readable'
  if s['kind']=='dimensional-drawing':
   text=subprocess.run(['pdftotext','-layout',str(p),'-'],capture_output=True,text=True,check=True).stdout;file=p.stem+'-extracted-dimension-labels.txt';(a.folder/file).write_text(unicodedata.normalize('NFKC',text));row['derivedDimensionLabels']=file
 rows.append(row)
report=dict(schemaVersion='1',sku=d['sku'],scope=__doc__,sourceFiles=len(rows),exactDocsIdentity=d['exactDocsIdentity'],exactShopVariantIdentity=d['exactShopVariantIdentity'],sourceImages=sum('imageSizePx'in r for r in rows),sources=rows,failedSourceCount=len(d['failedSources']),cadProductionUsed=False,modelAndRuntimeAcceptance='none; source-only checkpoint')
(a.folder/'source-check.json').write_text(json.dumps(report,indent=2)+'\n');print(d['sku'],len(rows),'receipt hashes valid; originalimages decoded and PDFs readable')
