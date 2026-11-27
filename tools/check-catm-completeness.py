#!/usr/bin/env python3
"""Check functional antenna gap, shared generator identity and unchanged visuals.

Actual Three CPU exports and frozen image/retention records remain historical.
Portable CPU comparison uses source texture basenames at every nesting level
plus separately verified file bytes. Material maps embed copies of texture
records inside variants and expanded poses; they also need normalization.
"""
import argparse,copy,hashlib,json,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def canonical(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def portable(d,keys):
 r=copy.deepcopy({k:d[k]for k in keys})
 def normalize(value):
  if isinstance(value,dict):
   for key,item in value.items():
    if key=='sourceFile':
     assert isinstance(item,str),'Texture sourceFile must be a path string'
     value[key]=Path(item).name
    else:normalize(item)
  elif isinstance(value,list):
   for item in value:normalize(item)
 normalize(r)
 return r
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--entries',type=Path,required=True);p.add_argument('--prior-commit',required=True);p.add_argument('--before-export',type=Path,required=True);p.add_argument('--after-export',type=Path,required=True);p.add_argument('--rebuilt',type=Path,required=True);p.add_argument('--prior-binding',type=Path,required=True);p.add_argument('--output',type=Path,required=True);o=p.parse_args();es=json.load(open(o.entries));prior=json.load(open(o.prior_binding));rows=[];keys=['geometry','variants','textures','expanded','boundsMm'];prior_json=lambda path:json.loads(subprocess.check_output(['git','show',o.prior_commit+':'+str(path.relative_to(ROOT))],cwd=ROOT))
 for e in es:
  id=e['id'];d=ROOT/'web/platform/assets'/id;model=json.load(open(d/'model.json'));plan=json.load(open(d/'model-plan.json'));old=prior_json(d/'model.json');oldplan=prior_json(d/'model-plan.json');before=json.load(open(o.before_export/str(id+'.json')));after=json.load(open(o.after_export/str(id+'.json')));previous=next(r for r in prior['results']if r['id']==id);assert before['modelSha256']==previous['currentModelSha256'];assert after['modelSha256']==sha(d/'model.json');assert canonical({k:before[k]for k in keys})==previous['actualThreeCpuInputSha256'];h=canonical(portable(before,keys));assert h==canonical(portable(after,keys));unchanged=[]
  for a in before['assets']:
   if a['file']=='model-plan.json':continue
   assert sha(d/a['file'])==a['sha256'],(id,a['file']);unchanged.append(a)
  for code in plan['rebuildCode']:assert sha(ROOT/code['file'])==code['sha256']
  if e['sku']!='U128':
   expected=copy.deepcopy(oldplan);expected['rebuildCode']=plan['rebuildCode'];assert expected==plan,'Non-CatM plan changed beyond generator identity';assert {k:v for k,v in old.items()if k!='artifacts'}=={k:v for k,v in model.items()if k!='artifacts'},'Non-CatM runtime/semantic metadata changed'
  else:
   assert e['summary'].startswith('主体有限预览，随附功能天线未建模');assert e['limitations'][0]==e['visual']['limitations'][0]==plan['limitations'][0]==model['limitations'][0];assert'functional'in e['limitations'][0]and'not a consumable'in e['limitations'][0];c=model['completeness'];assert c==plan['modelCompleteness']==e['model']['completeness']==e['visual']['completeness'];assert c['status']=='partial'and c['fullIncludedProductModeled']is False;antenna=next(r for r in model['omittedComponents']if r.get('id')=='external-sma-cellular-antenna');assert antenna['kind']=='functional-component'and antenna['excludedAsConsumable']is False;assert antenna==plan['omittedFunctionalComponents'][0];k=json.load(open(ROOT/'web/platform/knowledge'/str(id+'.json')));oldk=prior_json(ROOT/'web/platform/knowledge'/str(id+'.json'));assert next(r for r in oldk['unknowns']if r['id']=='external-antenna-geometry')==next(r for r in k['unknowns']if r['id']=='external-antenna-geometry');assert k['summary']==e['summary'];assert k['collectionNotes'][0]==e['limitations'][0]
  files={p.name:sha(p)for p in d.iterdir()if p.is_file()};rebuilt=o.rebuilt/id;other={p.name:sha(p)for p in rebuilt.iterdir()if p.is_file()};assert files==other,(id,'All-output offline mismatch');rows.append(dict(id=id,semanticChange='Functional antenna gap exposed in first summary/limitation, explicit completeness/omitted resource; no new geometry.'if e['sku']=='U128'else'Generator SHA and dependent plan/artifact/verification hash chain only; semantic/runtime fields unchanged.',priorModelSha256=before['modelSha256'],currentModelSha256=after['modelSha256'],portableActualCpuInputSha256=h,cpuInputIdentity='passed geometry/UV/world matrices/material variants/textures/expanded/bounds',priorRetentionCpuInputSha256=previous['actualThreeCpuInputSha256'],historicalCpuChain='Before model and actual raw CPU input hash exactly match prior document-retention binding, which binds original CPU receipt/images.',allPublicOutputFiles=files,allPublicOutputCount=len(files),verificationIncluded=True,unchangedRenderAssets=unchanged))
 for a in prior['retainedCuratedImages']:assert sha(o.prior_binding.parent/a['file'])==a['sha256']
 result=dict(schemaVersion='1',method=__doc__,priorCommit=o.prior_commit,priorRetentionBindingSha256=sha(o.prior_binding),originalCpuReviewSha256=prior['priorCpuReviewSha256'],historicalCpuViewCount=prior['historicalCpuViewCount'],retainedCuratedImages=prior['retainedCuratedImages'],allPublicOutputFileCount=sum(r['allPublicOutputCount']for r in rows),models=rows,noNewRender='No Blender rerender, missing original PNG rehash, browser/GPU/guest or physical-fit acceptance.');o.output.parent.mkdir(parents=True,exist_ok=True);o.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('Five actual CPU input identities;',result['allPublicOutputFileCount'],'all-file offline outputs; CatM functional gap explicit, four SHA-only updates.')
if __name__=='__main__':main()
