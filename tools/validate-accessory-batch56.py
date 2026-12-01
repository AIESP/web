#!/usr/bin/env python3
"""Strict candidate/knowledge/source audit. No shared catalog/index mutation.
Original HTTP source identity and explicit public-archive derivatives are checked
separately. Optional final mode also verifies current model/Three/surface/offline/CPU bindings.
"""
import argparse,datetime,hashlib,json,importlib.metadata,re
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def canonical(s):return re.sub('[^a-z0-9-]','-',s.lower())
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--final',action='store_true');ap.add_argument('--source-cache',type=Path,default=ROOT/'research/batch56-inputs');ap.add_argument('--write',type=Path);a=ap.parse_args();schemas=ROOT/'web/platform/schemas';registry=Registry().with_resources((p.name,Resource.from_contents(json.load(open(p))))for p in schemas.glob('*.json'));catalog=json.load(open(ROOT/'research/batch56-entries.json'));Draft202012Validator(json.load(open(schemas/'catalog.schema.json')),registry=registry,format_checker=FormatChecker()).validate(catalog);kv=Draft202012Validator(json.load(open(schemas/'knowledge.schema.json')),registry=registry,format_checker=FormatChecker());records=[];unique=set()
 for entry in catalog['items']:
  id=entry['id'];folder=ROOT/'web/platform/assets'/id;plan=json.load(open(folder/'model-plan.json'));knowledge=json.load(open(ROOT/'web/platform/knowledge'/str(id+'.json')));kv.validate(knowledge);assert knowledge['id']==id and knowledge['catalogId']==id;assert entry['model']['status']=='visual-only'and entry['compatibility']['simulationSupport']=='unavailable';sources={s['id']:s for s in knowledge['sources']};assert len(sources)==len(knowledge['sources']);sourceRows=[]
  for s in sources.values():
   assert s['status']=='fetched';assert re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ',s['fetchedAt']);assert datetime.datetime.fromisoformat(s['fetchedAt'])<=datetime.datetime.fromisoformat(knowledge['updatedAt']);rawDir=a.source_cache/('shared'if s['id']=='qwiic-spec'else id);raw=rawDir/s['archiveName'];assert raw.exists()and sha(raw)==s['sha256']and raw.stat().st_size==s['bytes'],(id,s['id'],'raw HTTP identity')
   unique.add((s['url'],s['sha256']));original=next((x for x in plan['provenance']['sources']if canonical(x['id'])==s['id']),None)
   if original:
    for key in ['url','resolvedUrl','fetchedAt','sha256','bytes','archiveName']:assert s[key]==original[key],(s['id'],key)
    derivative=plan['sourceArchives'].get(original['id'])or plan['sourceArchives'].get(original.get('acquisitionIdOriginal'))
    if derivative:
     archive=folder/derivative['file'];assert sha(archive)==derivative['sha256'];assert derivative['originalHttpSha256']==s['sha256']and derivative['originalBytes']==s['bytes'];assert derivative['sha256']in s.get('notes',''),'Derivative distinction must be explicit in knowledge source notes'
     if archive.name=='official-docs-excerpt.json':
      captured=json.load(open(archive))['originalAcquisition'];assert captured['id']==original.get('acquisitionIdOriginal',original['id']);assert all(captured[k]==original[k]for k in ['url','resolvedUrl','fetchedAt','sha256','bytes','archiveName']),'Alias changed original HTTP identity'
    else:assert sha(folder/s['archiveName'])==s['sha256']
   else:
    assert s['id']=='qwiic-spec';archive=ROOT/'web/platform/assets/m5-accessory-batch56-shared/qwiic-requirements-excerpt.json';assert json.load(open(archive))['originalAcquisition']['sha256']==s['sha256'];assert sha(archive)in s['notes']
   sourceRows.append(s['id'])
  seen=set()
  def refs(node):
   if isinstance(node,list):
    for item in node:refs(item)
   elif isinstance(node,dict):
    for key,value in node.items():
     if key=='sourceIds':assert all(canonical(x)in sources for x in value),(id,value)
     elif key=='sourceId'and value is not None:assert canonical(value)in sources,(id,value)
     else:refs(value)
  refs(knowledge);refs(plan)
  for f in knowledge['facts']+knowledge['unknowns']:
   assert f['id']not in seen;seen.add(f['id'])
   if f['basis']=='unknown':assert f['value']is None
  for asset in knowledge['assets']:
   assert asset['url']==sources[asset['sourceId']]['url'];file=ROOT/'web/platform'/asset['localUrl'];assert file.exists(),file
  if plan.get('modelCompleteness'):
   assert entry['model']['completeness']['fullIncludedProductModeled']is False;assert entry['visual']['completeness']==plan['modelCompleteness'];assert knowledge['summary'].startswith(plan['limitations'][0]);assert '有限预览'in entry['limitations'][0]
  storefront=json.load(open(folder/'shop-product.json'))['product'];exactVariants=[v['id']for v in storefront['variants']if v.get('sku')==entry['sku']];assert exactVariants,(id,'Exact storefront SKU mismatch')
  record={'id':id,'storefrontExactSkuVariantIds':exactVariants,'storefrontTitle':storefront['title'],'sku':entry['sku'],'knowledgeSchema':'Draft2020-12+FormatChecker passed','catalogSchema':'passed','knowledgeSha256':sha(ROOT/'web/platform/knowledge'/str(id+'.json')),'rawHttpSourceReferences':len(sourceRows),'publicArchiveChains':'passed','nestedSourceReferences':'passed','updatedAt':knowledge['updatedAt'],'planSha256':sha(folder/'model-plan.json')}
  if a.final:
   model=json.load(open(folder/'model.json'));modelSha=sha(folder/'model.json');assert sha(ROOT/plan['reproducer']['file'])==plan['reproducer']['sha256'];assert sha(ROOT/plan['prepare']['file'])==plan['prepare']['sha256']
   for file,expected in model['artifacts'].items():assert sha(folder/file)==expected
   evidence=ROOT/'docs/platform/evidence'/id
   for name in ['assembly-check.json','surface-support.json']:
    receipt=json.load(open(evidence/name));assert receipt['modelSha256']==modelSha;assert receipt['planSha256']==record['planSha256']
   offline=json.load(open(evidence/'offline-reproduction.json'));rows={r['file']:r for r in offline['files']};assert set(rows)==set(model['artifacts'])|{'model.json'}
   for file,r in rows.items():assert sha(folder/file)==r['sha256']
   allTexels=json.load(open(ROOT/'docs/platform/evidence/accessory-batch56-source-stage/final-all-texel-support.json'));texelRecord=next(t for t in allTexels['records']if t['id']==id);assert texelRecord['modelSha256']==modelSha and texelRecord['geometrySha256']==model['artifacts']['geometry.bin']and texelRecord['planSha256']==record['planSha256']
   for label in texelRecord['labels']:assert label['unsupportedNonzeroCenters']==0 and label['unsupportedClampedTexelCorners']==0 and label['maxPlanarOutsideMm']==0 and label['maxTexelCornerOutsideMm']==0,(id,label['label'])
   cpu=json.load(open(evidence/'cpu-review.json'));assert cpu['modelSha256']==modelSha
   for row in cpu['curated']:assert sha(evidence/row['file'])==row['sha256']
   record.update(modelSha256=modelSha,geometrySha256=model['artifacts']['geometry.bin'],declaredAssets=len(model['artifacts']),offlineFiles=len(rows),CPU='current final model/actualThree scene and curated image hashes bound',status='source-backed visual-only geometry validated; no guest/browser/hardware acceptance')
  records.append(record)
 report={'schemaVersion':'1','checkedAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'phase':'final'if a.final else'knowledge-source','records':records,'rawHttpReferences':sum(r['rawHttpSourceReferences']for r in records),'uniqueUrlSha256':len(unique),'versions':{p:importlib.metadata.version(p)for p in ['numpy','opencv-python-headless','Pillow','trimesh','shapely','jsonschema','cadquery','cadquery-ocp']}}
 if a.write:a.write.parent.mkdir(parents=True,exist_ok=True);a.write.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
