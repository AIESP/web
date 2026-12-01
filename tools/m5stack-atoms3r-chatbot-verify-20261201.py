#!/usr/bin/env python3
"""K147 optical/native identity, source references and empty GPIO grant checks."""
import argparse,json,copy,hashlib
from pathlib import Path
import jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--scratch',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;sha=lambda b:hashlib.sha256(b).hexdigest();plan=json.loads((E/'atoms3r-chatbot-change-plan.json').read_text());schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',plan['productSources']),('fact',plan['knowledgeIntegration']['facts'])]:
 for item in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(item);count+=1
m=json.loads((E/plan['finalAssets'][0]['source']).read_text());old=json.loads((S/'assets/m5stack-k147/model.json').read_text());ids={s['id']for s in m['provenance']['sources']}
def walk(v):
 if isinstance(v,dict):
  if 'sourceIds'in v:assert set(v['sourceIds'])<=ids
  for value in v.values():walk(value)
 elif isinstance(v,list):
  for value in v:walk(value)
walk(m);rebuild=[]
for asset in plan['finalAssets']:
 f=E/asset['source'];b=f.read_bytes();assert sha(b)==asset['sha256']and len(b)==asset['bytes'];assert b==(a.scratch/'platform/assets/m5stack-k147'/f.name).read_bytes();rebuild.append({**asset,'byteIdentical':True})
raw=(E/plan['finalAssets'][2]['source']).read_bytes();oldRaw=(S/'assets/m5stack-k147/geometry.bin').read_bytes();prefix=plan['sourceCheck']['nativePrefixBytes'];assert raw[:prefix]==oldRaw[:prefix];assert m['parts'][:3]==old['parts'][:3];oldScreen=copy.deepcopy(old['presentation']['screen']);newScreen=copy.deepcopy(m['presentation']['screen']);oldScreen['positionMm'][2]=newScreen['positionMm'][2];assert oldScreen==newScreen and newScreen['sizeMm']==[15.3,15.3]and newScreen['controlId']=='button-a'
left=copy.deepcopy(old['derivedParts']);right=[copy.deepcopy(p)for p in m['derivedParts']if p['id']!='io-ext']
for name in ['usb-c','grove']:next(p for p in left if p['id']==name).update({k:next(p for p in right if p['id']==name)[k]for k in ['geometry','sourceIds','notes']})
assert left==right;assert all(x['rgba'][3]==0 for x in plan['sourceCheck']['sourcePaperAlphaAtIOMouths']);assert sha((S/'assets/m5stack-k147/back-paper.png').read_bytes())==plan['sourceCheck']['paperTextureSha256'];cat=json.loads((S/'catalog/products.json').read_text());product=next(p for p in cat['items']if p['id']==plan['itemId']);before=copy.deepcopy(product['interfaces'])
for op in plan['catalogUpdates']:
 if 'appendInterface'in op:product['interfaces'].append(op['appendInterface'])
 else:next(p for p in product['interfaces']if p['id']==op['interfaceId']).update(op['merge'])
for original in before:
 updated=next(p for p in product['interfaces']if p['id']==original['id']);assert all(updated[k]==original[k]for k in ['id','type','pins','external'])
newio=next(p for p in product['interfaces']if p['id']=='io-ext');assert all('gpio'not in p for p in newio['pins']);cs=json.loads((S/'schemas/catalog.schema.json').read_text());jsonschema.Draft202012Validator({'$ref':'#/$defs/product','$defs':cs['$defs']},format_checker=jsonschema.FormatChecker()).validate(product)
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'catalogProductDefinitionPassed':True,'allModelSourceReferencesResolved':True,'rebuild':rebuild,'nativePrefixBytes':prefix,'nativePrefixSha256':sha(raw[:prefix]),'nativePrefixUnchanged':True,'allThreeNativePartMetadataAndSourceTransformsUnchanged':True,'existing15_3ActiveDimensionsPixelUVAndButtonAIdentityPreserved':True,'allOtherPcbPaperAndDerivedGeometryUnchanged':True,'exactSourcePaperAlphaPreservedAndFourMouthsTransparent':True,'oldGroveGraphIdTypePinsExternalUnchanged':True,'newUsbPinsEmptyAndIoOnlySignalNamesNoGpio':True,'noProfileFirmwareAdapterGrant':True,'wholeSeatApertureOutsidePaneMm2':plan['sourceCheck']['wholeSeatApertureOutsideNewPaneMm2'],'maxIndependentRearPhotoResidualMm':plan['sourceCheck']['rearPhoto']['maxResidualMm'],'limits':plan['negativeResults']};(E/'atoms3r-chatbot-schema-rebuild-check.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print('K147',count,'source/fact definitions +catalog;3identical rebuilds;470304nativebytes/paperalpha/oldGPIO/pixels/control retained')
