#!/usr/bin/env python3
import argparse,copy,hashlib,json
from pathlib import Path
import jsonschema,numpy as np,trimesh
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--rebuild',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;id='m5stack-chain-key-u206';B=S/'assets'/id;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=read(E/'u206-change-plan.json');m=read(E/d['finalAssets'][0]['source']);old=read(B/'model.json');schema=read(S/'schemas/knowledge.schema.json');count=0
for typ,rows in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for r in rows:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(r);count+=1
assert count==11
for r in d['accessorySources']:assert sha(a.captures/r['archiveName'])==r['sha256']
for r in d['finalAssets']:
 q=E/r['source'];assert sha(q)==r['sha256']and q.stat().st_size==r['bytes'];assert q.read_bytes()==(a.rebuild/r['source']).read_bytes()
for n,h in m['artifacts'].items():
 q=E/'payload/platform/assets'/id/n
 if not q.exists():q=B/n
 assert sha(q)==h,('stale artifact',n)
for k in ['sourceTransform','omittedComponents','dimensions','referencePhotos','textures','bottomPaper','bottomSocketReview']:assert m[k]==old[k],k
for p in old['parts']:
 if p['name']not in ['shell-upper','key-switch-stem']:assert p==next(x for x in m['parts']if x['name']==p['name'])
presentation=copy.deepcopy(m['presentation']);presentation['inspectionGroups'][0]['parts'].remove('key-switch-base-frame');assert presentation==old['presentation'];assert len(m['parts'])==len(old['parts'])+1;assert m['switchEnvelopeReview']['whiteBaseIsSourceVisiblePlasticRetainerNotSealOrFiller']
for p in old['derivedParts']:
 q=copy.deepcopy(next(x for x in m['derivedParts']if x['id']==p['id']))
 if p['id']=='front-label':q['geometry']=p['geometry'];q['sourceIds']=p['sourceIds'];q['notes']=p['notes']
 elif p['kind']=='connector-visual':assert q['allowConnections']is False and q['geometry']==p['geometry'];q['sourceIds']=p['sourceIds']
 assert q==p,p['id']
