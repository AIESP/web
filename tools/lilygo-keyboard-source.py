#!/usr/bin/env python3
"""Archive exact Keyboard primary inputs and identify borrowed Classic-board scope."""
import argparse,datetime,hashlib,json,shutil,urllib.request,tarfile
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--preflight-root',type=Path,required=True);ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--fetch-extra',action='store_true');a=ap.parse_args();r=a.evidence_root;s=r/'sources';s.mkdir(parents=True,exist_ok=True);sha=lambda b:hashlib.sha256(b).hexdigest();dump=lambda p,j:p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n');pid='lilygo-t-display-keyboard';pkg=json.loads((a.preflight_root/'targets'/pid/'source-package.json').read_text());assert sha((a.preflight_root/'freeze.json').read_bytes())=='9420967151b70a8de7116c874d81b8efcf2b32e343778a5021b9fd422d82c17d';receipts=[]
for q in pkg['sourceReceipts']:
 if q['status']!='fetched':continue
 b=(a.preflight_root/q['bodyPath']).read_bytes();assert sha(b)==q['sha256'] and len(b)==q['bytes'];h=q.get('historicalSourceReceipt');e={k:q[k]for k in ['url','resolvedUrl','sha256','bytes','mediaType','fetchedAt']if k in q}
 if h:
  assert h['sha256']==sha(b)and h['bytes']==len(b);name=h['archiveName'];e.update(id=q['sourceId'],kind=h['kind'],title=h.get('title',q['sourceId']),fetchedAt=h['fetchedAt'],identityScope='Original fetched identity, restored byteexact from fixed preflight.')
 else:name=q['archiveName'];e.update(id='keyboard-stage26-'+q['sourceId'],kind='manufacturer-document',title=q['sourceId'])
 assert Path(name).name==name;(s/name).write_bytes(b);e.update(status='fetched',archiveName=name,file=name);receipts.append(e)
extra_path=r/'extra-source-receipts.json';extras=json.loads(extra_path.read_text())if extra_path.exists()else[]
if a.fetch_extra:
 urls=[('pinmap-full','https://cdn.shopify.com/s/files/1/0617/7190/7253/files/K138-LILYGO_5.jpg?v=1683885902','keyboard-pinmap-full.jpg'),('detail-full','https://cdn.shopify.com/s/files/1/0617/7190/7253/files/K138-LILYGO_10.jpg?v=1683885922','keyboard-detail-full.jpg'),('size-full','https://cdn.shopify.com/s/files/1/0617/7190/7253/files/K138-LILYGO_2.jpg?v=1683885860','keyboard-size-full.jpg'),('classic-small-stl','https://raw.githubusercontent.com/Xinyuan-LilyGO/TTGO-T-Display/6f89cddcde7152b84f7afc1831b6a1dee1fc3206/3d_file/prt0003_23.stl','classic-prt0003_23.stl'),('classic-large-stl','https://raw.githubusercontent.com/Xinyuan-LilyGO/TTGO-T-Display/6f89cddcde7152b84f7afc1831b6a1dee1fc3206/3d_file/prt0005_14(2).stl','classic-prt0005_14.stl')]
 for key,url,name in urls:
  if any(q['id']=='keyboard-stage26-'+key for q in extras):continue
  started=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'AIESP-source-verification/1.0'}),timeout=50)as f:b=f.read();resolved=f.url;media=f.headers.get('Content-Type','application/octet-stream')
  (s/name).write_bytes(b);extras.append(dict(id='keyboard-stage26-'+key,url=url,resolvedUrl=resolved,status='fetched',archiveName=name,file=name,sha256=sha(b),bytes=len(b),mediaType=media,fetchedAt=started,kind='manufacturer-cad'if key.endswith('stl')else'manufacturer-photo',title=key));dump(extra_path,extras)
for q in extras:
 b=(s/q['archiveName']).read_bytes();assert sha(b)==q['sha256']and len(b)==q['bytes'];receipts.append(q)
for kind,folder in [('model','assets'),('build-check','assets'),('knowledge','knowledge')]:
 p=a.source_root/'web/platform'/folder/(pid+'/'+kind+'.json'if folder=='assets'else pid+'.json');shutil.copy2(p,s/('original-'+kind+'.json'))
product=next(q for q in json.loads((a.source_root/'web/platform/catalog/products.json').read_text())['items']if q['id']==pid);dump(s/'original-product.json',product)
stage21=r.parents[3]/'output/lilygo-stage21-payload.tar.gz';assert sha(stage21.read_bytes())=='6e223f0d3b7e20ec02b212cf8b0fc30e425b83d68e2c66e01e406861230986e3';restored=[]
with tarfile.open(stage21)as tar:
 for q in json.loads((r/'baseboard-stage21/sources/receipts.json').read_text()):
  name=q['file'];assert Path(name).name==name;member='docs/platform/evidence/ports-lilygo-20261201-stage21/sources/'+name;info=tar.getmember(member);assert info.isfile();b=tar.extractfile(info).read();assert sha(b)==q['sha256']and len(b)==q['bytes'];assert not(s/name).exists()or(s/name).read_bytes()==b;(s/name).write_bytes(b);e=dict(q);e.update(archiveName=name,file=name,kind=q.get('kind')or'manufacturer-document',title=q.get('title')or q['id'],scope='Classic reference only; not manufacturer Keyboard assembly or guaranteed kit current production.');receipts.append(e);restored.append({'id':q['id'],'member':member,'sha256':sha(b),'bytes':len(b),'originalFetchedAt':q['fetchedAt']})
dump(r/'classic-source-restoration.json',{'fromFrozenArchiveSha256':sha(stage21.read_bytes()),'originalIdentityPreserved':True,'receipts':restored});dump(s/'receipts.json',receipts)
tree=json.loads((s/'keyboard-classic-tree-connector.json').read_text());assert tree['sha']=='6f89cddcde7152b84f7afc1831b6a1dee1fc3206'and not tree['truncated'];dump(r/'bounded-cad-search.json',{'fixedTree':tree['sha'],'entryCount':len(tree['tree']),'truncated':False,'connectorRepresentation':'Exact UTF8 connector content persisted with newline, not claimed as raw HTTP transport body. Original request was first rate-limited, successful connector retrieval time not preserved. Persistence time is not fabricated historical fetch time.','treeRepresentationSha256':sha((s/'keyboard-classic-tree-connector.json').read_bytes()),'candidateCadEntries':[q for q in tree['tree']if q['path'].startswith('3d_file/')],'scope':'No own-SKU Keyboard case/expander CAD found in this complete linked Classic repository. Does not assert global absence. Classic STEP and two small STL are investigated only as module references; exact case is reconstructed from Keyboard photos and dimensions.','knownTextConflict':'Wiki QWERTY versus twelve actual numeric keys. No runtime matrix mapping added.'});print('Keyboard receipts',len(receipts),'exact source identities; Classic-tree scope bounded')
