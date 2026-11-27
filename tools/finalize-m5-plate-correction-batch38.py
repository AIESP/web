#!/usr/bin/env python3
"""Bind corrected model identities and retain the original negative evidence."""
import hashlib,json,pathlib,subprocess
R=pathlib.Path(__file__).resolve().parents[1];BASE='910ac80621a9e166c30ff59c5fbef7edd265024d';E=R/'docs/platform/evidence/m5-accessory-batch38'
sha=lambda b:hashlib.sha256(b).hexdigest()
def old(path):return subprocess.check_output(['git','show',BASE+':'+path],cwd=R)
def load(path):return json.loads(path.read_text())
def write(path,v):path.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
ids=['m5stack-unit-ncir2-u150','m5stack-unit-lorawan-eu868-u184','m5stack-unit-glass-u158','m5stack-unit-bldc-driver-u181','m5stack-unit-rollercan-lite-u188'];final={};identity=[]
for id in ids:
 path='web/platform/assets/'+id+'/';base=R/path;before=json.loads(old(path+'model.json'));after=load(base/'model.json');final[id]=sha((base/'model.json').read_bytes());changed=[]
 for f,h in before['artifacts'].items():
  if after['artifacts'][f]!=h:changed.append(f)
 assert changed==(['geometry.bin']if id in ['m5stack-unit-glass-u158','m5stack-unit-rollercan-lite-u188']else[]),(id,changed)
 assert old(path+'model-plan.json')==(base/'model-plan.json').read_bytes()
 if not changed:assert before==after,'Only artifact-key order may differ in unaffected models'
 row={'id':id,'baselineModelSha256':sha(old(path+'model.json')),'modelSha256':final[id],'geometrySha256':after['artifacts']['geometry.bin'],'changedArtifactFiles':changed,'unchangedSourcePlanSha256':sha((base/'model-plan.json').read_bytes()),'sourceAndTextureHashes':'unchanged','identityChange':'four private plate sidewall orientation corrections plus sorted artifact manifest'if changed else'sorted artifact manifest only; complete model semantic equality'};identity.append(row)
 audit=R/'docs/platform/evidence'/id/'source-audit.json';a=load(audit);a['simulatorCorrection']={'baselineCommit':BASE,'modelSha256':final[id],'rebuildToolSha256':sha((R/'tools/rebuild-m5-accessory-batch38.py').read_bytes()),'officialSourcesAndPlan':'unchanged','geometryChange':row['identityChange'],'scope':'Simulator artifact identity; not an official hardware support claim.'};write(audit,a)
 for name in ['verification.json','assembly-check.json','cavity-check.json','cpu-review.json']:
  receipt=load(R/'docs/platform/evidence'/id/name);assert receipt['modelSha256']==final[id],(id,name,'stale')
 assert load(E/'offline-rebuild.json')['rebuildToolSha256']==sha((R/'tools/rebuild-m5-accessory-batch38.py').read_bytes())
