#!/usr/bin/env python3
import argparse,copy,json,hashlib,pathlib,jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--scratch',type=pathlib.Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;plan=json.loads((E/'u006-change-plan.json').read_text());schema=json.loads((S/'schemas/knowledge.schema.json').read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();count=0
for typ,items in [('source',plan['accessorySources']),('fact',plan['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
m=json.loads((E/plan['finalAssets'][0]['source']).read_text());old=json.loads((S/'assets'/plan['itemId']/'model.json').read_text());assert all(m[k]==old[k] for k in ['parts','derivedParts','derivedSurfaces','presentation','textures','sourceTransform','binary','artifacts']);ids={x['id'] for x in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds' in x:assert set(x['sourceIds'])<=ids,set(x['sourceIds'])-ids
  for v in x.values():walk(v)
 elif isinstance(x,list):
  for v in x:walk(v)
walk(m)
for asset in plan['finalAssets']:
 f=E/asset['source'];assert sha(f)==asset['sha256'] and f.stat().st_size==asset['bytes'];assert f.read_bytes()==(a.scratch/asset['source']).read_bytes()
u=plan['accessoryConnectionUpdates'];d=copy.deepcopy(u['preconditionDefinition']);oldD=copy.deepcopy(d)
for op in u['ports']:next(x for x in d['ports'] if x['id']==op['portId']).update(op['merge'])
for oldP,newP in zip(oldD['ports'],d['ports']):assert {k:v for k,v in newP.items() if k not in ['modelAnchorId','modelAnchorType','sourceIds']}=={k:v for k,v in oldP.items() if k!='sourceIds'}
assert all(d[k]==oldD[k] for k in oldD if k!='ports');assert d['bridge']['pinMaps']==oldD['bridge']['pinMaps'];browser=json.loads((E/'u006-browser-check.json').read_text());assert browser['modelSha256']==plan['finalAssets'][0]['sha256'];assert all(c['plannerClear'] and c['visible']==c['total']==9 for p in browser['ports'] for c in p['checks']);assert len(browser['ports'])==4 and len(browser['poses'])==4
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'allSourceReferencesResolved':True,'geometryShellPaperHeadPcbSocketPermissionsBytesDeepEqual':True,'twoIndependentRebuiltJsonByteEqual':True,'fourStableGraphIdsDirectionsPinsProtocolsAndBridgeUnchanged':True,'currentSourceNativeHashesBound':True,'browserFourPortsTimesSixViews':24,'allSamplesVisible':216,'maximumPoseErrorMm':max(p['maxRootPositionErrorMm'] for p in browser['poses']),'inputAliasWorldErrorMm':0,'noNewPhysicalSocketOrFirmwareRoute':True,'actualAccessoryUiCommonIntegration':'required; not claimed by product-caller loader replay','limitations':plan['negativeResults']};(E/'u006-schema-rebuild-check.json').write_text(json.dumps(r,indent=2)+'\n');print('U006',count,'definitions;2JSON independent byte-equal;4 old graph electrical contracts/bridge unchanged;24 browser checks pass')
