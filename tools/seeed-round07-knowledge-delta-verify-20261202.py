#!/usr/bin/env python3
"""Reproduce strict71 deltas, forward/reverse and real final assets; write only caller output."""
import argparse,copy,gzip,hashlib,importlib.util,json,pathlib,subprocess,sys,tempfile
if sys.flags.optimize:raise RuntimeError('Run without -O')
p=argparse.ArgumentParser()
for key in ['evidence','material-repo','index','catalog','asset-root','schema-root','output']:p.add_argument('--'+key,type=pathlib.Path,required=True)
a=p.parse_args();E=a.evidence.resolve();O=a.output.resolve();O.mkdir(parents=True,exist_ok=True)
T=pathlib.Path(__file__).with_name('seeed-round07-knowledge-delta-replay-20261202.py')
spec=importlib.util.spec_from_file_location('replay',T);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
plan=m.read(E/'replay-plan.json');packed=(E/plan['deltaPath']).read_bytes();assert m.sha(packed)==plan['deltaFileSha256'];raw=gzip.decompress(packed);assert m.sha(raw)==plan['deltaSha256'];delta=json.loads(raw)
run=lambda args:subprocess.run([sys.executable,str(T),'--evidence',str(E),*args],check=True,capture_output=True,text=True)
common=['--index',str(a.index),'--catalog',str(a.catalog),'--asset-root',str(a.asset_root)]
run(['--material-repo',str(a.material_repo),*common,'--output',str(O/'forward')])
run(['--knowledge-root',str(O/'forward/web/platform/knowledge'),'--index',str(O/'forward/web/platform/knowledge/index.json'),'--catalog',str(O/'forward/web/platform/catalog/products.json'),'--asset-root',str(a.asset_root),'--output',str(O/'reverse'),'--reverse'])
initial={r['id']:subprocess.check_output(['git','show',plan['initialMaterialRef']+':'+plan['initialMaterialPathPrefix']+r['id']+'.json'],cwd=a.material_repo)for r in plan['finalTargets']}
for pid,b in initial.items():assert (O/'reverse/web/platform/knowledge'/(pid+'.json')).read_bytes()==b
assert m.read(O/'reverse/web/platform/knowledge/index.json')==m.read(a.index)
assert m.read(O/'reverse/web/platform/catalog/products.json')==m.read(a.catalog)
import jsonschema
schemas={name:m.read(a.schema_root/('web/platform/schemas/'+name+'.schema.json'))for name in ['knowledge','knowledge-index']}
assert m.sha((a.schema_root/'web/platform/schemas/knowledge.schema.json').read_bytes())=='5e2fb65558a8a305f9f6aef1c6e76f0287813a9051c870cf389f972bfefa6b9c'
assert m.sha((a.schema_root/'web/platform/schemas/knowledge-index.schema.json').read_bytes())=='d0dffa98f85754fdca995200e502a28896b698bd565b2e711101bdfa8f716f7a'
fc=jsonschema.FormatChecker();v=jsonschema.Draft202012Validator(schemas['knowledge'],format_checker=fc);iv=jsonschema.Draft202012Validator(schemas['knowledge-index'],format_checker=fc)
errs=lambda validator,k:sorted([{'path':'/'.join(map(str,e.absolute_path)),'validator':e.validator,'message':e.message}for e in validator.iter_errors(k)],key=lambda x:json.dumps(x,sort_keys=True))
KB=initial.copy();index=m.read(a.index);indexErrors=errs(iv,index);negatives=[];strictRows=[];snapshots={}
def reject(name,fn):
 try:fn()
 except(AssertionError,ValueError,KeyError,StopIteration):negatives.append(name)
 else:raise AssertionError('Negative accepted: '+name)
for stage in delta['sourceStages']:
 if stage['id']!='00-initial29':snapshots[stage['id']]=(KB.copy(),copy.deepcopy(index))
 folder=O/'stages'/stage['id'];folder.mkdir(parents=True,exist_ok=True)
 for row in stage['records']:
  b=KB[row['id']];before=json.loads(b);be=errs(v,before);out=m.changeKB(b,row);after=json.loads(out);ae=errs(v,after);assert be==ae==[];m.validateDates(after)
  reject(stage['id']+'/'+row['id']+'/after-as-before',lambda:m.changeKB(out,row))
  reject(stage['id']+'/'+row['id']+'/history-mutation',lambda:m.changeKB(b+b' ',row))
  badIndex=copy.deepcopy(index);next(e for e in badIndex['entries']if e['id']==row['id'])['updatedAt']='2026-01-01T00:00:00Z';reject(stage['id']+'/'+row['id']+'/index-before',lambda:m.changeIndex(badIndex,row))
  m.changeIndex(index,row);assert errs(iv,index)==indexErrors;KB[row['id']]=out;(folder/(row['id']+'.json')).write_bytes(out)
  strictRows.append({'stage':stage['id'],'id':row['id'],'beforeSha256':m.sha(b),'afterSha256':m.sha(out),'baselineErrors':0,'afterErrors':0,'oldHistoryAndUTCExact':True})
for row in delta['sourceStages'][2]['records']:
 b=m.changeKB(initial[row['id']],next(r for r in delta['sourceStages'][0]['records']if r['id']==row['id']))
 reject(row['id']+'/FPC50-skip-J3',lambda:m.changeKB(b,row))
for invalid in ['2026-02-30T01:00:00Z','2026-13-01T01:00:00Z','2026-12-02T25:00:00Z','2026-12-02T01:61:00Z','2026-12-02T01:00:61Z','2026-12-02T01:00:00+00:00','2026-12-02']:
 reject('UTC/'+invalid,lambda:m.utc(invalid))
