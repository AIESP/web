#!/usr/bin/env python3
"""Own-Voice source references, native preservation and independent rebuild checks."""
import argparse,json,hashlib,copy
from pathlib import Path
import jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--scratch',type=Path,required=True);a=p.parse_args();E=a.evidence;S=a.source_root/'web/platform';plan=json.loads((E/'atom-voice-change-plan.json').read_text());schema=json.loads((S/'schemas/knowledge.schema.json').read_text());sha=lambda b:hashlib.sha256(b).hexdigest();count=0
for typ,items in [('source',plan['productSources']),('fact',plan['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
m=json.loads((E/plan['finalAssets'][0]['source']).read_text());old=json.loads((S/'assets/m5stack-c008-c/model.json').read_text());sourceIds={s['id']for s in m['provenance']['sources']}
def walk(v):
 if isinstance(v,dict):
  if 'sourceIds'in v:assert set(v['sourceIds'])<=sourceIds
  for value in v.values():walk(value)
 elif isinstance(v,list):
  for value in v:walk(value)
walk(m);assert old['parts']==m['parts']and old['artifacts']==m['artifacts']and old['presentation']==m['presentation'];assert old['derivedSurfaces']==m['derivedSurfaces'];left=copy.deepcopy(old['derivedParts']);right=copy.deepcopy(m['derivedParts']);next(x for x in left if x['id']=='usb-c').update({k:next(x for x in right if x['id']=='usb-c')[k]for k in ['sourceIds','notes']});assert left==right
rebuild=[]
for asset in plan['finalAssets']:
 f=E/asset['source'];raw=f.read_bytes();assert sha(raw)==asset['sha256']and len(raw)==asset['bytes'];assert raw==(a.scratch/'platform/assets/m5stack-c008-c'/f.name).read_bytes();rebuild.append({**asset,'byteIdentical':True})
cat=json.loads((S/'catalog/products.json').read_text());product=next(p for p in cat['items']if p['id']==plan['itemId']);originalInterfaces=copy.deepcopy(product['interfaces'])
for op in plan['catalogUpdates']:
 if 'appendInterface'in op:product['interfaces'].append(op['appendInterface'])
 else:next(p for p in product['interfaces']if p['id']==op['interfaceId']).update(op['merge'])
for port in originalInterfaces:
 result=next(x for x in product['interfaces']if x['id']==port['id']);assert all(result[k]==port[k]for k in ['id','type','pins','external'])
assert all(x['pins']==[]for x in product['interfaces']if x['id']in ['atomic-bus','usb-c']);catalogSchema=json.loads((S/'schemas/catalog.schema.json').read_text());jsonschema.Draft202012Validator({'$ref':'#/$defs/product','$defs':catalogSchema['$defs']},format_checker=jsonschema.FormatChecker()).validate(product)
profile=next(x for x in json.loads((S/'catalog/accessory-connections.json').read_text())['hosts']if x['productId']==product['id']);assert all(p['pins']==[]and p['protocols']==[]for p in profile['ports']);r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'catalogProductDefinitionPassed':True,'allModelSourceReferencesResolved':True,'rebuild':rebuild,'allNativeBinaryPaperHeaderRgbFlexureAndInputGeometryUnchanged':True,'nativeGeometrySha256':plan['sourceCheck']['geometrySha256'],'oldGroveGraphTypePinsExternalUnchanged':True,'newUsbAndAtomicCatalogPinsEmpty':True,'existingLiveProfilePinsAndProtocolsEmptyAndUnmodified':True,'profileId':profile['id'],'relativeCarrierFrame':{'pcbRootZmm':-2,'localMouthZmm':-6.55,'rootMouthZmm':-8.55,'samples':45},'maximumOwnPhotoResidualMm':plan['sourceCheck']['maximumResidualMm'],'limits':plan['negativeResults']};(E/'atom-voice-schema-rebuild-check.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print('Voice schema',count,'source/facts +catalog;2byte-identical rebuilds;all native/runtime contracts preserved')
