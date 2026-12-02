#!/usr/bin/env python3
"""Exact U223 source-body/kit/transform/nativecolour/rebuild guard, independent of producerdraft."""
import argparse,json,hashlib,copy
from pathlib import Path
import numpy as np
from jsonschema import Draft202012Validator,FormatChecker
p=argparse.ArgumentParser()
for k in ['before','evidence','captures','schema']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--check-only',action='store_true');p.add_argument('--input-plan',type=Path);a=p.parse_args();E=a.evidence;O=E/'payload-u223/platform/assets/m5stack-chain-servo2-u223';R=lambda p:json.loads(p.read_bytes());H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();W=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');d=R(a.input_plan or E/('u223-change-plan.json'if a.check_only else'u223-change-plan-draft.json'));m=R(O/'model.json');old=R(a.before/'model.json');plan=R(O/'model-plan.json');oldplan=R(a.before/'model-plan.json');v=R(E/'u223-visible-fit-final.json');f=R(E/'u223-progress-final.json');g=R(E/'u223-observed-surfaces-final-summary.json');c=R(E/'u223-cap-native-renderer-final.json');r=R(E/'u223-independent-rebuild-check.json');h=H(O/'model.json');assert all(x['modelSha256']==h for x in [v,f,g,c,r]);assert len(v['poses'])==104 and len(v['selections'])==26 and all(x['errorMm']<1e-6 for x in v['poses']+v['selections']);assert v['pairBefore']==v['pairAfter']and not v['pairAfter']['allowed']and not v['addedOutPair']['allowed']and v['electricalDiagnosticsUnchanged']and v['physicalGroveRegistryIds']==[];assert not v['pageErrors']and len(v['runtimeSources'])==20;assert len(f['rows'])==1599 and f['visibleRays']==38745 and all(x['plannerClear']and x['visible']==x['total']for x in f['rows']);assert len(v['carrierPoses'])==9 and all(x['maxRelativeCarrierMatrixError']<1e-6 for x in v['carrierPoses'])
rays={'frontPaperRays':9,'backPaperRays':9,'capacitorTopRays':9,'headerTipRays':24,'closedRoofRays':3,'dcApertureContactRays':1,'includedCableContactHoleRays':8}
for k,n in rays.items():assert len(v[k])==n
assert len(g['rows'])==864 and g['allSampledCentreDifferencesHaveOwn4x4Coverage']
for name in {x['name']for x in g['rows']}:
 for progress in [0,1]:assert sum(x['changedPixels']for x in g['rows']if x['name']==name and x['progress']==progress)>0
assert c['metalBytesBeforeAfterExact']and c['sourceRgbaUnchanged']and c['allPaintedVerticesInsideActualMetalTopTriangles']and c['maxUvErrorVsOldPlanarMap']<1e-6 and c['maxPlaneZErrorMm']==0 and c['existingMetalTopTriangles']==61 and c['actualNativePaintedVertexCount']==186 and c['unchangedNativePaintStockMaterial']=={'factor':0,'units':-4,'alphaTest':.5}
assert len(r['files'])==3 and all(x['independentBytesEqual']for x in r['files'])
root=copy.deepcopy(m)
for k in ['parts','derivedParts','textures','connectorAnchors','provenance','limitations','artifacts']:root[k]=copy.deepcopy(old[k])
assert root==old
raw=(O/'geometry.bin').read_bytes();beforeRaw=(a.before/'geometry.bin').read_bytes();assert raw.startswith(beforeRaw)
assert len(m['parts'])==107 and len(old['parts'])==81
for b,n in zip(old['parts'],m['parts']):
 if b['name']=='capacitor-visible-body':
  q=copy.deepcopy(n)
  for k in ['texture','sourceIds','notes']:
   if k in b:q[k]=copy.deepcopy(b[k])
   else:q.pop(k,None)
  assert q==b
 else:assert b==n,b['name']
assert m['sourceTransform']==old['sourceTransform'];assert m['provenance']['sources'][:len(old['provenance']['sources'])]==old['provenance']['sources']
assert all(m['limitations'][i]==old['limitations'][i]for i in [1,2,3,5,6,7])
for k in oldplan:assert oldplan[k]==plan[k],k
for k in ['parts','derivedParts','textures','connectorAnchors','presentation','sourceTransform']:assert plan['current'+k[0].upper()+k[1:]]==m[k]
assert len(m['derivedParts'])==3 and not any(x['id']=='capacitor-actual-top'for x in m['derivedParts'])
for name in ['grove-chain-in','grove-chain-out']:
 q=next(x for x in m['derivedParts']if x['id']==name);b=next(x for x in old['derivedParts']if x['id']==name);assert q['geometry']==b['geometry']and 'housingVariant'not in q and q['allowConnections']is False
