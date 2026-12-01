#!/usr/bin/env python3
"""Verify an originalMatrix optical afterpatch against its separately rebuilt payload."""
import argparse,copy,json,hashlib
from pathlib import Path
import jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--scratch',type=Path,required=True);a=p.parse_args();E=a.evidence;sha=lambda b:hashlib.sha256(b).hexdigest();plan=json.loads((E/'atom-matrix-optical-after-plan.json').read_text());schema=json.loads((a.source_root/'web/platform/schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',plan['productSources']),('fact',plan['knowledgeIntegration']['facts'])]:
 for value in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(value);count+=1
base=E/'payload/platform/assets/m5stack-c008-b';new=E/'payload-atom-matrix-optical-after/platform/assets/m5stack-c008-b';old=json.loads((base/'model.json').read_text());final=json.loads((new/'model.json').read_text());sourceIds={s['id']for s in final['provenance']['sources']}
def walk(v):
 if isinstance(v,dict):
  if 'sourceIds'in v:assert set(v['sourceIds'])<=sourceIds
  for value in v.values():walk(value)
 elif isinstance(v,list):
  for value in v:walk(value)
walk(final);rebuild=[]
for asset in plan['finalAssets']:
 name=Path(asset['source']).name;b=(new/name).read_bytes();assert sha(b)==asset['sha256']and len(b)==asset['bytes'];assert b==(a.scratch/'platform/assets/m5stack-c008-b'/name).read_bytes();rebuild.append({**asset,'byteIdentical':True})
for key in ['connectorAnchors','connectors','geometry','display','provenance']:
 assert old.get(key)==final.get(key),key
for original,updated in zip(old['derivedParts'],final['derivedParts']):
 assert original['id']==updated['id'];left=copy.deepcopy(original);right=copy.deepcopy(updated)
 if original['id'].startswith('rgb-diffuser-'):left['geometry']['centerMm'][2]=right['geometry']['centerMm'][2];left['notes']=right['notes']
 assert left==right,original['id']
left=copy.deepcopy(old['presentation']);right=copy.deepcopy(final['presentation']);left['buttons'][0]=copy.deepcopy(right['buttons'][0]);assert left==right
oldButton=old['presentation']['buttons'][0];newButton=final['presentation']['buttons'][0];assert oldButton['id']==newButton['id']=='button' and oldButton['positionMm'][:2]==newButton['positionMm'][:2]
raw=(a.source_root/'web/platform/assets/m5stack-c008-b/geometry.bin').read_bytes();updated=(new/'geometry.bin').read_bytes();prefix=plan['sourceCheck']['nativePrefixBytes'];assert raw[:prefix]==updated[:prefix]
receipt={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'allModelSourceReferencesResolved':True,'rebuild':rebuild,'nativePrefixBytes':prefix,'nativePrefixSha256':sha(raw[:prefix]),'nativePrefixUnchanged':True,'frozenPortAnchorsHeaderPaperAlphaUnknownRepairAndGPIOPreserved':True,'original25RgbIndicesXYSizeColorAndMappingsPreserved':True,'buttonIdentityG39AndXYUnchanged':True,'sourceApertureDifferenceAtEstimatedSeatMm2':plan['sourceCheck']['wholeSeatApertureOutsideExistingPaneMm2'],'topProjectionDifferenceNotLeakProofMm2':plan['sourceCheck']['oldTopSectionOutsidePaneProjectionMm2'],'afterPatchDependency':{'commit':plan['afterPatchOf'],'plan':plan['priorPlan'],'sha256':plan['priorPlanSha256'],'catalogUpdates':[],'verificationOnlyCatalog':'Replay the prior frozen plan catalog aliases before this optical-only delta; private browser/loader overlay used those unchanged merges.'},'limits':plan['negativeResults']};(E/'atom-matrix-optical-schema-rebuild-check.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n');print('Schema/rebuild/native-prefix/identity assertions PASS',count,'definitions',len(rebuild),'byte-identical assets')
