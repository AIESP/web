#!/usr/bin/env python3
"""Check TF visual-only scope against exact frozen USB predecessor; preserve all electrical/source data."""
import argparse,copy,hashlib,json
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--frozen-usb',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();E=a.evidence;mid='waveshare-esp32-s3-touch-lcd-2-1';prior=json.loads((a.frozen_usb/'catalog-change-plan.json').read_text());cp=json.loads((E/'catalog-change-plan.json').read_text());catpath=a.source_root/'web/platform/catalog/products.json';before=json.loads(catpath.read_text());p=next(p for p in before['items']if p['id']==mid);p['interfaces']=prior['reviewProductInterfaces'][mid];p['sources']=prior['reviewProductSources'][mid];p['model']=prior['products'][0]['afterModel'];after=copy.deepcopy(before)
 for op in cp['operations']:
  keys=op['path'].lstrip('/').split('/');parent=after
  for key in keys[:-1]:parent=parent[int(key)]if isinstance(parent,list)else parent[key]
  key=keys[-1]
  if op['op']=='test':assert(parent[int(key)]if isinstance(parent,list)else parent[key])==op['value']
  else:assert op['op']=='replace';parent[int(key)if isinstance(parent,list)else key]=copy.deepcopy(op['value'])
 p=next(p for p in before['items']if p['id']==mid);q=next(p for p in after['items']if p['id']==mid);assert all(q[k]==p[k]for k in p if k!='interfaces');assert len(q['interfaces'])==len(p['interfaces'])==3
 for old,new in zip(p['interfaces'],q['interfaces']):
  if old['id']!='micro-sd':assert old==new
  else:assert{k:v for k,v in old.items()if k not in ['notes','sourceIds']}=={k:v for k,v in new.items()if k not in ['notes','sourceIds','modelAnchorId','modelAnchorType']};assert new['modelAnchorId']=='tf'and new['modelAnchorType']=='microSD';assert new['sourceIds'][:len(old.get('sourceIds',[]))]==old.get('sourceIds',[])
 schema=a.source_root/'web/platform/schemas/catalog.schema.json';v=Draft202012Validator(json.loads(schema.read_text()),format_checker=FormatChecker());be=[str(e)for e in v.iter_errors(before)];ae=[str(e)for e in v.iter_errors(after)];assert be==ae==[];folder=E/'payload/web/platform/assets'/mid;m=json.loads((folder/'model.json').read_text());old=json.loads((E/'before'/(mid+'.json')).read_text());plan=json.loads((folder/'model-plan.json').read_text());assert all(m[k]==old[k]for k in old if k not in ['provenance','connectorAnchors','limitations','artifacts']);assert all(m['provenance'][k]==old['provenance'][k]for k in old['provenance']);assert m['connectorAnchors'][:-1]==old['connectorAnchors'];assert m['limitations'][:-1]==old['limitations'];assert plan['sources']==m['provenance']['sources']==old['provenance']['sources'];assert sha(folder/'model-plan.json')==m['artifacts']['model-plan.json'];assert all(old['artifacts'][k]==value for k,value in m['artifacts'].items()if k in old['artifacts']and k!='model-plan.json');anchor=m['connectorAnchors'][-1];assert anchor['id']=='tf'and anchor['parentPart']=='native-components-12'and anchor['allowConnections']is False and len(anchor['mouthViewSamplesMm'])==15;assert m['presentation']['screen']['positionMm'][2]==3.358
 for f in json.loads((E/'asset-change-plan.json').read_text())['files']:assert sha(E/f['payload'])==f['outputSha256']and(E/f['payload']).stat().st_size==f['bytes']
 refs=[x['id']for x in before['items']if x.get('model',{}).get('url')==p['model']['url']];assert refs==[mid];result={'actualCatalogReadSha256':sha(catpath),'syntheticPredecessorAfterFrozenUsb948':True,'priorCatalogPlanSha256':sha(a.frozen_usb/'catalog-change-plan.json'),'schemaSha256':sha(schema),'beforeStrictErrors':be,'afterStrictErrors':ae,'oldUsbMappingsTfPinsBusRuntimeControlsModelUrlsSourcesRawGeometryRolesColoursTrueViewExact':True,'affectedCatalogIds':refs,'tfPhysicalAnchorAlias':'micro-sd→tf','newSourceRowsOrCaptures':0,'centralWrites':False};(E/'catalog-preservation-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'before':0,'after':0,'targets':refs,'sourcesAndElectricalExact':True}))
if __name__=='__main__':main()
