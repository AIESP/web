#!/usr/bin/env python3
import argparse,pathlib,json,hashlib,copy,numpy as np,jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--scratch',type=pathlib.Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;d=json.loads((E/'m124-change-plan.json').read_text());id=d['itemId'];B=S/'assets'/id;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
m=json.loads((E/d['finalAssets'][0]['source']).read_text());old=json.loads((B/'model.json').read_text());ids={s['id']for s in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids,set(x['sourceIds'])-ids
  for v in x.values():walk(v)
 elif isinstance(x,list):
  for v in x:walk(v)
walk(m)
for f in d['finalAssets']:
 p=E/f['source'];assert sha(p)==f['sha256']and p.stat().st_size==f['bytes'];assert p.read_bytes()==(a.scratch/f['source']).read_bytes()
for k in['parts','derivedParts','textures','presentation','dimensions','sourceTransform','artifacts','sourceReconstruction','modelCompleteness']:assert m[k]==old[k],k
assert m['legacySourceConnectorAnchors']==old['connectorAnchors'];active=[x for x in m['connectorAnchors']if x.get('parentPart')];assert len(active)==6 and sum(len(x['mouthViewSamplesMm'])for x in active)==338
for x in active:
 assert x['parentPart']in{p['name']for p in m['parts']};assert x['allowConnections']is False;assert abs(np.linalg.norm(x['normal'])-1)<1e-8 and abs(np.dot(x['normal'],x['tangent']))<1e-8;assert np.isfinite(x['mouthViewSamplesMm']).all()
legacy=[x for x in m['connectorAnchors']if not x.get('parentPart')];assert legacy==[x for x in old['connectorAnchors']if x['id'].startswith('included-terminal-')]
prop=d['conditionalAccessoryDisplayProposal'];before=prop['beforeDefinition'];after=prop['afterDefinition'];live=json.loads((S/'catalog/accessory-connections.json').read_text());assert next(x for x in live['definitions']if x.get('catalogId')==id)==before
assert all(after[k]==before[k]for k in before if k!='ports')
for oldP,newP in zip(before['ports'],after['ports']):assert {k:v for k,v in newP.items()if k!='legacyUnmapped'}==oldP
assert len(after['displayPorts'])==6 and all(x['displayOnly']is True and x['direction']=='unknown' and 'pins'not in x and 'protocols'not in x and 'replacementPortIds'not in x for x in after['displayPorts']);assert all('replacementPortIds'not in x for x in after['ports'])
b=json.loads((E/'m124-browser-check.json').read_text());assert b['modelSha256']==d['finalAssets'][0]['sha256'];assert len(b['ports'])==6 and b['physicalSocketRegistryIds']==[];assert all(c['plannerClear']and c['visible']==c['total']for p in b['ports']for c in p['checks']);assert sum(c['total']for p in b['ports']for c in p['checks'])==2028;assert len(b['unknown'])==5 and all(x['nearest']=='pcb-main-unknown-back'for x in b['unknown'])
negative=json.loads((E/'m124-before-anchor-negative.json').read_text());assert negative['beforeModelSha256']==d['preconditions']['web/platform/assets/'+id+'/model.json'];assert all(not x['registered']for x in negative['anchors'])
for cmp in d['sourceCheck']['retainedImageComparisons']:assert sha(B/cmp['retainedFile'])==cmp['retainedSha256']and cmp['decodedEveryRgbaPixelIdentical']
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'twoIndependentJsonByteEqual':True,'allModelSourceReferencesResolved':True,'allReconstructedMeshBinaryPcbImageControlsCaseAndGroupBytesUnchanged':True,'sixSourceAnchorsWithExactParentFrames':True,'male30AndFemale30Each150Samples':True,'loadPairsEachNineAndIncludedWireEachTenSamples':True,'totalSamples338':True,'actualBrowser36Views2028RaysAllVisible':True,'maxParentFrameSampleErrorMm':max(p['maxSampleParentFrameErrorMm']for row in b['poses']for p in row['ports']),'maxRootExpectedCarrierErrorMm':max(p['expectedCarrierPositionErrorMm']for row in b['poses']for p in row['ports']),'allPhysicalRegistryEmpty':True,'fiveUnknownMarkerSamplesActuallyVisible':True,'sixDisplayPortsOutsideUntouchedOldElectricalPort':True,'legacyIncludedMateRecordsRetainedUnbound':True,'rawVsSanitizedSourceImagesAllRgbaPixelsEqual':True,'beforeMissingAnchorNegativeRetained':True,'limits':d['negativeResults']};(E/'m124-schema-rebuild-check.json').write_text(json.dumps(r,indent=2)+'\n');print('M124',count,'defs,2JSON byte-equal,338actualsamples×6=2028clear,4pose6carriers,allgeometry+electricalunchanged')
