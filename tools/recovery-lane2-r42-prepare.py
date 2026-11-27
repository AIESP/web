#!/usr/bin/env python3
"""Build public, independently hashed source packets from NEW private requests.

Requires an explicit fresh source-review JSON. Historical parameter blueprints
do not authorize current source identity, pose, measurements or crop validity.
The resulting assets contain target text excerpts, not entire shop/doc HTML.
"""
import argparse,hashlib,json,shutil
from pathlib import Path
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1];PACKET=ROOT/'docs/platform/research/accessory-recovery-lane2-r42'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--private',type=Path,required=True);p.add_argument('--review',type=Path,required=True);p.add_argument('--output-assets',type=Path,required=True);a=p.parse_args();reviews=json.load(open(a.review));specs=json.load(open(PACKET/'parameters.json'))
 for recipe in specs['products']:
  sku=recipe['sku'];review=reviews[sku]
  for key in ['exactSkuConfirmed','galleryIndicesInspected','cadSearchCompleted','freshMeasurementsCompleted']:assert review[key]is True,(sku,key)
  assert review.get('cadSearchEvidence')and review.get('photoSizesPx'),sku+' lacks current evidence/size guard'
  recipe.update(review.get('recipeOverrides',{}));recipe['sourceStatus']='Fresh exactSKU source reviewed; current geometry/CPU acceptance remains separate.'
  if sku=='M148':recipe['sourcePrivacy'].update(actualRawBytesLost=False,lastMasksWereInspected=True,currentScope='New source request/raw bytes kept privately; only independent masked derivative is public. Historical originals lost at coldrestart are not reused.')
  private=a.private/sku;sources=json.load(open(private/'all-sources.json'));sources=[s for s in sources if s['status']=='fetched'];guide=json.load(open(PACKET/'mbus-guide-original-acquisition.json'));assert sha(a.private/'mbus'/guide['archiveName'])==guide['sha256'];sources.append(guide);out=a.output_assets/recipe['id'];out.mkdir(parents=True,exist_ok=True);retained=[];derivatives=[]
  for s in sources:
   original=(a.private/'mbus'if s['id']=='mbus-guide'else private)/s['archiveName'];assert sha(original)==s['sha256']and original.stat().st_size==s['bytes'],(sku,s['id'])
   if s['id']=='docs':
    article=json.load(open(private/'article.json'));excerpt=out/'docs-excerpt.json';write(excerpt,dict(schemaVersion='1',kind='product-body-excerpt',originalAcquisition=s,title=article['title'],text=review['publicProductText'],tables=review.get('publicTables',[]),derivation='Only necessary exactSKU product text/facts, no page footer/contact/social scripts. Original HTTP bytes/receipt retained privately. Not an original HTTP response.'))
    derivatives.append(dict(id='docs-excerpt',file=excerpt.name,sha256=sha(excerpt),originalSourceId='docs',originalSha256=s['sha256']));retained.append(dict(id='docs-excerpt',file=excerpt.name,sha256=sha(excerpt)));continue
   if not(s['id']=='mbus-guide'or s['id']in review.get('retainPhotoIds',[])or s['id']in review.get('retainSourceIds',[])):continue
   name='reference-'+s['archiveName']if s['id'].startswith('photo-')else s['archiveName'];dst=out/name
   if s['id'].startswith('photo-'):
    image=Image.open(original);assert list(image.size)==review['photoSizesPx'][s['id']],(sku,s['id'],'source changed; inspect rather than stretch crops')
   if sku=='M148'and s['id']=='photo-8':
    image=Image.open(original).convert('RGB');draw=ImageDraw.Draw(image)
    for mask in recipe['sourcePrivacy']['masks']:draw.rectangle(mask['rect'],fill=mask['fill'])
    dst=dst.with_suffix('.webp');image.save(dst,lossless=True);derivatives.append(dict(id='photo-8-public-redaction',file=dst.name,sha256=sha(dst),originalSourceId=s['id'],originalSha256=s['sha256'],originalPixels=list(image.size),masks=recipe['sourcePrivacy']['masks'],scope='Only sample unique identifiers redacted. Preserve RAK/model/certification and actual white paper outline. Source image is not this simulator/device identity. Raw image/receipt private.'))
   else:shutil.copyfile(original,dst)
   retained.append(dict(id=s['id'],file=dst.name,sha256=sha(dst)))
  assert recipe['printReferenceHeads']is not None,(sku,'fresh board calibration required')
  generated=[ROOT/'tools/recovery-lane2-r42-builder.py',ROOT/'tools/accessory-model-lane2-common.py',ROOT/'tools/recovery-lane2-r42-prepare.py',ROOT/'tools/recovery-lane2-r42-measure.py',ROOT/'tools/recovery-lane2-r42-review.py',ROOT/'tools/recovery-lane2-r42-mbus-measure.py',PACKET/'parameters.json']
  limitations=['仅外观适配；没有客体行为、固件或实机验证。','局部逐脚pin1、键槽、插深和插合未知，禁止显示已连接线缆。','主板仅照片有界的partial UNKNOWN载板；真实轮廓/层叠/隐藏元件和装配深度未知。','尺寸和照片拟合不代表1:1制造精度；材质/色彩/光学为展示近似。']
  if recipe.get('functionalGaps'):limitations.insert(0,'主体有限预览，随附功能件未建模：'+', '.join(x['id']for x in recipe['functionalGaps']))
  plan=dict(schemaVersion='1',id=recipe['id'],sku=sku,sourceProposal=recipe['sourceProposal'],status='fresh-reviewed-source-approximation',sourceTransform=specs['shared']['sourceTransform'],nativeComponents=[],sourceDimensionsMm=recipe['previewMm'],recipe=recipe,sharedRecipe=specs['shared'],freshMeasurement=review.get('measurements',{}),sourceReview=review,retainedSources=retained,sourceDerivatives=derivatives,generators=[dict(file=str(g.relative_to(ROOT)),sha256=sha(g))for g in generated],provenance=dict(sources=sources,manufacturerCadAudit=review['cadSearchEvidence'],license='Manufacturer source images/documents remain copyright their respective owners; no additional redistribution license verified. Procedural approximation code follows project license; no license transfer to source photography.',sourceScope='NEW acquisitions and derivatives. Historical hashes are not verification.'),interfaceReview=dict(photos=recipe['photos'],allowConnections=False,localPin1='unknown',mating='unknown',electrical=recipe.get('electric',{})),limitations=limitations,modelCompleteness=dict(status='partial',fullIncludedProductModeled=False,reason='Photo/dimension exterior approximation with explicit UNKNOWN internals and item-specific functional gaps.',functionalGaps=recipe.get('functionalGaps',[])))
  write(out/'model-plan.json',plan);print(sku,': prepared',len(retained),'public source artifacts; raw originals stay private')
if __name__=='__main__':main()
