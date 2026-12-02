#!/usr/bin/env python3
"""Append required source-display fields after all original frozen catalog guards."""
import argparse,copy,hashlib,json,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
ROOT='d1300063f5daffcad5914b1f3cb2fda43db32968';SOURCE='3af8f38f0e44f9b2bc316040fa48eb076bb4bb8a';FINAL='2d2ac8d8ba11e850c4cfa0a2fb54a865ba9e082b';E='docs/platform/evidence/ports-waveshare-20261201/followups/c6lcd085-tf-window';ID='waveshare-esp32-c6-lcd-0-85'
def sha(b):return hashlib.sha256(b).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--repository',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
 def frozen(ref,path):return subprocess.check_output(['git','-C',str(a.repository),'show',ref+':'+path])
 sourcePlanPath=E+'/payload/web/platform/assets/'+ID+'/model-plan.json';sourceRaw=frozen(SOURCE,sourcePlanPath);sources=json.loads(sourceRaw)['sources'];catRaw=frozen(ROOT,'web/platform/catalog/products.json');base=json.loads(catRaw);priorRaw=frozen(SOURCE,E+'/catalog-change-plan.json');prior=json.loads(priorRaw);buggy=copy.deepcopy(base);ops=[];basis=[];before={};after={}
 for id in[ID,ID+'-en']:
  ix=next(i for i,p in enumerate(base['items'])if p['id']==id);p=buggy['items'][ix];expected=copy.deepcopy(prior['reviewProductSources'][id]);assert p['sources']==expected[:-2]and'displayPorts'not in p;p['sources']=expected;p['displayPorts']=copy.deepcopy(prior['reviewProductDisplayPorts'][id]);before[id]=copy.deepcopy(expected);fixed=copy.deepcopy(expected);ops.append({'op':'test','path':f'/items/{ix}/id','value':id})
  for sid in['dimension-photo','angle-photo']:
   j=next(j for j,r in enumerate(fixed)if r['id']==sid);row=fixed[j];src=next(s for s in sources if s['id']==sid);assert all(row[k]==src[k]for k in['url','sha256','fetchedAt']);assert'title'not in row and'checkedAt'not in row;title=src['file'];date=src['fetchedAt'][:10];old=copy.deepcopy(row);ops.extend([{'op':'test','path':f'/items/{ix}/sources/{j}','value':old},{'op':'add','path':f'/items/{ix}/sources/{j}/title','value':title},{'op':'add','path':f'/items/{ix}/sources/{j}/checkedAt','value':date}]);row['title']=title;row['checkedAt']=date;assert{k:v for k,v in row.items()if k not in['title','checkedAt']}==old;basis.append({'catalogId':id,'sourceId':sid,'originalSourceRow':old,'addedTitle':title,'titleBasis':'Exact original archived source file name in fixed model-plan, following existing catalog archive-title convention.','addedCheckedAt':date,'checkedAtBasis':'UTC calendar day of the original fixed-source fetchedAt, not a new capture/review or modified source instant.','fixedSource':{'commit':SOURCE,'path':sourcePlanPath,'sha256':sha(sourceRaw),'sourceRecord':src},'fetchedAtHashUrlNotesUnchanged':True})
  after[id]=fixed
 fixed=copy.deepcopy(buggy)
 for op in ops:
  path=op['path'].strip('/').split('/');parent=fixed
  for key in path[:-1]:parent=parent[int(key)]if isinstance(parent,list)else parent[key]
  key=path[-1]
  if op['op']=='test':assert(parent[int(key)]if isinstance(parent,list)else parent[key])==op['value']
  else:assert key not in parent;parent[key]=op['value']
 for b,p in zip(buggy['items'],fixed['items']):
  if b['id']not in after:assert b==p
  else:assert{k:v for k,v in b.items()if k!='sources'}=={k:v for k,v in p.items()if k!='sources'}and p['sources']==after[b['id']]
 schemaRaw=frozen(ROOT,'web/platform/schemas/catalog.schema.json');validator=Draft202012Validator(json.loads(schemaRaw),format_checker=FormatChecker())
 def errors(j):return[{'path':'/'+ '/'.join(map(str,e.absolute_path)),'validator':e.validator,'message':e.message}for e in validator.iter_errors(j)]
 be=errors(base);bad=errors(buggy);good=errors(fixed);assert not be and len(bad)==2 and not good;(a.output).mkdir(parents=True,exist_ok=True);write(a.output/'catalog-change-plan.json',{'catalogPath':'web/platform/catalog/products.json','pinnedRootBeforeCommit':ROOT,'requiredUpstreamMaterialCommit':FINAL,'requiredOriginalCatalogGuardOrder':[SOURCE,'f8b415d1e2c028aa5d15564720cba67e9986c4c5',FINAL],'applyOnlyAfterAllOriginalFrozenCatalogOperationsAndGuards':True,'operations':ops,'affectedCatalogIds':[ID,ID+'-en'],'onlyNewFields':['sources[dimension-photo].title','sources[dimension-photo].checkedAt','sources[angle-photo].title','sources[angle-photo].checkedAt'],'originalAssetKnowledgeRuntimeInterfacesDisplayPortsAndSourceValuesUnchanged':True});write(a.output/'before-sources.json',before);write(a.output/'after-sources.json',after);write(a.output/'source-field-basis.json',{'records':basis,'newSourceCapture':False,'originalRawSourceTimestampsAndHashesUnchanged':True});write(a.output/'schema-checks.json',{'validator':'jsonschema4.25.1 Draft202012+FormatChecker','schemaCommit':ROOT,'schemaPath':'web/platform/schemas/catalog.schema.json','schemaSha256':sha(schemaRaw),'rootCatalogSha256':sha(catRaw),'rootBeforeErrors':be,'originalFrozenSourceRowsAfterCompositionErrors':bad,'correctedFinalErrors':good,'counts':{'rootBefore':0,'originalFrozenComposition':2,'correctedFinal':0},'fourRowsEightAddedLeafFieldsOnly':True,'noWholeCatalogReplacement':True});write(a.output/'asset-and-knowledge-noops.json',{'assetFiles':[],'knowledgeFiles':[],'indexOperations':[],'interfacesOperations':[],'modelOperations':[],'displayPortsOperations':[],'sourceCaptures':0,'schemaFieldsOnly':True});print(json.dumps({'rows':4,'addedLeafFields':8,'operations':len(ops),'schemaBefore':0,'buggyComposition':2,'fixedFinal':0,'noAssetOrKnowledgeChanges':True}))
if __name__=='__main__':main()
