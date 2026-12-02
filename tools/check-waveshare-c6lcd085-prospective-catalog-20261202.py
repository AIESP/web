#!/usr/bin/env python3
"""Apply the frozen CAT chain to an owned copy, retaining its prior schema failure."""
import argparse,copy,hashlib,json,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
ROOT='d1300063f5daffcad5914b1f3cb2fda43db32968';E='docs/platform/evidence/ports-waveshare-20261201/followups/'
ap=argparse.ArgumentParser();ap.add_argument('--repository',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);a=ap.parse_args()
def frozen(c,p):return subprocess.check_output(['git','-C',str(a.repository),'show',c+':'+p])
raw=frozen(ROOT,'web/platform/catalog/products.json');schema=frozen(ROOT,'web/platform/schemas/catalog.schema.json');catalog=json.loads(raw);original=copy.deepcopy(catalog);validator=Draft202012Validator(json.loads(schema),format_checker=FormatChecker())
def errors(x):return[{'path':'/'+ '/'.join(map(str,e.absolute_path)),'validator':e.validator,'message':e.message}for e in validator.iter_errors(x)]
assert not errors(catalog);stages=[]
chain=[('3af8f38f0e44f9b2bc316040fa48eb076bb4bb8a','c6lcd085-tf-window'),('f8b415d1e2c028aa5d15564720cba67e9986c4c5','c6lcd085-rear-detail'),('2d2ac8d8ba11e850c4cfa0a2fb54a865ba9e082b','c6lcd085-caps'),('573a3a7af61dca67df28a72cf49ae6d27fcd6a76','c6lcd085-catalog-source-fields'),('5f019be87cfb0e4350c9c24fdae3d48d17a9877d','c6lcd085-front-insert'),(None,'c6lcd085-usb-speaker')]
beforeCurrent=None
for commit,name in chain:
 p=E+name+'/catalog-change-plan.json';b=frozen(commit,p)if commit else(a.proposal/'catalog-change-plan.json').read_bytes();plan=json.loads(b)
 if commit is None:beforeCurrent=copy.deepcopy(catalog)
 for op in plan['operations']:
  path=op['path'].strip('/').split('/');parent=catalog
  for key in path[:-1]:parent=parent[int(key)]if isinstance(parent,list)else parent[key]
  key=path[-1]
  if op['op']=='test':assert(parent[int(key)]if isinstance(parent,list)else parent[key])==op['value'],(name,op['path'])
  elif op['op']=='add':
   if isinstance(parent,list):assert key=='-';parent.append(copy.deepcopy(op['value']))
   else:assert key not in parent;parent[key]=copy.deepcopy(op['value'])
  elif op['op']=='replace':assert key in parent;parent[key]=copy.deepcopy(op['value'])
  else:raise AssertionError(op['op'])
 stages.append({'commit':commit,'plan':p,'planSha256':hashlib.sha256(b).hexdigest(),'operations':len(plan['operations']),'errors':errors(catalog)})
assert[len(s['errors'])for s in stages]==[2,2,2,0,0,0];targets=['waveshare-esp32-c6-lcd-0-85','waveshare-esp32-c6-lcd-0-85-en'];sources=[]
for before,after in zip(beforeCurrent['items'],catalog['items']):
 if after['id']not in targets:assert before==after
 else:
  assert all(after[k]==before[k]for k in before if k not in['sources','displayPorts']);assert after['sources'][:-1]==before['sources']and after['displayPorts'][:-2]==before['displayPorts'];row=after['sources'][-1];assert row['title']=='cn-gallery-5.jpg'and row['checkedAt']=='2026-12-02'and row['fetchedAt']=='2026-12-02T12:45:54.179496Z'and row['sha256']=='6e70ce03019736d6ff101707f18edfa7fa7140abfa6c18a283f4db795a5b9c8c';assert all(set(p.get('sourceIds',[]))<={s['id']for s in after['sources']}for p in after['displayPorts']);sources.append({'id':after['id'],'source':row,'oldSourceRowsExactPrefix':True,'originalInterfacesRuntimeModelExact':True,'addedReadonlyDisplayPorts':after['displayPorts'][-2:]})
fixture=a.proposal/'payload/web/platform/catalog/products.json';fixture.parent.mkdir(parents=True,exist_ok=True);fixture.write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n');result={'schemaCommit':ROOT,'schemaSha256':hashlib.sha256(schema).hexdigest(),'rootCatalogSha256':hashlib.sha256(raw).hexdigest(),'stages':stages,'prospectiveBeforeCurrentErrors':errors(beforeCurrent),'prospectiveAfterCurrentErrors':errors(catalog),'onlyTwoIdsTwoReadonlyRowsAndOneSourceRowEachAdded':True,'sourceProjectionBindings':sources,'newNetworkCapture':False,'privateCopyOnly':True,'noWholeCatalogReplacement':True,'centralWrites':False};(a.proposal/'catalog-schema-checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'stageSchemaErrors':[len(s['errors'])for s in stages],'currentBefore':0,'currentAfter':0,'oldFailureRetained':True,'centralWrites':False}))
