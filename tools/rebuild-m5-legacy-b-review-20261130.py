#!/usr/bin/env python3
"""Rebuild two narrow legacy visual overlays from frozen own inputs, offline."""
import argparse,copy,hashlib,json,pathlib,re,shutil
from PIL import Image
R=pathlib.Path(__file__).resolve().parents[1]
sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def build(id,out):
 assert id in ['m5stack-gps-u032-v11','m5stack-unit-dlight-u136']
 source=R/'web/platform/assets'/id;recipe=json.loads((source/'legacy-b-recipe.json').read_text());assert recipe['id']==id
 out.mkdir(parents=True,exist_ok=True);assert not list(out.iterdir()),'Use a fresh empty output'
 for file,h in recipe['immutableInputs'].items():
  assert re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]*',file)and re.fullmatch(r'[a-f0-9]{64}',h),'Local basename/hash inputs only'
  assert sha(source/file)==h,file;shutil.copyfile(source/file,out/file)
 shutil.copyfile(source/'legacy-b-recipe.json',out/'legacy-b-recipe.json')
 m=json.loads((source/'legacy-b-baseline-model.json').read_text());assert m['parts']==recipe['preservedParts'];assert sha(out/'geometry.bin')==recipe['geometrySha256']
 assert m.get('connectors')==recipe['preservedConnectors'];assert m.get('connectorAnchors')==recipe['preservedConnectorAnchors']
 for part in m.get('derivedParts',[]):
  if part['id'] in recipe.get('derivedOverrides',{}):
   override=recipe['derivedOverrides'][part['id']]
   for key,value in override.items():
    if key=='geometry':part.setdefault('geometry',{}).update(copy.deepcopy(value))
    else:part[key]=copy.deepcopy(value)
 m.setdefault('derivedParts',[]).extend(copy.deepcopy(recipe.get('additionalDerivedParts',[])))
 m.setdefault('presentation',{}).update(copy.deepcopy(recipe['presentation']))
 if recipe.get('generatedFloorTexture'):
  p=recipe['generatedFloorTexture'];im=Image.open(source/p['sourceFile']).convert('RGBA');im.crop(p['cropXYXY']).save(out/p['file'],lossless=True)
 m['provenance']['sources'].extend(copy.deepcopy(recipe['newSources']))
 factory='web/platform/gps-model.js'if id=='m5stack-gps-u032-v11'else'web/platform/manufacturer-model.js'
 review=dict(recipe='legacy-b-recipe.json',recipeSha256=sha(source/'legacy-b-recipe.json'),producer='tools/rebuild-m5-legacy-b-review-20261130.py',producerSha256=sha(__file__),factoryFile=factory,factorySha256=sha(R/factory),originalModelSha256=sha(source/'legacy-b-baseline-model.json'),nativeAndGeneratedBufferSha256=recipe['geometrySha256'],nativeBufferUnchanged=True,scope='Own-source visible exterior overlay and temporary inspection arrangement. Existing connector/routing/guest model preserved. No new guest, manufacturing-fit, physical-pin1 or browserGPU acceptance.')
 m['provenance']['legacyVisualReview']=review
 if (source/'legacy-b-baseline-plan.json').exists():
  plan=json.loads((source/'legacy-b-baseline-plan.json').read_text())
  plan.setdefault('presentation',{}).update(copy.deepcopy(recipe['presentation']))
  for part in plan.get('derivedParts',[]):
   for key,value in recipe.get('derivedOverrides',{}).get(part['id'],{}).items():
    if key=='geometry':part.setdefault('geometry',{}).update(copy.deepcopy(value))
    else:part[key]=copy.deepcopy(value)
  plan.setdefault('derivedParts',[]).extend(copy.deepcopy(recipe.get('additionalDerivedParts',[])));plan['legacyVisualReview']=review;write(out/'model-plan.json',plan)
 replacements=recipe.get('limitationReplacements',{})
 m['limitations']=[replacements.get(x,x)for x in m['limitations']]+recipe['additionalLimitations']
 m['artifacts']={p.name:sha(p)for p in sorted(out.iterdir())if p.is_file()and p.name!='model.json'}
 write(out/'model.json',m)
 k=json.loads((source/'legacy-b-baseline-knowledge.json').read_text());k['sources'].extend(copy.deepcopy(recipe['newSources']));k['facts'].extend(copy.deepcopy(recipe['newFacts']));k['updatedAt']=recipe['updatedAt'];k['collectionNotes']=[replacements.get(x,x)for x in k['collectionNotes']]+recipe['additionalLimitations']
 for unknown in k['unknowns']:
  unknown.update(copy.deepcopy(recipe.get('unknownMetadataOverrides',{}).get(unknown['id'],{})))
 return k
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('id');p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--knowledge-output',type=pathlib.Path);a=p.parse_args();k=build(a.id,a.output)
 if a.knowledge_output:a.knowledge_output.parent.mkdir(parents=True,exist_ok=True);write(a.knowledge_output,k)
 print(json.dumps(dict(id=a.id,modelSha256=sha(a.output/'model.json'),geometrySha256=sha(a.output/'geometry.bin'))))