raw=(B/'geometry.bin').read_bytes();after=(E/'payload/platform/assets'/id/'geometry.bin').read_bytes();assert after[:len(raw)]==raw;assert len(raw)==d['sourceCheck']['originalBinaryPrefixBytes']and sha(B/'geometry.bin')==d['sourceCheck']['originalBinaryPrefixSha256'];assert d['sourceCheck']['nativeLowerMaxRigidVertexErrorMm']<1e-5
ids={x['id']for x in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for y in x.values():walk(y)
 elif isinstance(x,list):
  for y in x:walk(y)
walk(m)
notch=d['sourceCheck']['upperNotch'];assert notch['originalMeshWatertight']and notch['notchedMeshWatertight'];assert 1<notch['removedVolumeMm3']<2 and 2<notch['rearRestoredVolumeMm3']<3;assert notch['onlyAddedRearRegionBoundsMm'][1][1]<-10.39 and notch['onlyRemovedRegionBoundsMm'][0][1]>9.39;assert 'twoopposedslots'in notch['sourceDirectionCheck'];assert max(r['rimDatumResidualMm']for r in d['sourceCheck']['ports'])<.4
updated=copy.deepcopy(d['accessoryConnectionUpdates']['preconditionDefinition'])
for op in d['accessoryConnectionUpdates']['ports']:next(p for p in updated['ports']if p['id']==op['portId']).update(op['merge'])
back=copy.deepcopy(updated)
for p in back['ports']:
 for k in ['modelAnchorId','modelAnchorType']:p.pop(k)
 p['sourceIds']=next(x for x in d['accessoryConnectionUpdates']['preconditionDefinition']['ports']if x['id']==p['id'])['sourceIds']
assert back==d['accessoryConnectionUpdates']['preconditionDefinition']
b=read(E/'u206-normal-factory-browser-check.json');assert b['modelSha256']==d['finalAssets'][0]['sha256'];assert b['pairBefore']==b['pairAfter']and b['pairBefore']['allowed']and b['electricalDiagnosticsUnchanged'];assert len(b['poses'])==16 and max(r['errorMm']for r in b['poses'])<1e-6;assert len(b['selections'])==4 and max(r['errorMm']for r in b['selections'])<1e-6;assert len(b['paperChecks'])==9 and all(r['nearest']=='front-label'for r in b['paperChecks']);assert b['physicalGroveRegistryIds']==[]
f=read(E/'u206-finite-before-after-browser-check.json');assert {r['variant']:r['sha256']for r in f['modelAssets']}=={'before':d['preconditions']['web/platform/assets/'+id+'/model.json'],'after':d['finalAssets'][0]['sha256']}
for row in f['rows']:
 assert len(row['ports'])==2 and sum(len(p['checks'])for p in row['ports'])==12 and sum(c['total']for p in row['ports']for c in p['checks'])==108;assert all(c['plannerClear']and c['visible']==c['total']for p in row['ports']for c in p['checks']);assert len(row['unknown'])==5 and row['physicalGroveRegistryIds']==[]
n=read(E/'u206-before-browser-negative.json');assert n['beforeModelSha256']==d['preconditions']['web/platform/assets/'+id+'/model.json']and n['beforePaperRootMm'][1]<0 and len(n['nineSourceFrontRaysMissWrongSidePaper'])==9
nb=read(E/'u206-notch-before-after-browser-check.json');assert nb['wrongMirroredRearSlotRestored']and not nb['notchInternalDepthAndDarkAppearanceClosed'];assert all(len(r['samples'])==27 and len(r['carrier'])==9 for r in nb['rows']);assert all(abs(p['displayGapMm']-.015)<1e-5 for r in nb['rows']for p in r['carrier'])
images=[]
for r in d['accessorySources']:
 if not r['id'].startswith('u206-photo-'):continue
 name=r['id'].removeprefix('u206-').removesuffix('-recheck-20261202');q=B/('reference-'+name+'.webp');assert np.array_equal(np.array(Image.open(q).convert('RGBA')),np.array(Image.open(a.captures/r['archiveName']).convert('RGBA')));images.append({'sourceId':r['id'],'retainedFile':q.name,'retainedSha256':sha(q),'everyDecodedRgbaPixelEqual':True})
switch=read(E/'u206-switch-envelope-browser-check.json');assert len(switch['contactSamples'])==29 and max(abs(x['gapMm'])for x in switch['contactSamples'])<1e-5 and len(switch['controlCarrierPoses'])==4 and max(x['errorMm']for x in switch['controlCarrierPoses'])<1e-6 and switch['allModelsPhysicalGroveRegistryIds']==[];edge=read(E/'u206-switch-ray-edge-negative.json');assert edge['independent2dClosedFaceUnionContainsPoint']and edge['geometryNormalCameraToleranceAndPhysicalMouthsUnchanged']
hot=read(E/'u206-hotswap-source-needed.json');assert not hot['actualContactSeatModelled']and not hot['wholePhysicalInterfaceDenominatorClosed'];assert n['originalGeneratedUpperMirroredRearSlot']and 'originalGeneratedUpperMissingNotch'not in n
out={'schemaVersion':1,'itemId':id,'sourceAndFactDefinitionsPassed':count,'threeIndependentPayloadFilesByteEqual':True,'allInternalArtifactHashesMatch':True,'nativeLowerExactRelatedU205SourceVertexErrorMm':d['sourceCheck']['nativeLowerMaxRigidVertexErrorMm'],'originalBinaryPrefixPreservedBytes':len(raw),'redCapClearTopSocketsPaperTexturesAndOriginalNativePrefixPreserved':True,'sourceVisibleClearCasingAndWhiteBaseRebuilt':True,'controlContactSamples':29,'controlSurfaceMaxGapMm':switch['maximumModelSurfaceGapMm'],'controlRigidCarrierPoses':4,'controlDiagonalRayNegativeRetained':True,'maxOwnRimDatumResidualMm':max(r['rimDatumResidualMm']for r in d['sourceCheck']['ports']),'sourceImages':images,'normalFactoryInstances':2,'aliasInspectionPoseRows':16,'actualSceneViewSelections':4,'validExistingChainPairAndDiagnosticsUnchanged':True,'nineFrontInkRaysPassAfterAndMissWrongSideBefore':True,'notchBeforeAfterSamplesEach':27,'nativePaperCarrierSamplesEach':9,'eachVariantFiniteViews':12,'eachVariantMouthRays':108,'unknownGlyphsEach':5,'hotSwapContactSeatNotModeledSourceNeeded':True,'uncalibratedGroveRegistryIds':[],'notchMeasuredApproximation':notch,'notchInnerDepthAndDarkAppearanceClosed':False,'wholeModelAndPhysicalPin1FitClosed':False,'negativeResults':d['negativeResults']};(E/'u206-schema-rebuild-check.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print('U206:11defs,3byteequal,originalnativeprefix+ports+caps preserved;2instances16poses4SceneView,2x12views108rays,54notch18nativepaper9front10UNKNOWN; no wholemodel closure')
