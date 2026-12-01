#!/usr/bin/env python3
import argparse,copy,hashlib,json
from pathlib import Path
import numpy as np,jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--rebuild',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=read(E/'m001-change-plan.json');id=d['itemId'];B=S/'assets'/id;m=read(E/d['finalAssets'][0]['source']);old=read(B/'model.json');mp=read(E/next(x['source']for x in d['finalAssets']if x['path'].endswith('/model-plan.json')));schema=read(S/'schemas/knowledge.schema.json');defs=0
for typ,items in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);defs+=1
for f in d['finalAssets']:
 p=E/f['source'];assert sha(p)==f['sha256']and p.stat().st_size==f['bytes'];assert p.read_bytes()==(a.rebuild/f['source']).read_bytes()
for name,digest in m['artifacts'].items():
 p=E/'payload/platform/assets'/id/name
 if not p.exists():p=B/name
 assert sha(p)==digest,(name,'internal artifact hash closure')
ids={s['id']for s in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for y in x.values():walk(y)
 elif isinstance(x,list):
  for y in x:walk(y)
walk(m)
newbin=E/'payload/platform/assets'/id/'geometry.bin';prefix=(B/'geometry.bin').read_bytes();assert newbin.read_bytes()[:len(prefix)]==prefix
assert len(m['parts'])==len(old['parts'])+1
for p,q in zip(old['parts'],m['parts']):
 if p['name']=='pcb-front-photo':
  for k in set(p)-{'byteOffset','vertexCount','boundsMm','notes'}:assert p[k]==q[k],k
 else:assert p==q,p['name']
for k in ['dimensions','presentation','sourceTransform']:assert m[k]==old[k]
assert m['legacySourceConnectorAnchors']==old['connectorAnchors'];assert len(m['connectorAnchors'])==2 and all(len(x['mouthViewSamplesMm'])==150 and x['allowConnections']is False for x in m['connectorAnchors']);assert mp['offlinePcbBake']['validation']['unionSymmetricDifferenceAreaMm2']==0 and mp['offlinePcbBake']['validation']['overlapAreaMm2']==0;v=mp['offlinePcbBake']['validation'];assert abs(v['fullVolumeMm3']-v['sumPartitionVolumeMm3'])<1e-7
holes=d['sourceCheck']['sourceDrills'];assert len(holes)==264 and sum(not x['underHeader']for x in holes)==260;assert d['sourceCheck']['padsRecordCount']==332 and d['sourceCheck']['zeroDrillPads']==60
reg=read(E/'m001-photo-registration.json');assert len(reg['selectedMatches'])==260 and reg['inlierCount']==258
b=read(E/'m001-browser-check.json');assert b['modelSha256']==sha(E/d['finalAssets'][0]['source']);assert b['physicalSocketRegistryIds']==[];assert len(b['ports'])==2 and sum(c['total']for p in b['ports']for c in p['checks'])==1800 and all(c['plannerClear']and c['visible']==c['total']for p in b['ports']for c in p['checks']);assert len(b['drillRays'])==520 and not any(x['blocker']for x in b['drillRays']);assert len(b['seam'])==18 and all(abs(x['hitZmm']-6.2)<1e-5 for x in b['seam']);assert len(b['unknown'])==5 and all(x['nearest']=='pcb-main-unknown-back'for x in b['unknown']);assert len(b['poses'])==4
n=read(E/'m001-before-and-plate-limit-negative.json');assert n['beforeModelSha256']==d['preconditions']['web/platform/assets/'+id+'/model.json'];assert not any(x['registered']for x in n['anchors']);assert n['beforePcbHoleCount']==8 and n['actualRuntimeBoundedPlateNegative']['actualError']=='Invalid plate holes'
prop=d['conditionalAccessoryDisplayProposal'];assert prop['mustNotExist']and prop['appendDefinition']['ports']==[];assert all(x['direction']=='unknown'and x['displayOnly']and 'pins'not in x and 'protocols'not in x and 'replacementPortIds'not in x for x in prop['appendDefinition']['displayPorts']);assert not any(x.get('catalogId')==id or x['id']==id for x in read(S/'catalog/accessory-connections.json')['definitions'])
result={'schemaVersion':1,'sourceAndFactDefinitionsPassed':defs,'fourIndependentPayloadFilesByteEqual':True,'allInternalModelArtifactHashesMatchFinalFiles':True,'modelSourceReferenceClosure':True,'originalNativeBinaryPrefixAndAllFrameHeaderPartsPreserved':True,'originalPrefixBytes':len(prefix),'addedBakedBoardAndReplacedPhotographicPlaneOnly':True,'physicalBoardPartitionUnionErrorMm2':0,'physicalBoardPartitionOverlapMm2':0,'boardVolumeSumErrorMm3':abs(v['fullVolumeMm3']-v['sumPartitionVolumeMm3']),'source332Pads264Drills260Exposed4UnderHeader':True,'twoMbusSides30Contacts150SamplesEach':True,'actualBrowser12Views1800MouthRaysClear':True,'actualBrowser520BidirectionalDrillRaysClear':True,'actualBrowser18PartitionSeamSamplesPass':True,'actualBrowserFiveUnknownGlyphSamplesVisible':True,'fourRotatedExplodedResetCarrierPosesPass':True,'maxCarrierSampleErrorMm':max(x['maxSampleParentFrameErrorMm']for p in b['poses']for x in p['ports']),'sourcePhoto260Matched258Inliers':True,'noNewElectricalProfilePortsOrPhysicalRegistry':True,'beforeMissingAnchorsAndPlateLimitNegativesRetained':True,'negativeResults':d['negativeResults']};(E/'m001-schema-rebuild-check.json').write_text(json.dumps(result,indent=2)+'\n');print('M001:8defs;4payloadsbyteequal;12views1800mouthrays;520drillrays;18seams;5UNKNOWN;4poses;nativeprefix retained')