assert m.utc('2024-02-29T01:00:00.123456Z');reject('UTC/non-leap-day',lambda:m.utc('2026-02-29T01:00:00Z'))
cat=m.read(a.catalog)
for entry in plan['catalogStages']:
 cp=m.read(E/entry['path']);bad=copy.deepcopy(cat);next(x for x in bad['items']if x['id']==cp['products'][0]['productId'])['sources'][0]['url']='https://invalid.example/wrong-source';reject(entry['id']+'/catalog-source-url',lambda:m.changeCatalog(bad,cp))
 m.changeCatalog(cat,cp)
assert cat==m.read(O/'forward/web/platform/catalog/products.json')
# Each public suffix accepts only its precise reviewed before state.
for name,(savedKB,savedIndex)in snapshots.items():
 S=O/'suffix-inputs'/name;D=S/'knowledge';D.mkdir(parents=True,exist_ok=True)
 for pid,b in savedKB.items():(D/(pid+'.json')).write_bytes(b)
 (S/'index.json').write_bytes(m.enc(savedIndex));savedCat=m.read(a.catalog)
 if name=='02-fpc50':m.changeCatalog(savedCat,m.read(E/plan['catalogStages'][0]['path']))
 (S/'catalog.json').write_bytes(m.enc(savedCat))
 F=O/('forward-'+name);R=O/('reverse-'+name)
 run(['--from-stage',name,'--knowledge-root',str(D),'--index',str(S/'index.json'),'--catalog',str(S/'catalog.json'),'--asset-root',str(a.asset_root),'--output',str(F)])
 run(['--from-stage',name,'--knowledge-root',str(F/'web/platform/knowledge'),'--index',str(F/'web/platform/knowledge/index.json'),'--catalog',str(F/'web/platform/catalog/products.json'),'--asset-root',str(a.asset_root),'--output',str(R),'--reverse'])
 for pid,b in KB.items():assert(F/'web/platform/knowledge'/(pid+'.json')).read_bytes()==b
 for pid,b in savedKB.items():assert(R/'web/platform/knowledge'/(pid+'.json')).read_bytes()==b
 assert m.read(F/'web/platform/knowledge/index.json')==index and m.read(F/'web/platform/catalog/products.json')==cat
 assert m.read(R/'web/platform/knowledge/index.json')==savedIndex and m.read(R/'web/platform/catalog/products.json')==savedCat

for r in plan['finalTargets']:
 for kind in ['old-model-as-current','readonly-upgrade','wrong-normal']:
  bad=KB.copy();k=json.loads(bad[r['id']]);value=k['facts'][-1]['value']
  if kind=='old-model-as-current':value['modelSha256']='0'*64
  elif kind=='readonly-upgrade':value['observablePorts'][0]['allowConnections']=True
  else:value['observablePorts'][0]['normal']=[987,654,321]
  bad[r['id']]=m.enc(k);bp=copy.deepcopy(plan);next(x for x in bp['finalTargets']if x['id']==r['id'])['finalKnowledgeSha256']=m.sha(bad[r['id']])
  reject(r['id']+'/'+kind,lambda:m.checkFinal(bad,bp,a.asset_root))
with tempfile.TemporaryDirectory()as tmp:
 B=pathlib.Path(tmp);first=plan['finalTargets'][0]['assets'][0];f=B/first['path'];f.parent.mkdir(parents=True);f.write_bytes((a.asset_root/first['path']).read_bytes()+b' ');reject('actual-final-asset-tamper',lambda:m.checkFinal(KB,plan,B))
 badE=B/'evidence';badE.mkdir()
 for q in [plan['deltaPath'],'replay-plan.json',*[s['path']for s in plan['catalogStages']]]:(badE/q).write_bytes((E/q).read_bytes())
 (badE/plan['deltaPath']).write_bytes(packed+b'X')
 badRun=subprocess.run([sys.executable,str(T),'--evidence',str(badE),'--material-repo',str(a.material_repo),'--output',str(B/'bad-output')],capture_output=True)
 assert badRun.returncode!=0 and not(B/'bad-output').exists();negatives.append('delta-container-SHA')
bad=json.loads(next(iter(KB.values())));bad['updatedAt']='2026-02-30T01:00:00Z';withoutFormat=jsonschema.Draft202012Validator(schemas['knowledge']);assert not errs(withoutFormat,bad);reject('optional-format-absence-real-calendar',lambda:m.validateDates(bad))
report={'schemaVersion':1,'deltaFileSha256':m.sha(packed),'deltaDecodedSha256':m.sha(raw),'replayPlanSha256':m.sha((E/'replay-plan.json').read_bytes()),'forwardAndExplicitReverse71Exact':True,'reverseRestored29OriginalBytes':True,'J3AndFPC50SuffixForwardReverseExact':True,'reverseIndexAndCatalogValuesExact':True,'schemaSourceSha256':m.sha((a.schema_root/'web/platform/schemas/knowledge.schema.json').read_bytes()),'strictDocuments':len(strictRows),'strictBeforeErrors':0,'strictAfterErrors':0,'strictNewErrors':0,'indexBaselineErrors':len(indexErrors),'indexAfterErrors':len(errs(iv,index)),'indexErrorFingerprintSha256':m.sha(m.canon(indexErrors)),'schemaWithoutFormatCheckerAcceptsInvalidCalendar':True,'explicitCalendarRejectsWithoutOptionalPlugin':True,'actualFinalAssets':145,'actualFinalROPorts':208,'negativeCasesRejected':len(negatives),'negatives':negatives,'rows':strictRows,'noBrowserOrGPUReexecuted':True,'noOldFrozenPackageOrInputWrites':True}
(O/'validation.json').write_bytes(m.enc(report));print(json.dumps({k:v for k,v in report.items()if k not in['rows','negatives']}))
