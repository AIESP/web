#!/usr/bin/env python3
"""Validate exact SKU sources, strict knowledge schema and independent offline assets."""
import argparse,json,hashlib,re
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--source-cache',type=Path,help='Optional original acquisition cache. Without it, verify published original photos and curated identity/excerpts; do not claim raw HTML/code/tree bodies were rechecked.');ap.add_argument('--offline',type=Path,required=True);a=ap.parse_args();schema=read(ROOT/'web/platform/schemas/knowledge.schema.json');rows=[];total=0
 if a.source_cache:
  shop=read(a.source_cache/'storefront-original.json')['product'];tree=read(a.source_cache/'hardware-current-tree-object.json');branch=read(a.source_cache/'hardware-branch.json');assert branch['commit']['commit']['tree']['sha']==tree['sha']
 for sku,L,N in [('A035',100,15),('A035-B',200,29),('A035-C',500,72),('A035-D',1000,144),('A035-E',2000,288)]:
  id='m5stack-led-strip-'+sku.lower().replace('-','');d=ROOT/'web/platform/assets'/id;k=read(ROOT/'web/platform/knowledge'/f'{id}.json');p=read(d/'model-plan.json');m=read(d/'model.json');Draft202012Validator(schema,format_checker=FormatChecker()).validate(k);identity=read(d/'storefront-evidence.json');variant=next(v for v in shop['variants']if v['sku']==sku)if a.source_cache else identity['selectedVariant'];assert variant['sku']==sku;match=re.fullmatch(r'(\d+)cm-(\d+)LED',variant['title']);assert int(match[1])*10==L and int(match[2])==N;assert variant.get('image_id')is None;assert m['ledStripDisplay']['ledCount']==N and m['ledStripDisplay']['flexSpanMm']==L;assert m['manufacturerNominalDimensions']['thickness']is None
  ids={s['id']for s in k['sources']};assert len(ids)==20
  ledger=read(ROOT/'docs/platform/evidence'/id/'source-acquisition-check.json');receipts={x['id']:x for x in ledger['originalReceipts']};bodiesChecked=0
  for s in k['sources']:
   if s['status']=='linked':assert 'sha256'not in s and 'fetchedAt'not in s;continue
   receipt=receipts[s['id']];assert s['sha256']==receipt['sha256']and s['bytes']==receipt['bytes'];assert s['url']==receipt['url']and s['resolvedUrl']==receipt['finalUrl'];assert s['fetchedAt']==receipt['fetchedAt'].replace('+00:00','Z');assert s['mediaType']==receipt['mediaType']
   if a.source_cache:
    raw=a.source_cache/s['archiveName'];assert read(a.source_cache/(s['archiveName']+'.source.json'))==receipt
   elif s['id'].startswith('photo-'):raw=d/('reference-'+s['archiveName'])
   else:continue
   assert sha(raw)==s['sha256']and raw.stat().st_size==s['bytes'];bodiesChecked+=1
  for f in k['facts']+k['unknowns']:assert set(f['sourceIds'])<=ids
  if a.source_cache:assert not any('a035'in x['path'].lower()or'rgb_led'in x['path'].lower()for x in tree['tree'])
  assert m['sourceTransform']is None and m['sourceReconstruction']['manufacturerCAD']is False
  alpha=Image.open(d/m['projectUnknownLabels']['frontTexture']).getchannel('A');pixels=alpha.load();expected=[[(x+.5)/256,(y+.5)/128]for y in range(2,128,4)for x in range(2,256,4)if pixels[x,y]>16];assert m['projectUnknownLabels']['frontAlphaSamplesUv']==expected and len(expected)>50
  for name in ['documentation-evidence.json','storefront-evidence.json']:
   x=read(d/name);origin=x['originalAcquisition'];assert origin['id']in ids;assert next(s for s in k['sources']if s['id']==origin['id'])==origin;assert x['derivation']['notOriginalHttpBytes']is True
  for s in p['retainedSources']:assert sha(d/s['file'])==s['sha256']
  current={x.name:sha(x)for x in d.iterdir()if x.is_file()};fresh={x.name:sha(x)for x in(a.offline/id).iterdir()if x.is_file()};assert current==fresh,id;total+=len(current)
  for f,v in m['artifacts'].items():assert current[f]==v
  rows.append(dict(id=id,sku=sku,modelSha256=current['model.json'],geometrySha256=current['geometry.bin'],strictKnowledgeSchema=True,formats=True,sourceMetadataIdentitiesChecked=len(receipts),originalAcquisitionBodiesChecked=bodiesChecked,rawNonphotoBodiesRechecked=bool(a.source_cache),linkedOnlySources=sum(s['status']=='linked'for s in k['sources']),offlineFiles=len(current),offlineByteIdentical=True,fileHashes=current,guestExecution=False))
 print(json.dumps(dict(results=rows,allOfflineFiles=total,sourceMetadataIdentityChecks=sum(x['sourceMetadataIdentitiesChecked']for x in rows),originalBodyChecks=sum(x['originalAcquisitionBodiesChecked']for x in rows),mode='original-cache-plus-frozen-inputs'if a.source_cache else'frozen-inputs-and-curated-source-identities',scope='Current source identities and independently rebuilt assets. Frozen-only mode does not claim rechecking unavailable raw nonphoto source bodies.'),indent=2))
if __name__=='__main__':main()
