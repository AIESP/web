#!/usr/bin/env python3
"""Replay exact producer bytes and cross-check actual geometry transport/UI evidence."""
import argparse,copy,hashlib,json,subprocess,sys,tempfile
from pathlib import Path
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--prepared-sources',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);ap.add_argument('--fixed-core',type=Path,required=True);a=ap.parse_args();e=a.proposal;mid='waveshare-esp32-c6-lcd-0-85';files=['source-measurement.json','source-checks.json','asset-change-plan.json','catalog-change-plan.json','before-products.json','before/'+mid+'.json','payload/web/platform/assets/'+mid+'/model.json','payload/web/platform/assets/'+mid+'/model-plan.json'];producer=Path(__file__).with_name('propose-waveshare-c6lcd085-tf-window-20261202.py')
 with tempfile.TemporaryDirectory(prefix='c6lcd085-replay-')as d:
  subprocess.run([sys.executable,str(producer),'--source-root',str(a.source_root),'--prepared-sources',str(a.prepared_sources),'--output',d],check=True,capture_output=True);rows=[]
  for name in files:assert(e/name).read_bytes()==(Path(d)/name).read_bytes(),name;rows.append({'path':name,'sha256':sha(e/name),'bytes':(e/name).stat().st_size})
 model=json.loads((e/'payload/web/platform/assets'/mid/'model.json').read_text());before=json.loads((e/'before'/(mid+'.json')).read_text());assert model['parts']==before['parts']and model['presentation']==before['presentation'];b=json.loads((e/'browser-checks.json').read_text());w=json.loads((e/'workbench-checks.json').read_text());assert{r['id']for r in b['results']}=={mid,mid+'-en'};binary=a.source_root/'web/platform/assets'/mid/model['binary'];assert sha(binary)==model['artifacts'][model['binary']];moduleRows=[]
 for r in b['results']:
  assert r['actualModelSha256']==sha(e/'payload/web/platform/assets'/mid/'model.json');assert r['actualGeometrySha256']==sha(binary);assert '?sha256='+sha(binary)in r['actualGeometryQueryURL'];assert len(r['before']['blockedCaseAccessSamples'])==9 and all(x['firstHit']=='case-wall'for x in r['before']['blockedCaseAccessSamples']);assert len(r['clearFullNormals'])==15 and all(x['firstOpaque']is None and x['rayLengthMm']==100 for x in r['clearFullNormals']);assert all(not c['clear']or all(p['inFrame']and p['firstOpaque']is None for p in c['samples'])for c in r['finite'])
 for r in w['results']:
  assert r['actualModelSha256']==sha(e/'payload/web/platform/assets'/mid/'model.json')and r['hostPortsBeforeAfterExact']and r['originalInterfacesRuntimeExact']and r['selection']['connectionChoiceCount']==0
  for m in r['actualLoadedModuleHttpHashes']:
   assert sha(a.fixed_core/m['path'])==m['sha256'],m;moduleRows.append({'id':r['id'],**m})
 catalog=json.loads((a.source_root/'web/platform/catalog/products.json').read_text());original=copy.deepcopy(catalog);plan=json.loads((e/'catalog-change-plan.json').read_text())
 for op in plan['operations']:
  parts=op['path'].strip('/').split('/');parent=catalog
  for p in parts[:-1]:parent=parent[int(p)]if isinstance(parent,list)else parent[p]
  key=parts[-1]
  if op['op']=='test':assert(parent[int(key)]if isinstance(parent,list)else parent[key])==op['value']
  elif key=='-':parent.append(copy.deepcopy(op['value']))
  else:assert key not in parent;parent[key]=copy.deepcopy(op['value'])
 for old,new in zip(original['items'],catalog['items']):
  if old['id']not in[mid,mid+'-en']:assert old==new;continue
  assert{key:value for key,value in new.items()if key not in['sources','displayPorts']}=={key:value for key,value in old.items()if key!='sources'};assert new['sources'][:len(old['sources'])]==old['sources'];ids={s['id']for s in new['sources']};assert all(set(p['sourceIds'])<=ids for p in new['displayPorts'])
 result={'replayedFiles':rows,'actualQueryBodyMatchesStoredBinary':True,'actualUiFinalModelMatchesReplay':True,'allLoadedCommonJsMatchesFixed8107':True,'actualLoadedModuleRecords':moduleRows,'catalogOnlyReadonlyObservationAndOldPhotoBindings':True,'allOriginalInterfacesRuntimeControlsAndOtherProductsExact':True,'sourceCaseOpeningNotInternalTfSocket':True,'wholeProductAccepted':False};(e/'replay-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'replayedFiles':len(rows),'loadedModuleRecords':len(moduleRows),'products':2,'errors':0}))
if __name__=='__main__':main()
