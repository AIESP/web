#!/usr/bin/env python3
"""U234 final source/renderer/artifact/permission guard, independent of producer draft in check-only."""
import argparse,copy,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
from jsonschema import Draft202012Validator,FormatChecker
p=argparse.ArgumentParser()
for k in ['before','evidence','captures','schema']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--input-plan',type=Path);p.add_argument('--check-only',action='store_true');a=p.parse_args();E=a.evidence;A=E/'payload-u234/platform/assets/m5stack-chain-env-u234';read=lambda p:json.loads(p.read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();write=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');d=read(a.input_plan or E/('u234-change-plan.json'if a.check_only else'u234-change-plan-draft.json'));m=read(A/'model.json');old=read(a.before/'model.json');plan=read(A/'model-plan.json');oldplan=read(a.before/'model-plan.json');v=read(E/'u234-visible-fit-browser-final.json');f=read(E/'u234-progress-browser-final.json');gpu=read(E/'u234-observed-surfaces-gpu-final.json');sub=read(E/'u234-observed-surfaces-subpixel-final.json');reb=read(E/'u234-independent-rebuild-check.json');native=read(E/'u234-own-native-source-check.json');h=sha(A/'model.json');assert all(x['modelSha256']==h for x in [v,f,gpu,sub,reb]);assert v['pairBefore']==v['pairAfter']and v['pairBefore']['allowed']is False;assert v['electricalDiagnosticsUnchanged']and not v['physicalGroveRegistryIds']and not v['graph']['links'];assert len(v['poses'])==16 and len(v['selections'])==4 and all(x['errorMm']<1e-6 for x in v['poses']+v['selections']);assert len(f['rows'])==246 and all(r['plannerClear']and r['visible']==r['total']==9 for r in f['rows'])and f['visibleRays']==2214;assert not v['pageErrors']and all(x['maxRelativeCarrierMatrixError']<1e-6 for x in v['carrierPoses'])
rays={'frontInkRays':9,'nativeInsetPaperRays':9,'whiteWindowBezelRays':12,'spa06MetalCapRays':9,'aht20MetalCapRays':9,'actualVentRays':4,'sensorWindowFloorRays':7,'rgbObservedFaceRays':9,'inputEndGrayFaceRays':5,'underBoreRays':6,'lowerWindowRays':36}
for k,n in rays.items():assert len(v[k])==n
assert all(x['first']=='env-observed-rgb-window'for x in v['rgbObservedFaceRays']);assert len(gpu['rows'])==117;assert all(s['visibleOwnSubsamples']>0 for r in sub['rows']for s in r['samples']);assert len(sub['rows'])==sum(bool(r['notOwnVisibleFirstSurface'])for r in gpu['rows']);assert len(reb['files'])==18 and all(r['independentBytesEqual']for r in reb['files'])
factory=next(x for x in v['runtimeSources']if x['path'].endswith('/manufacturer-model.js'));assert factory['sha256']=='f54aad6ba58ce4711accd0421e80106b48eb9367129772e463be2bac9d15cd21'
r=copy.deepcopy(m)
for k in ['parts','derivedParts','presentation','textures','provenance','limitations','artifacts']:r[k]=copy.deepcopy(old[k])
assert r==old;assert m['sourceTransform']==old['sourceTransform'];assert m['provenance']['sources'][:len(old['provenance']['sources'])]==old['provenance']['sources'];assert m['limitations'][1:]==old['limitations'][1:]
for k in oldplan:assert oldplan[k]==plan[k],k
raw=(A/'geometry.bin').read_bytes();oldraw=(a.before/'geometry.bin').read_bytes();assert raw.startswith(oldraw)
for name in ['shell-lower','shell-upper','env-visible-window-bezel']:assert next(x for x in m['parts']if x['name']==name)==next(x for x in old['parts']if x['name']==name)
for name in ['chain-in','chain-out']:
 b=next(x for x in old['derivedParts']if x['id']==name);c=next(x for x in m['derivedParts']if x['id']==name);assert b['geometry']==c['geometry']and not c['allowConnections']
