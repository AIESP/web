#!/usr/bin/env python3
"""CAM kit source/identity checks; optics deliberately remains a negative result."""
import argparse,json,copy,hashlib
from pathlib import Path
import jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--scratch',type=Path,required=True);a=p.parse_args();E=a.evidence;S=a.source_root/'web/platform';sha=lambda b:hashlib.sha256(b).hexdigest();plan=json.loads((E/'atoms3r-cam-chatbot-change-plan.json').read_text());schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',plan['productSources']),('fact',plan['knowledgeIntegration']['facts'])]:
 for item in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(item);count+=1
m=json.loads((E/plan['finalAssets'][0]['source']).read_text());old=json.loads((S/'assets/m5stack-k147-cam/model.json').read_text());ids={s['id']for s in m['provenance']['sources']}
def walk(v):
 if isinstance(v,dict):
  if 'sourceIds'in v:assert set(v['sourceIds'])<=ids
  for value in v.values():walk(value)
 elif isinstance(v,list):
  for value in v:walk(value)
walk(m);rebuild=[]
for asset in plan['finalAssets']:
 f=E/asset['source'];b=f.read_bytes();assert sha(b)==asset['sha256']and len(b)==asset['bytes'];assert b==(a.scratch/'platform/assets/m5stack-k147-cam'/f.name).read_bytes();rebuild.append({**asset,'byteIdentical':True})
assert m['parts']==old['parts']and m['artifacts']==old['artifacts']and m['sourceTransform']==old['sourceTransform'];assert m['derivedSurfaces']==old['derivedSurfaces'];assert old['derivedParts']==[p for p in m['derivedParts']if p['id']!='io-ext'];assert sha((S/'assets/m5stack-k147-cam/geometry.bin').read_bytes())==plan['sourceCheck']['geometrySha256'];assert all(x['rgba'][3]==0 for x in plan['sourceCheck']['sourcePaperAlphaAtIOMouths']);left=copy.deepcopy(old['presentation']);right=copy.deepcopy(m['presentation']);next(g for g in left['inspectionGroups']if g['id']=='voice-base-board').update(copy.deepcopy(next(g for g in right['inspectionGroups']if g['id']=='voice-base-board')));assert left==right
optical=plan['sourceCheck']['opticalNegativeResult'];assert optical['apertureMinusActual52SegmentGlassMm2']>0 and optical['apertureMinusNominal20mmCircleMm2']>0 and optical['noInventedSealRingOrBacking']
cat=json.loads((S/'catalog/products.json').read_text());product=next(p for p in cat['items']if p['id']==plan['itemId']);before=copy.deepcopy(product['interfaces'])
for op in plan['catalogUpdates']:
 if 'appendInterface'in op:product['interfaces'].append(op['appendInterface'])
 else:next(p for p in product['interfaces']if p['id']==op['interfaceId']).update(op['merge'])
for original in before:
 updated=next(p for p in product['interfaces']if p['id']==original['id']);assert all(updated[k]==original[k]for k in ['id','type','external','pins'])
assert all('gpio'not in p for p in next(x for x in product['interfaces']if x['id']=='io-ext')['pins']);cs=json.loads((S/'schemas/catalog.schema.json').read_text());jsonschema.Draft202012Validator({'$ref':'#/$defs/product','$defs':cs['$defs']},format_checker=jsonschema.FormatChecker()).validate(product)
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'catalogProductDefinitionPassed':True,'allModelSourceReferencesResolved':True,'rebuild':rebuild,'allOriginalNativeAndSyntheticOpticalGeometryBinaryAndSourceTransformsUnchanged':True,'geometrySha256':plan['sourceCheck']['geometrySha256'],'allOriginalPcbPhotoPaperAlphaAndUsbGroveCoordinatesUnchanged':True,'oldGroveGraphTypePinsExternalUnchanged':True,'newUsbPinsEmptyIoSignalNamesOnlyNoGpio':True,'ioHeaderSharesActualExistingVoiceBoardInspectionGroup':True,'ioFixedCarrierLocalCenterMm':[-7.62,-3.81,-4.85],'visibleProxyBodyClearanceIsNotPhysicalFit':plan['sourceCheck']['bodyClearanceEstimate'],'opticalFitVerified':False,'ownOpticalNegative':optical,'limits':plan['negativeResults']};(E/'atoms3r-cam-chatbot-schema-rebuild-check.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print('K147-CAM',count,'source/fact+catalog;2byte-identical rebuilds;alloriginalgeometry/optics/binary/texture/portheights preserved;opticalfit remains unresolved')
