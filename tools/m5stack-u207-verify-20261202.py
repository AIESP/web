#!/usr/bin/env python3
import argparse,copy,hashlib,json
from pathlib import Path
import jsonschema,numpy as np,trimesh
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--rebuild',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;id='m5stack-chain-encoder-u207';B=S/'assets'/id;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=read(E/'u207-change-plan.json');m=read(E/d['finalAssets'][0]['source']);old=read(B/'model.json');schema=read(S/'schemas/knowledge.schema.json');count=0
for typ,rows in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for r in rows:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(r);count+=1
assert count==12
for r in d['accessorySources']:assert sha(a.captures/r['archiveName'])==r['sha256']
for r in d['finalAssets']:
 q=E/r['source'];assert sha(q)==r['sha256']and q.stat().st_size==r['bytes'];assert q.read_bytes()==(a.rebuild/r['source']).read_bytes()
for n,h in m['artifacts'].items():
 q=E/'payload/platform/assets'/id/n
 if not q.exists():q=B/n
 assert sha(q)==h,('stale artifact',n)
for k in ['sourceTransform','omittedComponents','dimensions','referencePhotos','textures','presentation','bottomPaper','bottomSocketReview']:assert m[k]==old[k],k
for p in old['parts']:
 if p['name']!='shell-upper':assert p==next(x for x in m['parts']if x['name']==p['name'])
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
notch=d['sourceCheck']['upperNotch'];assert notch['originalMeshWatertight']and notch['notchedMeshWatertight'];assert 1<notch['removedVolumeMm3']<2 and 2<notch['rearRestoredVolumeMm3']<3;assert notch['onlyAddedRearRegionBoundsMm'][1][1]<-10.39 and notch['onlyRemovedRegionBoundsMm'][0][1]>9.39;assert 'twoopposedslots'in notch['rejectedInitialSymmetryInference'];assert max(r['rimDatumResidualMm']for r in d['sourceCheck']['ports'])<.4
updated=copy.deepcopy(d['accessoryConnectionUpdates']['preconditionDefinition'])
for op in d['accessoryConnectionUpdates']['ports']:next(p for p in updated['ports']if p['id']==op['portId']).update(op['merge'])
back=copy.deepcopy(updated)
for p in back['ports']:
 for k in ['modelAnchorId','modelAnchorType']:p.pop(k)
 p['sourceIds']=next(x for x in d['accessoryConnectionUpdates']['preconditionDefinition']['ports']if x['id']==p['id'])['sourceIds']
assert back==d['accessoryConnectionUpdates']['preconditionDefinition']
b=read(E/'u207-normal-factory-browser-check.json');assert b['modelSha256']==d['finalAssets'][0]['sha256'];assert b['pairBefore']==b['pairAfter']and b['pairBefore']['allowed']and b['electricalDiagnosticsUnchanged'];assert len(b['poses'])==16 and max(r['errorMm']for r in b['poses'])<1e-6;assert len(b['selections'])==4 and max(r['errorMm']for r in b['selections'])<1e-6;assert len(b['paperChecks'])==9 and all(r['nearest']=='front-label'for r in b['paperChecks']);assert b['physicalGroveRegistryIds']==[]
f=read(E/'u207-finite-before-after-browser-check.json');assert {r['variant']:r['sha256']for r in f['modelAssets']}=={'before':d['preconditions']['web/platform/assets/'+id+'/model.json'],'after':d['finalAssets'][0]['sha256']}
for row in f['rows']:
 assert len(row['ports'])==2 and sum(len(p['checks'])for p in row['ports'])==12 and sum(c['total']for p in row['ports']for c in p['checks'])==108;assert all(c['plannerClear']and c['visible']==c['total']for p in row['ports']for c in p['checks']);assert len(row['unknown'])==5 and row['physicalGroveRegistryIds']==[]