assert all(x['directSourceUniqueVertexMaxErrorMm']==0 for x in native['currentNativeParts']);assert sum(x['triangles']for x in native['currentNativeParts'])==3844
for k in ['parts','derivedParts','presentation','textures','sourceTransform']:assert plan['current'+k[0].upper()+k[1:]]==m[k]
for t in m['textures']:
 if not t.get('sourceArchiveName'):continue
 src=Image.open(a.captures/t['sourceArchiveName']).convert('RGB')
 if t.get('normalizationRotationDegrees')==180:src=src.transpose(Image.Transpose.ROTATE_180)
 crop=t.get('cropXYXY')or t.get('normalizedCropXYXY')or t.get('sourceCropPixels')
 if not crop:continue
 source=np.asarray(src.crop(crop));out=np.asarray(Image.open(A/t['file']).convert('RGBA'));assert source.shape[:2]==out.shape[:2],t['file'];mask=out[:,:,3]>0;assert np.array_equal(source[mask],out[:,:,:3][mask]),t['file']
closure=[]
for name,h0 in m['artifacts'].items():
 q=A/name if(A/name).exists()else a.before/name;assert sha(q)==h0,name;closure.append({'file':name,'sha256':h0,'bytes':q.stat().st_size,'origin':'payload'if(A/name).exists()else'pinned-e697-inherited'})
assert len(closure)==35
sch=read(a.schema);SV=Draft202012Validator({'$ref':'#/$defs/source','$defs':sch['$defs']},format_checker=FormatChecker());FV=Draft202012Validator({'$ref':'#/$defs/fact','$defs':sch['$defs']},format_checker=FormatChecker())
for s in d['accessorySources']:SV.validate(s);assert s['fetchedAt'].endswith('Z')and sha(a.captures/s['archiveName'])==s['sha256']
assert len(d['accessorySources'])==22
for fact in d['knowledgeIntegration']['facts']:FV.validate(fact);assert set(fact['sourceIds'])<=set(x['id']for x in d['accessorySources'])
for r in d['finalAssets']:assert sha(E/r['source'])==r['sha256']and(E/r['source']).stat().st_size==r['bytes']
for x in d['accessoryConnectionUpdates']['ports']:assert set(x['merge'])=={'modelAnchorId','modelAnchorType','sourceIds'}
assert d['electricalCorrectionProposal']['applicableCatalogLeafOperations']==[]and not d['electricalCorrectionProposal']['newExternalI2cOrFirmwarePermission']
result={'itemId':m['id'],'modelSha256':h,'status':'PASS_SOURCE_REVIEWED_VISIBLE_SCOPE_WITH_AUTHORED_ESTIMATES','finalAssets':18,'artifactClosure':closure,'originalBinaryPrefixBytes':len(oldraw),'ownNativeShellTrianglesRetained':3844,'nativeSourceVertexMaxErrorMm':0,'originalOwnWhiteCommercialLedgeRetained':True,'originalRootNonRepairFieldsDeepEqual':True,'originalPlanFieldsRetained':True,'nativeCaseAndMouthGeometryNormalsUnchanged':True,'originalCadMatrixRetained':True,'actualFactoryPoses':16,'realSceneViewSelections':4,'pairRejectedIdenticallyBeforeAfter':True,'finiteContexts':246,'visibleMouthRays':2214,'sourceVisibleFitRays':sum(rays.values()),'sourceSurfaceGpuContexts':117,'allCentreRayDifferencesHaveOwnVisible4x4Coverage':True,'independentFresh18AssetsByteExact':True,'sourceCaptures':22,'newElectricalOrRuntimePermission':False,'requiredFactorySha256':factory['sha256'],'actualRuntimeSources':v['runtimeSources'],'knownVisibleMissingInReviewedPhotographedScope':[],'limits':d['sourceCheck']['currentReviewedVisibleScope']['limits']}
if a.check_only:assert d['verification']==result;print(json.dumps({'status':'PASS_FIXED_FINAL_PLAN','assets':18,'closure':35}));raise SystemExit(0)
write(E/'u234-schema-rebuild-check.json',result);d.update(status=result['status'],artifactClosure=closure,verification=result,browserEvidence=['u234-visible-fit-browser-final.json','u234-progress-browser-final.json','u234-observed-surfaces-gpu-final.json','u234-observed-surfaces-subpixel-final.json'],negativeResults=['u234-old-shop-source-negative.json','u234-duplicate-end-image-negative.json'],integrationDependencies=[{'path':x['path'],'sha256':x['sha256'],'actualTestRead':True,'centrallyAdoptedByThisLane':False}for x in v['runtimeSources']]);d['knowledgeIntegration']['facts'][0]['value']['finalVerification']=result;FV.validate(d['knowledgeIntegration']['facts'][0]);write(E/'u234-change-plan.json',d);print(json.dumps({'planSha256':sha(E/'u234-change-plan.json'),'modelSha256':h,'status':result['status']}))
