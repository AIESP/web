#!/usr/bin/env python3
"""Guard U236 own-source repairs separately from retained actual derived-depth renderer negatives."""
import argparse,copy,json,hashlib
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
p=argparse.ArgumentParser()
for k in ['before','evidence','captures','schema']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--check-only',action='store_true');p.add_argument('--input-plan',type=Path);a=p.parse_args();E=a.evidence;A=E/'payload-u236/platform/assets/m5stack-chain-dlight-u236';R=lambda p:json.loads(p.read_bytes());H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();W=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');d=R(a.input_plan or E/('u236-change-plan.json'if a.check_only else'u236-change-plan-draft.json'));m=R(A/'model.json');old=R(a.before/'model.json');plan=R(A/'model-plan.json');oldplan=R(a.before/'model-plan.json');v=R(E/'u236-visible-fit-final.json');f=R(E/'u236-progress-final.json');g=R(E/'u236-observed-surfaces-final-summary.json');b=R(E/'u236-final-render-binding-check.json');reb=R(E/'u236-independent-rebuild-check.json');native=R(E/'u236-native-source-check.json');h=H(A/'model.json')
assert all(x['modelSha256']==h for x in [v,f,g,b,reb]);assert v['pairBefore']==v['pairAfter']and v['pairBefore']['allowed']is False and v['addedOutPair']['allowed']is False;assert v['electricalDiagnosticsUnchanged']and not v['physicalGroveRegistryIds']and not v['graph']['links'];assert len(v['poses'])==32 and len(v['selections'])==8 and all(x['errorMm']<1e-6 for x in v['poses']+v['selections']);assert len(f['rows'])==492 and f['visibleRays']==11070 and all(x['plannerClear']and x['visible']==x['total']for x in f['rows']);assert len(v['carrierPoses'])==9 and all(x['maxRelativeCarrierMatrixError']<1e-6 for x in v['carrierPoses']);assert not v['pageErrors']
rays={'fullSourcePaperRays':9,'namePaperRays':9,'ltrVisibleTopRays':9,'finiteBoardRays':4,'nativeFunnelWallRays':12,'underBoreRays':6,'lowerWindowRays':36,'rgbSourceFragmentRays':9,'grayInEndRays':5,'providedBridgePhysicalHoleRays':8}
for k,n in rays.items():assert len(v[k])==n
assert len(g['rows'])==768 and sum(len(r['strict4x4NoOwnSamples'])for r in g['rows'])==169
for n in {r['name']for r in g['rows']}:
 for progress in [0,1]:assert sum(r['changedPixels']for r in g['rows']if r['name']==n and r['progress']==progress)>0
assert b['currentVsD2ccExactRendererRelevantModelFields']and b['standardDepthBiasLimitStillPresent']and b['historicalCausalDiagnosticsNotResigned']
assert len(reb['files'])==5 and all(x['independentBytesEqual']for x in reb['files'])
r=copy.deepcopy(m)
for k in ['parts','derivedParts','presentation','textures','connectorAnchors','provenance','limitations','artifacts']:
 if k in old:r[k]=copy.deepcopy(old[k])
 else:r.pop(k,None)
assert r==old
assert m['parts'][:len(old['parts'])]==old['parts'];assert m['provenance']['sources'][:len(old['provenance']['sources'])]==old['provenance']['sources'];assert m['limitations'][1:]==old['limitations'][1:]
for k in oldplan:assert oldplan[k]==plan[k],k
for k in ['parts','derivedParts','presentation','textures','connectorAnchors']:assert plan['current'+k[0].upper()+k[1:]]==m[k]
assert(A/'geometry.bin').read_bytes().startswith((a.before/'geometry.bin').read_bytes());assert native['nativeTriangleTotal']==3844 and all(x['sourceUniqueVertexMaxErrorMm']==0 for x in native['nativeParts'])
for role,x in [('negative',-7.4),('positive',7.4)]:
 q=next(q for q in m['derivedParts']if q['id']=='grove-x-'+role);assert q['geometry']['centerMm']==[x,0,2.5]and not q['allowConnections']
