#!/usr/bin/env python3
"""Exact2SKU model leaf changes in memory; preserve every electrical/firmware/source field."""
import argparse,json,copy,hashlib
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def errors(v,d):return sorted([{'path':'/'+ '/'.join(map(str,e.absolute_path)),'validator':e.validator,'message':e.message}for e in v.iter_errors(d)],key=lambda e:json.dumps(e,sort_keys=True))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--plan',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();r=a.source_root/'web/platform';p=r/'catalog/products.json';before=json.loads(p.read_text());after=copy.deepcopy(before);plan=json.loads(a.plan.read_text());ids=set(plan['affectedCatalogIds'])
 for op in plan['operations']:
  ts=op['path'].split('/')[1:];node=after
  for t in ts[:-1]:node=node[int(t)]if isinstance(node,list)else node[t]
  key=ts[-1]
  if op['op']=='test':assert node[key]==op['value']
  elif op['op']=='replace':node[key]=copy.deepcopy(op['value'])
  else:raise AssertionError(op)
 assert len(before['items'])==len(after['items']);checks=[]
 for b,c in zip(before['items'],after['items']):
  assert b['id']==c['id']
  if b['id']not in ids:assert b==c;continue
  assert {k:v for k,v in b.items()if k!='model'}=={k:v for k,v in c.items()if k!='model'};assert {k:v for k,v in b['model'].items()if k!='url'}=={k:v for k,v in c['model'].items()if k!='url'};checks.append({'id':b['id'],'beforeModelUrl':b['model']['url'],'afterModelUrl':c['model']['url'],'allOtherElectricalFirmwareControlsSourcesAndLimitationsExact':True})
 schema=r/'schemas/catalog.schema.json';v=Draft202012Validator(json.loads(schema.read_text()),format_checker=FormatChecker());be=errors(v,before);ae=errors(v,after);assert be==ae;receipt={'catalogBeforeSha256':sha(p),'schemaSha256':sha(schema),'planSha256':sha(a.plan),'allExactPreconditionsPassed':True,'changes':checks,'beforeStrictErrorCount':len(be),'afterStrictErrorCount':len(ae),'newErrorCount':0,'otherProductsExact':True,'centralWritten':False};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))
if __name__=='__main__':main()
