#!/usr/bin/env python3
"""Apply an exact private JSON patch in memory and validate schema/target-only electrical preservation."""
import argparse,copy,hashlib,json
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def errors(v,d):return sorted([{'path':'/'+ '/'.join(map(str,e.absolute_path)),'validator':e.validator,'message':e.message}for e in v.iter_errors(d)],key=lambda e:(e['path'],e['validator'],e['message']))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--plan',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--prior-plan',type=Path,required=True,action='append');a=ap.parse_args();root=a.source_root/'web/platform';cp=root/'catalog/products.json';before=json.loads(cp.read_text());after=copy.deepcopy(before);plan=json.loads(a.plan.read_text());targets=set(plan['reviewProductInterfaces']);schema=root/'schemas/catalog.schema.json';v=Draft202012Validator(json.loads(schema.read_text()),format_checker=FormatChecker())
 for op in [op for prior in a.prior_plan for op in json.loads(prior.read_text())['operations']]+plan['operations']:
  tokens=op['path'].split('/')[1:];node=after
  for t in tokens[:-1]:node=node[int(t)]if isinstance(node,list)else node[t]
  key=tokens[-1];key=int(key)if isinstance(node,list)and key!='-'else key
  if op['op']=='test':assert node[key]==op['value'],op['path']
  elif op['op']=='replace':node[key]=copy.deepcopy(op['value'])
  elif op['op']=='add':
   assert isinstance(node,list)and key=='-';node.append(copy.deepcopy(op['value']))
  else:raise AssertionError(op['op'])
 assert len(after['items'])==len(before['items']);checks=[]
 for old,new in zip(before['items'],after['items']):
  assert old['id']==new['id']
  if old['id']not in targets:assert old==new;continue
  assert all(old[k]==new[k]for k in old if k not in ['interfaces','sources']);assert len(new['interfaces'])>=len(old['interfaces']);visual={'modelAnchorId','modelAnchorType','sourceIds','notes'};assert all({k:v for k,v in x.items()if k not in visual}=={k:v for k,v in y.items()if k not in visual}and set(x.get('sourceIds',[]))<=set(y.get('sourceIds',[]))and y.get('notes','').startswith(x.get('notes',''))for x,y in zip(old['interfaces'],new['interfaces']));assert new['sources'][:len(old['sources'])]==old['sources'];ids=[s['id']for s in new['sources']if'id'in s];assert len(ids)==len(set(ids));assert all(set(p.get('sourceIds',[]))<=set(ids)for p in new['interfaces']);assert plan['reviewProductInterfaces'][old['id']]==new['interfaces'];checks.append({'id':old['id'],'oldInterfaceCount':len(old['interfaces']),'newInterfaceCount':len(new['interfaces']),'existingElectricalPortsControlsAndAllOtherFieldsExact':True,'beforeSourceCount':len(old['sources']),'afterSourceCount':len(new['sources']),'newSourceAliasesResolve':True})
 be=errors(v,before);ae=errors(v,after);added=[e for e in ae if e not in be];assert not added,added;assert be==ae;receipt={'catalogBeforeSha256':sha(cp),'schemaSha256':sha(schema),'planSha256':sha(a.plan),'priorPlanSha256':[sha(p)for p in a.prior_plan],'existingInterfaceChangesRestrictedToVisualMappingSourceNotes':True,'operationsAllExactPreconditionsPassed':True,'targetIds':sorted(targets),'records':checks,'beforeStrictErrorCount':len(be),'afterStrictErrorCount':len(ae),'newErrorCount':0,'strictErrorsExactlySame':True,'wholeCatalogSchemaPass':not ae,'otherProductsByteSemanticExact':True,'centralOrCatalogWritten':False};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n');print(json.dumps(receipt,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
