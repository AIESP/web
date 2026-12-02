#!/usr/bin/env python3
"""Fixed-plan U227 source/byte/renderer guards; accepts final plan without producer draft."""
import argparse,copy,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
from jsonschema import Draft202012Validator,FormatChecker
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--schema',type=Path,required=True);p.add_argument('--input-plan',type=Path);p.add_argument('--check-only',action='store_true');a=p.parse_args();E=a.evidence;A=E/'payload-u227/platform/assets/m5stack-chain-switch-u227';read=lambda p:json.loads(p.read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();write=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');d=read(a.input_plan or E/('u227-change-plan.json'if a.check_only else'u227-change-plan-draft.json'));m=read(A/'model.json');old=read(a.before/'model.json');plan=read(A/'model-plan.json');oldplan=read(a.before/'model-plan.json');v=read(E/'u227-visible-fit-browser-final.json');f=read(E/'u227-progress-browser-final.json');gpu=read(E/'u227-observed-surfaces-gpu-final.json');sub=read(E/'u227-observed-surfaces-subpixel-final.json');reb=read(E/'u227-independent-rebuild-check.json');h=sha(A/'model.json');assert all(x['modelSha256']==h for x in[v,f,gpu,sub,reb]);assert v['pairBefore']==v['pairAfter']and v['pairBefore']['allowed']is True and v['pairBefore']['status']=='draft';assert v['electricalDiagnosticsUnchanged']and not v['physicalGroveRegistryIds']and not v['graph']['links'];assert len(v['poses'])==16 and len(v['selections'])==4 and all(x['errorMm']<1e-6 for x in v['poses']+v['selections']);assert not v['pageErrors'];assert len(f['rows'])==246 and all(r['plannerClear']and r['visible']==r['total']==9 for r in f['rows']);assert f['visibleRays']==2214;assert all(r['maxRelativeCarrierMatrixError']<1e-6 for r in v['carrierPoses']);assert len(v['carrierPoses'])==9
for k,n in [('frontInkRays',9),('topPaperRays',9),('knobRays',9),('physicalRedFoilRays',9),('openKnobJointRays',24),('rgbObservedFaceRays',9),('inputWindowGrayFaceRays',5),('underBoreRays',6),('lowerWindowRays',36)]:assert len(v[k])==n,(k,len(v[k]))
assert v['knobSlotNominalRadialJointMm']==.16;assert len(gpu['rows'])==70 and all(s['visibleOwnSubsamples']>0 for r in sub['rows']for s in r['samples']);assert len(sub['rows'])==sum(bool(r['notOwnVisibleFirstSurface'])for r in gpu['rows']);assert len(reb['files'])==19 and all(r['independentBytesEqual']for r in reb['files'])
assert next(x for x in v['runtimeSources']if x['path'].endswith('/manufacturer-model.js'))['sha256']=='f54aad6ba58ce4711accd0421e80106b48eb9367129772e463be2bac9d15cd21'
r=copy.deepcopy(m)
for k in ['parts','derivedParts','presentation','textures','sourceTransform','provenance','limitations','artifacts']:r[k]=copy.deepcopy(old[k])
assert r==old
for k in oldplan:
 if k!='limitations':assert plan[k]==oldplan[k],k
assert m['provenance']['sources'][:len(old['provenance']['sources'])]==old['provenance']['sources'];assert m['dimensions']==old['dimensions']and m['connectorAnchors']==old['connectorAnchors']
oldraw=(a.before/'geometry.bin').read_bytes();raw=(A/'geometry.bin').read_bytes();assert raw.startswith(oldraw);on={x['name']:x for x in old['parts']};nn={x['name']:x for x in m['parts']}
for name,x in on.items():
 if name not in ['shell-lower','shell-upper','switch-red-backing']and not name.startswith('bottom-'):assert nn[name]==x,name
s=on['shell-lower'];t=nn['shell-lower'];bv=np.frombuffer(oldraw[s['byteOffset']:s['byteOffset']+s['vertexCount']*24],'<f4').reshape(-1,6);av=np.frombuffer(raw[t['byteOffset']:t['byteOffset']+t['vertexCount']*24],'<f4').reshape(-1,6);assert np.array_equal(av,bv*np.array([-1,-1,1,-1,-1,1],dtype=np.float32));assert t['vertexCount']==s['vertexCount']==9024;assert d['sourceCheck']['nativeLowerRigidCorrection']['directSourceUniqueVertexMaxErrorMm']==0
for name in ['chain-in','chain-out']:
 b=next(x for x in old['derivedParts']if x['id']==name);z=next(x for x in m['derivedParts']if x['id']==name);assert b['geometry']==z['geometry']and not z['allowConnections']
assert m['sourceTransform']['matrixRows']==d['sourceCheck']['nativeLowerRigidCorrection']['currentSourceTransform']['matrixRows'];cap=d['sourceCheck']['cap'];assert cap['removedOutsideSourceCuttersMm3']<1e-5 and cap['finalMeshWatertight'];assert cap['endWindow']['sourceProvenSides']==['-X','+X'];assert cap['topPaperZmm']==16.015
for k in ['parts','derivedParts','presentation','textures','sourceTransform']:assert plan['current'+k[0].upper()+k[1:]]==m[k]
for b in old['textures']:
 if b['file'].startswith('bottom-'):
  before=Image.open(a.before/b['file']).convert('RGBA');after=Image.open(A/b['file']).convert('RGBA');assert np.array_equal(np.asarray(after),np.asarray(before)[::-1,::-1])