pcb=next(x for x in m['derivedParts']if x['id']=='pcb-main');oldpcb=next(x for x in old['derivedParts']if x['id']=='pcb-main');pgeometry=copy.deepcopy(pcb['geometry']);pgeometry['labelSide']=oldpcb['geometry']['labelSide'];assert pgeometry==oldpcb['geometry']and pcb['kind']=='pcb-placeholder'and pcb['color']=='#27291d'and pcb['geometry']['labelSide']=='back'
closure=[]
for name,h0 in m['artifacts'].items():
 q=O/name if(O/name).exists()else a.before/name;assert H(q)==h0,name;closure.append({'file':name,'sha256':h0,'bytes':q.stat().st_size,'origin':'payload'if(O/name).exists()else'pinned-e697-inherited'})
assert len(closure)==37
for x in d['finalAssets']:assert H(E/x['source'])==x['sha256']and(E/x['source']).stat().st_size==x['bytes']
for path,h0 in d['preconditions'].items():assert H(a.before/Path(path).name)==h0
schema=R(a.schema);SV=Draft202012Validator({'$ref':'#/$defs/source','$defs':schema['$defs']},format_checker=FormatChecker());FV=Draft202012Validator({'$ref':'#/$defs/fact','$defs':schema['$defs']},format_checker=FormatChecker());assert len(d['accessorySources'])==34
for s in d['accessorySources']:SV.validate(s);assert s['fetchedAt'].endswith('Z')and H(a.captures/s['archiveName'])==s['sha256']
for q in d['knowledgeIntegration']['facts']:FV.validate(q);assert set(q['sourceIds'])<=set(x['id']for x in d['accessorySources'])
u=d['accessoryConnectionUpdates'];assert len(u['preconditionDefinition']['ports'])==1 and u['preconditionDefinition']['ports'][0]['id']=='in';assert u['addSourceBoundPorts'][0]['id']=='out'and u['addSourceBoundPorts'][0]['pins']==u['addSourceBoundPorts'][0]['protocols']==[]and 'connector'not in u['addSourceBoundPorts'][0];assert len(u['addDisplayOnlyPorts'])==11 and all(x['direction']=='unknown'and x['displayOnly']for x in u['addDisplayOnlyPorts']);assert all(x['allowConnections']is False for x in m['connectorAnchors'])
factory=next(x for x in v['runtimeSources']if x['path'].endswith('/manufacturer-model.js'));assert factory['sha256']=='f54aad6ba58ce4711accd0421e80106b48eb9367129772e463be2bac9d15cd21'
result={'itemId':m['id'],'modelSha256':h,'status':'PASS_BOUNDED_OWN_SOURCE_VISIBLE_KIT_WITH_REGISTERED_ESTIMATES','finalAssets':3,'artifactClosure':closure,'originalUnitBinaryPrefixBytes':len(beforeRaw),'originalUnitAll81PartGeometryBytesRetained':True,'newEstimatedCableParts':26,'unitBodyPhysicalMouths':11,'includedCablePhysicalMouths':2,'sourceInventoryShownKit':13,'actualNormalFactoryPoses':104,'actualSceneViewSelections':26,'mouthFiniteContexts':1599,'visibleMouthRays':38745,'visibleSourceFeatureRays':sum(rays.values()),'carrierPoses':9,'sourceFeatureGpuContexts':864,'strict4x4RasterDifferences':0,'allSampledCentreDifferencesHaveOwn4x4Coverage':True,'nativeCapMetalRgbaAndUvPreserved':True,'nativeColourMetalSupportGapMm':0,'oldCap142Split131Opaque11MixedPreservedCommit':'cfae4fc29070ef8a40b285e8b6d3c5947546cca2','independentFresh3AssetsByteExact':True,'sourceCaptures':34,'sourceFetchFailures':4,'physicalGroveRegistryCount':0,'oldInPairUnchangedAndNewOutRejected':True,'noNewElectricalOrRuntimePermission':True,'requiredActualFactorySha256':factory['sha256'],'actualRuntimeSources':v['runtimeSources'],'actualCallerHtmlSha256':v['callerHtmlSha256'],'actualCallerProfileSha256':v['callerProfileSha256'],'notCurrent528OrFuture29cAdoption':True,'limitations':d['sourceCheck']['currentReviewedVisibleScope']['limits']}
if a.check_only:assert d['verification']==result;print(json.dumps({'status':'PASS_FIXED_FINAL_SOURCE_KIT_PLAN','assets':3,'closure':37}));raise SystemExit(0)
W(E/'u223-schema-rebuild-check.json',result);d.update(status=result['status'],artifactClosure=closure,verification=result,browserEvidence=['u223-visible-fit-final.json','u223-progress-final.json','u223-cap-native-renderer-final.json','u223-observed-surfaces-final-summary.json','u223-final-render-evidence.json'],negativeResults=['u223-pre-cap-colour-diagnostic-manifest.json','u223-pre-cap-colour-gpu-summary.json','sources/u223-source-receipts.json'],integrationDependencies=[{'path':x['path'],'sha256':x['sha256'],'actualTestRead':True,'adoptedByThisLane':False}for x in v['runtimeSources']]);W(E/'u223-change-plan.json',d);print(json.dumps({'planSha256':H(E/'u223-change-plan.json'),'modelSha256':h,'status':result['status']}))