baseline={'schemaVersion':'1','baselineCommit':BASE,'baselineBuilderSha256':sha(old('tools/rebuild-m5-accessory-batch38.py')),'baselineOfflineReceipt':json.loads(old('docs/platform/evidence/m5-accessory-batch38/offline-rebuild.json')),'baselineVisualReview':json.loads(old('docs/platform/evidence/m5-accessory-batch38/visual-review.json')),'manifestOrderNegativeResult':{'id':'m5stack-unit-ncir2-u150','observation':'Original unsorted directory iteration emitted semantically identical model.json with a different artifacts key order in a new empty output. Consequently the original blanket byte-identical receipt was not directory-history independent.','originalArtifactOrder':list(json.loads(old('web/platform/assets/m5stack-unit-ncir2-u150/model.json'))['artifacts']),'newEmptyOutputArtifactOrderBeforeFix':['geometry.bin','back-paper.webp','front-ncir2-paper.webp','PHOTO-RIGHTS.txt','protocol-0.pdf','internal-fw-LICENSE.txt','internal-fw-README.md','internal-fw-tree.json','chip-datasheet-1.pdf','chip-datasheet-0.pdf','dimension-image-0.png','schematic-image-1.png','schematic-image-0.png','schematic-pdf-0.pdf','LICENSE-M5Stack.txt','source.stl','reference-oblique-photo.jpg','reference-side-photo.jpg','reference-back-photo.jpg','reference-front-photo.jpg'],'semanticModelEquality':True,'geometryAndSourceTextureEquality':True,'fix':'Sort artifact manifest by filename, then rerun all five complete empty-output byte comparisons.'},'currentIdentityChecks':identity};write(E/'baseline-910ac806-correction-history.json',baseline)
for name in ['negative-findings.json','visual-review.json']:
 path=E/name;d=json.loads(old('docs/platform/evidence/m5-accessory-batch38/'+name));d['baselineCommit']=BASE;d['baselineFinalModels']=d['finalModels'];d['finalModels']=final
 if name=='negative-findings.json':d['findings'].extend([{'id':'private-plate-inward-sidewalls','baselineCommit':BASE,'observation':'Clockwise outer loops and CCW hole loops were not normalized. Unwelded fix_normals produced inward walls: FrontSide baseline only6/23 boundary rays pass; all4 analysis-welded solids inconsistent.','fix':'Normalize exterior CCW and holes CW, omit unwelded fix_normals. New4 solids are watertight/winding-consistent with positive volume matching source polygon area times depth, and23/23 real FrontSide boundary rays pass.'},{'id':'unsorted-artifact-manifest','observation':baseline['manifestOrderNegativeResult']['observation'],'fix':baseline['manifestOrderNegativeResult']['fix']}])
 else:d['reviewed']='All38 final640px CPUviews regenerated and reviewed against current sorted-manifest model identities; unchanged original official photos retained. Four generated solids additionally pass volume/topology and real FrontSide boundary checks. This supersedes the original unqualified boundary review, whose negative revision remains retained.'
 write(path,d)
p=R/'docs/platform/m5-accessory-batch38-20261126.md';s=p.read_text()
for row in identity:s=s.replace(row['baselineModelSha256'],row['modelSha256'])
marker='## Verification\n';section='''## Independent plate and deterministic-manifest correction

The retained baseline commit `910ac80621a9e166c30ff59c5fbef7edd265024d` contains an actual geometry defect in the private offline `shape==plate` extrusion. Its side walls followed input ring winding, and `fix_normals` on separate unwelded faces did not establish solid orientation. Three Glass plates (rear/front cover and OLED mask) and the Roller motor front cap were affected. Exterior loops now run CCW, hole loops CW; top/bottom faces retain their independent +Z/−Z orientation. Native CAD, all non-plate triangles, source plans, retained inputs and textures are byte-identical. No shared renderer was changed.

All four exported float32 solids, welded only for analysis to six decimal mm, are watertight and winding-consistent. Signed volumes are positive and match independently calculated polygon area times depth. Actual `FrontSide` Three boundary rays test known outside faces and every interior hole: baseline Glass 4/16 and Roller 2/7; corrected 16/16 and 7/7. Old failure measurements, original offline receipt and prior review identities remain in `baseline-910ac806-correction-history.json`, `plate-solids-check.json` and `plate-frontside-check.json`.

A new empty-output check also exposed directory-history-dependent artifact-key order in the original unsorted manifest. The manifest is now sorted by filename; all five model identities were refreshed. The other three model objects are semantically identical and have unchanged complete geometry/source/texture bytes. All five complete empty-output rebuilds now match filename sets and every byte. Full assembly/cavity checks and all 38 CPU views were regenerated against the final identities, rather than leaving inherited current-looking hashes. The private branch is absent from every one of the 25 packet13/18/23/28/33 plans and builders; their shared Three-derived plates are a separate implementation. This is a scoped impact audit, not certification of unrelated geometry.

Additional repeatable checks:

```sh
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/check-m5-plate-solids-batch38.py
node tools/verify-m5-plate-frontside-batch38.mjs
PYTHONPATH=<cv2-and-shapely-install> taskset -c 1-8 python tools/verify-m5-offline-correction-batch38.py
python tools/finalize-m5-plate-correction-batch38.py
```

'''
if '## Independent plate and deterministic-manifest correction'not in s:s=s.replace(marker,section+marker)
p.write_text(s)
print(json.dumps(identity,indent=2))