n=read(E/'u207-before-browser-negative.json');assert n['beforeModelSha256']==d['preconditions']['web/platform/assets/'+id+'/model.json']and n['beforePaperRootMm'][1]<0 and len(n['nineSourceFrontRaysMissWrongSidePaper'])==9
nb=read(E/'u207-notch-before-after-browser-check.json');assert nb['wrongMirroredRearSlotRestored']and not nb['notchInternalDepthAndDarkAppearanceClosed'];assert all(len(r['samples'])==27 and len(r['carrier'])==9 for r in nb['rows']);assert all(abs(p['displayGapMm']-.015)<1e-5 for r in nb['rows']for p in r['carrier'])
images=[]
for r in d['accessorySources']:
 if not r['id'].startswith('u207-photo-'):continue
 name=r['id'].removeprefix('u207-').removesuffix('-recheck-20261202');q=B/('reference-'+name+'.webp');assert np.array_equal(np.array(Image.open(q).convert('RGBA')),np.array(Image.open(a.captures/r['archiveName']).convert('RGBA')));images.append({'sourceId':r['id'],'retainedFile':q.name,'retainedSha256':sha(q),'everyDecodedRgbaPixelEqual':True})
# Exact through-hole existence in original red knob, irrespective of lighting or underlying cap.
p=next(x for x in m['parts']if x['name']=='encoder-red-knob');ts=np.frombuffer(after[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],np.float32).reshape(-1,3,6)[:,:,:3];holes=[]
for x in [-5.3,5.3]:
 for y in [-5.3,5.3]:
  aa,bb,cc=ts[:,0,:2],ts[:,1,:2],ts[:,2,:2];den=(bb[:,1]-cc[:,1])*(aa[:,0]-cc[:,0])+(cc[:,0]-bb[:,0])*(aa[:,1]-cc[:,1]);ok=abs(den)>1e-8;u=np.zeros(len(ts));v=u.copy();u[ok]=((bb[ok,1]-cc[ok,1])*(x-cc[ok,0])+(cc[ok,0]-bb[ok,0])*(y-cc[ok,1]))/den[ok];v[ok]=((cc[ok,1]-aa[ok,1])*(x-cc[ok,0])+(aa[ok,0]-cc[ok,0])*(y-cc[ok,1]))/den[ok];assert not np.any(ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6));holes.append([x,y])
out={'schemaVersion':1,'itemId':id,'sourceAndFactDefinitionsPassed':count,'threeIndependentPayloadFilesByteEqual':True,'allInternalArtifactHashesMatch':True,'nativeLowerExactRelatedU205SourceVertexErrorMm':d['sourceCheck']['nativeLowerMaxRigidVertexErrorMm'],'originalBinaryPrefixPreservedBytes':len(raw),'allOtherControlsSocketsPaperTexturesAndInspectionPreserved':True,'maxOwnRimDatumResidualMm':max(r['rimDatumResidualMm']for r in d['sourceCheck']['ports']),'sourceImages':images,'normalFactoryInstances':2,'aliasInspectionPoseRows':16,'actualSceneViewSelections':4,'validExistingChainPairAndDiagnosticsUnchanged':True,'nineFrontInkRaysPassAfterAndMissWrongSideBefore':True,'notchBeforeAfterSamplesEach':27,'nativePaperCarrierSamplesEach':9,'eachVariantFiniteViews':12,'eachVariantMouthRays':108,'unknownGlyphsEach':5,'existingKnobFourRealThroughHolesRetained':holes,'uncalibratedGroveRegistryIds':[],'notchMeasuredApproximation':notch,'notchInnerDepthAndDarkAppearanceClosed':False,'wholeModelAndPhysicalPin1FitClosed':False,'negativeResults':d['negativeResults']};(E/'u207-schema-rebuild-check.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print('U207:12defs,3byteequal,originalnativeprefix+allportscontrols preserved;2instances16poses4SceneView,2x12views108rays,54notch18nativepaper9front10UNKNOWN; no wholemodel closure')
