#!/usr/bin/env python3
"""Prove complete actual render payload equality across a source-retention-only edit.

An existing render is not labeled a fresh rerender. A portable frozen payload
contains all meshes/UV/normals/materials/world variants/expanded poses/bounds and
used texture identities. Unused reference-photo inventory is outside rendering.
"""
import argparse,copy,gzip,hashlib,json,pathlib
R=pathlib.Path(__file__).resolve().parents[1]
sha=lambda b:hashlib.sha256(b).hexdigest()
enc=lambda v:(json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
read=lambda p:json.loads(p.read_bytes())
p=argparse.ArgumentParser();p.add_argument('id');p.add_argument('--current-scenes',required=True,type=pathlib.Path);p.add_argument('--prior-scenes',type=pathlib.Path);p.add_argument('--prior-cpu',type=pathlib.Path);p.add_argument('--renders',type=pathlib.Path);p.add_argument('--verify-only',action='store_true');a=p.parse_args();A=R/'web/platform/assets'/a.id;D=R/'docs/platform/evidence'/a.id/'functional-five';scene=read(a.current_scenes/(a.id+'.json'));m=read(A/'model.json');assert scene['modelSha256']==sha((A/'model.json').read_bytes())
keys=['schemaVersion','id','unit','geometry','variants','textures','expanded','boundsMm']
def payload(scene):
 out={k:copy.deepcopy(scene[k])for k in keys}
 for t in out['textures']:
  if 'sourceFile'in t:
   f=pathlib.Path(t['sourceFile']);b=f.read_bytes();t['sourceFile']=f.name;t['sourceFileSha256']=sha(b);t['sourceFileBytes']=len(b)
 return out
current=payload(scene);canonical=enc(current);frozen=D/'frozen-render-payload.json.gz'
if a.verify_only:
 assert gzip.decompress(frozen.read_bytes())==canonical
 print(a.id,'complete actual frozen render payload matches');raise SystemExit(0)
assert a.prior_scenes and a.prior_cpu and a.renders
preparedTextures=[]
for f in sorted((a.current_scenes/'textures').glob('*.png')):
 b=f.read_bytes();assert b==(a.prior_scenes/'textures'/f.name).read_bytes();preparedTextures.append({'file':f.name,'sha256':sha(b),'bytes':len(b)})
assert len(preparedTextures)==7
prior=read(a.prior_scenes/(a.id+'.json'));old=payload(prior);assert old==current,'A rendering input changed; rerender is required'
assert all(t.get('sourceFile')!='reference-package-photo.jpg'for t in current['textures'])
oldAssets={x['file']:x for x in prior['assets']};newAssets={x['file']:x for x in scene['assets']};assert set(oldAssets)-set(newAssets)=={'reference-package-photo.jpg'}and not(set(newAssets)-set(oldAssets));assert all(oldAssets[k]==v for k,v in newAssets.items())
assert [x for x in prior['referencePhotos']if x['sourceId']!='package-photo']==scene['referencePhotos']
allowed={'modelSha256','referencePhotos','assets'};assert {k for k in scene if scene[k]!=prior[k]}<=allowed
cpu=read(a.prior_cpu);assert cpu['modelSha256']==prior['modelSha256'];assert len(cpu['renderPngs'])==15
for row in cpu['renderPngs']:
 b=(a.renders/row['file']).read_bytes();assert len(b)==row['bytes']and sha(b)==row['sha256']
assert sha((D/'source-cpu-contact.jpg').read_bytes())==cpu['contactSha256']
frozen.write_bytes(gzip.compress(canonical,mtime=0))
record={'schemaVersion':'1','id':a.id,'method':'Full deep comparison of actual exported Three scene render payload, all geometry/UV/normals, every material/world appearance variant, expanded pose, bounds and every prepared/used texture. No mesh filtering, old-current diff of geometry, or generic-name proxy.','producerSha256':sha(pathlib.Path(__file__).read_bytes()),'renderedModelSha256':prior['modelSha256'],'currentModelSha256':scene['modelSha256'],'priorExportSceneSha256':sha((a.prior_scenes/(a.id+'.json')).read_bytes()),'currentExportSceneSha256':sha((a.current_scenes/(a.id+'.json')).read_bytes()),'completeRenderPayloadSha256':sha(canonical),'frozenPayloadArchiveSha256':sha(frozen.read_bytes()),'frozenPayloadArchive':frozen.name,'sections':{k:sha(enc(current[k]))for k in keys},'preparedTexturePngsUnchanged':preparedTextures,'usedTextureCount':len(current['textures']),'geometryMeshes':len(current['geometry']),'omittedUnusedSourceFile':'reference-package-photo.jpg','allOtherAssetIdentitiesEqual':True,'allowedNonRenderingDifferences':sorted(allowed),'priorCpuReceiptSha256':sha(a.prior_cpu.read_bytes()),'existingCpuPngsReverified':15,'newRenders':0,'contactSha256Unchanged':cpu['contactSha256'],'limitations':['No new geometry/UV/material/texture/world payload; existing15CPU renders apply by exact whole-payload equality.','Original renderer receipt retains its actual rendered model SHA; current metadata is not falsely described as rerendered.','Source retention only; no GPU, electrical/pin1/mating/new guest certification.']}
(D/'render-metadata-equivalence.json').write_bytes(enc(record))
cpu['renderedModelSha256']=prior['modelSha256'];cpu['modelSha256']=scene['modelSha256'];cpu['exportSceneSha256']=record['currentExportSceneSha256'];cpu['exportReceipt']=read(a.current_scenes/'export-receipt.json');cpu['sourcePhotos']=[x for x in cpu['sourcePhotos']if x['sourceId']!='package-photo'];cpu['metadataEquivalenceBinding']='render-metadata-equivalence.json';cpu['limitations'][0]='Existing15CPU frames were rendered for model '+prior['modelSha256']+'; current metadata binds them by complete actual render-payload equality. No rerender was performed for this unused source-retention change.';(D/'cpu-review.json').write_bytes(enc(cpu));print(a.id,'15 original CPU PNGs retained; full payload byte-identical',sha(canonical))