closure=[]
for n,h0 in m['artifacts'].items():
 q=A/n if(A/n).exists()else a.before/n;assert H(q)==h0,n;closure.append({'file':n,'sha256':h0,'bytes':q.stat().st_size,'origin':'payload'if(A/n).exists()else'pinned-e697-inherited'})
assert len(closure)==25
for x in d['finalAssets']:assert H(E/x['source'])==x['sha256']and(E/x['source']).stat().st_size==x['bytes']
for path,h0 in d['preconditions'].items():assert H(a.before/Path(path).name)==h0
schema=R(a.schema);SV=Draft202012Validator({'$ref':'#/$defs/source','$defs':schema['$defs']},format_checker=FormatChecker());FV=Draft202012Validator({'$ref':'#/$defs/fact','$defs':schema['$defs']},format_checker=FormatChecker())
assert len(d['accessorySources'])==43
for s in d['accessorySources']:SV.validate(s);assert s['fetchedAt'].endswith('Z')and H(a.captures/s['archiveName'])==s['sha256']
for q in d['knowledgeIntegration']['facts']:FV.validate(q);assert set(q['sourceIds'])<=set(s['id']for s in d['accessorySources'])
u=d['accessoryConnectionUpdates'];assert len(u['preconditionDefinition']['ports'])==1 and u['preconditionDefinition']['ports'][0]['id']=='in';assert len(u['addSourceBoundPorts'])==1 and u['addSourceBoundPorts'][0]['id']=='out';assert u['addSourceBoundPorts'][0]['pins']==u['addSourceBoundPorts'][0]['protocols']==[]and 'connector'not in u['addSourceBoundPorts'][0];assert u['noConnectorRegistryBridgeRuntimeGrant'];assert all(x['direction']=='unknown'and x['displayOnly']for x in u['addDisplayOnlyPorts'])
factory=next(x for x in v['runtimeSources']if x['path'].endswith('/manufacturer-model.js'));assert factory['sha256']=='f54aad6ba58ce4711accd0421e80106b48eb9367129772e463be2bac9d15cd21'
result={'itemId':m['id'],'modelSha256':h,'status':'FROZEN_SOURCE_REPAIRS_WITH_EXPLICIT_DERIVED_DEPTH_BIAS_LIMIT','finalAssets':5,'artifactClosure':closure,'oldBinaryPrefixBytes':276768,'ownNativeTrianglesRetained':3844,'nativeSourceVertexErrorMm':0,'sourceVisibleFitRays':sum(rays.values()),'actualFactoryPoses':32,'realSceneViewSelections':8,'mouthFiniteContexts':492,'mouthRays':11070,'carrierPoses':9,'gpuContexts':768,'strict4x4KnownRasterNegatives':169,'all24PhotographedSurfacesHaveActualDefaultAndExpandedGpuContribution':True,'renderingFullyPassed':False,'historicalD2ccCausalPacketNotResigned':True,'requiredFactorySha256':factory['sha256'],'actualRuntimeSources':v['runtimeSources'],'independentFresh5AssetsByteExact':True,'sourceCaptures':43,'oldInAndNewOutBothPairRejected':True,'readonlyProvidedBridgeMouths':2,'newElectricalOrRuntimePermission':False,'limits':d['sourceCheck']['currentReviewedVisibleScope']['limits']}
if a.check_only:assert d['verification']==result;print(json.dumps({'status':'PASS_FIXED_SOURCE_PLAN_WITH_RETAINED_RENDER_LIMIT','assets':5,'closure':25}));raise SystemExit(0)
W(E/'u236-schema-rebuild-check.json',result);d.update(status=result['status'],artifactClosure=closure,verification=result,browserEvidence=['u236-visible-fit-final.json','u236-progress-final.json','u236-observed-surfaces-final-summary.json','u236-final-render-binding-check.json'],negativeResults=['u236-visible-derived-depth-diagnostic-manifest.json','u236-observed-surfaces-gpu-summary-draft.json'],integrationDependencies=[{'path':x['path'],'sha256':x['sha256'],'actualTestRead':True,'adoptedByThisLane':False}for x in v['runtimeSources']]);W(E/'u236-change-plan.json',d);print(json.dumps({'planSha256':H(E/'u236-change-plan.json'),'modelSha256':h,'status':result['status']}))
