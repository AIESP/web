#!/usr/bin/env python3
"""Join verified exact-SKU preflight and newly recovered fixed manufacturer CAD."""
import argparse,hashlib,json,shutil
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--preflight-root',type=Path,required=True);ap.add_argument('--source-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;src=r/'sources';src.mkdir(parents=True,exist_ok=True);sha=lambda b:hashlib.sha256(b).hexdigest();pid='lilygo-t-eth-lite';p=json.loads((a.preflight_root/'targets'/pid/'source-package.json').read_text());assert sha((a.preflight_root/'freeze.json').read_bytes())=='9420967151b70a8de7116c874d81b8efcf2b32e343778a5021b9fd422d82c17d';receipts=[];failed=[]
for q in p['sourceReceipts']:
 if q['status']!='fetched':failed.append(q);continue
 data=(a.preflight_root/q['bodyPath']).read_bytes();assert sha(data)==q['sha256']and len(data)==q['bytes'];historic=q.get('historicalSourceReceipt');id=q['sourceId'];entry={k:q[k]for k in['url','resolvedUrl','sha256','bytes','mediaType','fetchedAt']if k in q}
 if historic:
  assert historic['sha256']==q['sha256']and historic['bytes']==q['bytes'];name=historic['archiveName'];entry.update(id=id,kind=historic['kind'],title=historic.get('title',id),fetchedAt=historic['fetchedAt'],identityScope='Original historical acquisition identity preserved; preflight restoration does not create a new historical fetchedAt.')
 else:name=q['archiveName'];entry.update(id='ethlite-stage25-'+id,kind='manufacturer-document',title=id)
 assert Path(name).name==name;(src/name).write_bytes(data);entry.update(status='fetched',file=name,archiveName=name);receipts.append(entry)
for q in json.loads((r/'extra-source-receipts.json').read_text()):
 data=(src/q['archiveName']).read_bytes();assert sha(data)==q['sha256']and len(data)==q['bytes'];entry={**q,'file':q['archiveName'],'title':q['id'],'kind':'manufacturer-cad'if q['id'].endswith(('archive','dxf'))else'manufacturer-document'};receipts.append(entry)
for member in json.loads((r/'source-archive-members.json').read_text()):
 data=(src/member['file']).read_bytes();assert sha(data)==member['sha256']and len(data)==member['bytes']
for kind,relative in [('model','assets'),('build-check','assets'),('knowledge','knowledge')]:
 file=a.source_root/'web/platform'/relative/(pid+'/'+kind+'.json'if relative=='assets'else pid+'.json');shutil.copy2(file,src/('original-'+kind+'.json'))
product=next(q for q in json.loads((a.source_root/'web/platform/catalog/products.json').read_text())['items']if q['id']==pid);(src/'original-product.json').write_text(json.dumps(product,ensure_ascii=False,indent=2)+'\n');(src/'receipts.json').write_text(json.dumps(receipts,ensure_ascii=False,indent=2)+'\n');(r/'source-fetch-negative.json').write_text(json.dumps({'preflightFailedRequests':failed,'preflightNoExactCadEstablishedWasBoundedHistoricalNegative':True,'actualFixedCompleteTree2432EntriesNotTruncated':'ethlite-stage25-fixed-tree','recoveredExactS3Cad':'shell/3D/T-ETH-Lite-ESP32S3.7z + shell/T-ETH-Lite-ESP32S3.DXF','legacyShopifyPhotos1And2WrongVariant':'H673_-9 andH673_-2 display WROVER/ESP32 board; original raw identities preserved, excluded from S3 geometry/pins/BOM','noUsbFromContradictoryWikiText':True},ensure_ascii=False,indent=2)+'\n');print('ETHLite sources',len(receipts),'true raw receipt identities; STEP+DXF recovered; old variant photo excluded from S3 geometry')