# Every new observation retains exact source RGB; alpha only restricts observed footprint.
for t in m['textures']:
 if not t.get('sourceArchiveName')or t['file'].startswith('bottom-'):continue
 src=Image.open(a.captures/t['sourceArchiveName']).convert('RGB')
 if t.get('normalizationRotationDegrees')==180:src=src.transpose(Image.Transpose.ROTATE_180)
 crop=t.get('cropXYXY')or t.get('normalizedCropXYXY')or t.get('sourceCropPixels')
 if not crop:continue
 source=np.asarray(src.crop(crop));out=np.asarray(Image.open(A/t['file']).convert('RGBA'));assert source.shape[:2]==out.shape[:2],t['file'];mask=out[:,:,3]>0;assert np.array_equal(source[mask],out[:,:,:3][mask]),t['file']
schema=read(a.schema);SV=Draft202012Validator({'$ref':'#/$defs/source','$defs':schema['$defs']},format_checker=FormatChecker());FV=Draft202012Validator({'$ref':'#/$defs/fact','$defs':schema['$defs']},format_checker=FormatChecker())
for s in d['accessorySources']:SV.validate(s);assert s['fetchedAt'].endswith('Z')and sha(a.captures/s['archiveName'])==s['sha256']
for fact in d['knowledgeIntegration']['facts']:FV.validate(fact);assert set(fact['sourceIds'])<=set(x['id']for x in d['accessorySources'])
for r in d['finalAssets']:assert sha(E/r['source'])==r['sha256']and(E/r['source']).stat().st_size==r['bytes']
closure=[]
for name,h0 in m['artifacts'].items():
 q=A/name if(A/name).exists()else a.before/name;assert sha(q)==h0,name;closure.append({'file':name,'sha256':h0,'bytes':q.stat().st_size,'origin':'payload'if(A/name).exists()else'pinned-e697-inherited'})
assert len(closure)==30
for x in d['accessoryConnectionUpdates']['ports']:assert set(x['merge'])=={'modelAnchorId','modelAnchorType','sourceIds'}
result={'itemId':m['id'],'modelSha256':h,'status':'PASS_SOURCE_REVIEWED_VISIBLE_SCOPE_WITH_AUTHORED_ESTIMATES','finalAssets':19,'artifactClosure':closure,'originalBinaryPrefixBytes':len(oldraw),'nativeLowerOriginalTrianglesRigidRz180Exact':True,'authoredPortsGeometryAndNormalsUnchanged':True,'originalNonRepairRootFieldsDeepEqual':True,'originalPlanFieldsRetainedExceptCorrectedLimitations':True,'sourceCaptures':33,'independentRebuildAll19ByteExact':True,'normalFactoryPoses':16,'realSceneViewSelections':4,'existingPairDraftAllowedIdenticallyBeforeAfter':True,'newElectricalOrRuntimePermission':False,'finiteInspectionContexts':246,'visibleMouthRays':2214,'visibleFitRays':sum(len(v[k])for k in ['frontInkRays','topPaperRays','knobRays','physicalRedFoilRays','openKnobJointRays','rgbObservedFaceRays','inputWindowGrayFaceRays','underBoreRays','lowerWindowRays']),'sourceSurfaceGpuContexts':70,'allCentreRayDifferencesHaveVisibleOwn4x4SubpixelCoverage':True,'requiredFactorySha256':next(x for x in v['runtimeSources']if x['path'].endswith('/manufacturer-model.js'))['sha256'],'actualRuntimeSources':v['runtimeSources'],'knownVisibleMissingInReviewedPhotographedViews':[],'limits':d['sourceCheck']['currentReviewedVisibleScope']['limits']}
if a.check_only:assert d['verification']==result;print(json.dumps({'status':'PASS_FIXED_FINAL_PLAN','assets':19,'closure':30}));raise SystemExit(0)
d.update(status=result['status'],verification=result,artifactClosure=closure,negativeResults=['u227-source-first-attempt-negative.json','u227-photo-auto-registration-first-negative.json','u227-m5-first-alpha-threshold-negative.json','u227-m5-native-back-support-negative.json','u227-latest-cad-index-recheck-negative.json','u227-retained-source-and-harness-negatives.json'],browserEvidence=['u227-visible-fit-browser-final.json','u227-progress-browser-final.json','u227-observed-surfaces-gpu-final.json','u227-observed-surfaces-subpixel-final.json'],integrationDependencies=[{'path':x['path'],'sha256':x['sha256'],'actualTestRead':True,'centrallyAdoptedByThisLane':False}for x in v['runtimeSources']]);d['knowledgeIntegration']['facts'][0]['value']['finalVerification']=result;FV.validate(d['knowledgeIntegration']['facts'][0]);write(E/'u227-schema-rebuild-check.json',result);write(E/'u227-change-plan.json',d);print(json.dumps({'status':result['status'],'planSha256':sha(E/'u227-change-plan.json'),'modelSha256':h}))
