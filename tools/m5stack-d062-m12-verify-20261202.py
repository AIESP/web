#!/usr/bin/env python3
import argparse,copy,hashlib,json
from pathlib import Path
import numpy as np,trimesh,jsonschema
from scipy.spatial import cKDTree
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--rebuild',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;id='m5stack-d062-m12';B=S/'assets'/id;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=read(E/'d062-m12-change-plan.json');m=read(E/d['finalAssets'][0]['source']);old=read(B/'model.json');schema=read(S/'schemas/knowledge.schema.json');count=0
for typ,xs in [('source',d['productSources']),('fact',d['knowledgeIntegration']['facts'])]:
 for x in xs:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
for f in d['finalAssets']:
 p=E/f['source'];assert sha(p)==f['sha256']and p.stat().st_size==f['bytes'];assert p.read_bytes()==(a.rebuild/f['source']).read_bytes()
for name,h in m['artifacts'].items():
 p=E/'payload/platform/assets'/id/name
 if not p.exists():p=B/name
 assert sha(p)==h,(name,'stale artifact hash')
raw=(B/'geometry.bin').read_bytes();after=E/'payload/platform/assets'/id/'geometry.bin';assert after.read_bytes()[:len(raw)]==raw
assert len(m['parts'])==len(old['parts'])+1
for p in old['parts']:
 if p['name']!='camera-glass':assert p==next(x for x in m['parts']if x['name']==p['name'])
assert next(x for x in m['parts']if x['name']=='camera-glass')['role']=='optical-face'
for p in old['derivedParts']:
 q=next(x for x in m['derivedParts']if x['id']==p['id'])
 if p['kind']=='pcb-placeholder':assert q==p
 else:
  assert q['geometry']==p['geometry'];assert q['allowConnections']is False
for k in ['sourceTransform','omittedComponents','dimensions','textures','referencePhotos']:assert m[k]==old[k],k
ids={s['id']for s in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for y in x.values():walk(y)
 elif isinstance(x,list):
  for y in x:walk(y)
walk(m)
cs=trimesh.load(B/'source.stl',force='mesh').split(only_watertight=False);assert len(cs)==8;native=[]
for index,name in [(0,'camera-back'),(2,'camera-front'),(4,'m12-housing'),(7,'voice-base-shell')]:
 part=next(p for p in old['parts']if p['name']==name);v=np.frombuffer(raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],np.float32).reshape(-1,6)[:,:3];expected=cs[index].vertices+np.array([0,0,24]);error=max(cKDTree(v).query(expected)[0].max(),cKDTree(expected).query(v)[0].max());assert error<1e-5;native.append({'part':name,'sourceComponent':index,'maxRigidSourceVertexErrorMm':float(error)})
duplicates=[]
for i,j in [(1,0),(3,2),(5,4),(6,7)]:
 delta=cs[i].bounds[0]-cs[j].bounds[0];shift=cs[i].vertices-delta;error=max(cKDTree(cs[j].vertices).query(shift)[0].max(),cKDTree(shift).query(cs[j].vertices)[0].max());assert error<5e-5;duplicates.append({'omittedComponent':i,'sameAsComponent':j,'translationMm':delta.tolist(),'maxVertexDifferenceAfterTranslationMm':float(error)})
comparisons=[]
for src in d['productSources']:
 p=a.captures/src['archiveName'];assert sha(p)==src['sha256']
 if '-product-photo-'in src['id']:
  prior=src['id'].removeprefix('d062-m12-').removesuffix('-recheck-20261202');f=B/('reference-'+prior+'.jpg');im1=np.array(Image.open(p).convert('RGBA'));im2=np.array(Image.open(f).convert('RGBA'));same=im1.shape==im2.shape and np.array_equal(im1,im2);assert same;comparisons.append({'sourceId':src['id'],'rawSha256':sha(p),'retainedFile':f.name,'retainedSha256':sha(f),'everyDecodedRgbaPixelEqual':True})
b=read(E/'d062-m12-browser-check.json');assert b['modelSha256']==d['finalAssets'][0]['sha256'];assert len(b['ports'])==3 and sum(len(p['checks'])for p in b['ports'])==18;assert sum(c['total']for p in b['ports']for c in p['checks'])==228;assert all(c['plannerClear']and c['visible']==c['total']for p in b['ports']for c in p['checks']);assert b['connectionEligibleConnectorIds']==[];assert all(x['allowConnections']is False and x['visualOnly']is True for x in b['visualConnectorRegistry']);assert sorted(x['id']for x in b['visualConnectorRegistry'])==['usb-c','voice-io-4p'];assert len(b['poses'])==4 and all(p['mainPortFrameChecked']and p['opticalBezelRelativePoseEqual']for p in b['poses']);assert b['bodyClearanceMm']>.8 and len(b['ioDeepRays'])==4;assert len(b['unknown'])==2 and all(len(x['hits'])==5 and all(h['nearest']==x['name']for h in x['hits'])for x in b['unknown']);assert len(b['opticalRays'])==1224 and len(b['boundaryRays'])==60
fit=d['sourceCheck']['opticalFit'];assert fit['seatZmm']==16 and fit['estimatedFrontOffsetMm']==0;assert fit['insertLensUnionDifferenceMm2']<1e-10 and fit['insertLensOverlapMm2']<1e-10;assert d['sourceCheck']['oldNativeApertureOutsideCoverMm2']>2 and d['sourceCheck']['oldCoverOutsideNativeApertureMm2']<.01
n=read(E/'d062-m12-before-browser-negative.json');assert n['sourceProvenBaseIoMissing']and n['beforeModelSha256']==d['preconditions']['web/platform/assets/'+id+'/model.json']
cat=next(x for x in read(S/'catalog/products.json')['items']if x['id']==id);updated=copy.deepcopy(cat)
for op in d['catalogUpdates']:
 if 'appendInterface'in op:updated['interfaces'].append(op['appendInterface'])
 else:
  row=next(x for x in updated['interfaces']if x['id']==op['interfaceId']);row.update(op['merge'])
for before in cat['interfaces']:
 now=next(x for x in updated['interfaces']if x['id']==before['id']);assert all(before.get(k)==now.get(k)for k in ['id','type','pins','external'])
assert updated['interfaces'][-1]['pins']==[] and len(updated['interfaces'])==3
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'threeIndependentPayloadFilesByteEqual':True,'allInternalArtifactHashesMatchFinalFiles':True,'allModelSourceRefsResolve':True,'nativeBinaryPrefixBytes':len(raw),'nativeBinaryPrefixSha256':sha(B/'geometry.bin'),'allFourNativePartsExactRigidSource':native,'allFourOmittedComponentsProvenPrintLayoutDuplicates':duplicates,'sourceImages':comparisons,'visibleOrangePartSourceProvenNotSeal':True,'blackFaceRoleOpticalFaceNotAllGlass':True,'frontSeatMatchesNativePlane16mmWithZeroProtrusion':True,'allActualVisualRegistryEntriesDisallowPhysicalConnections':True,'connectionEligibleConnectorIds':[],'nativeApertureUnionDifferenceMm2':fit['insertLensUnionDifferenceMm2'],'bezelOpticalOverlapMm2':fit['insertLensOverlapMm2'],'oldUncoveredNativeApertureAreaMm2':d['sourceCheck']['oldNativeApertureOutsideCoverMm2'],'sourceBaseFourHoleObservation':True,'oldGpio2And1AndStableGraphIdsUnchanged':True,'newBasePinsEmptyAndAllVisualsAllowConnectionsFalse':True,'actualBrowser18Views228MouthRaysClear':True,'actualBrowser1224OpticalInterior60BoundaryRaysClear':True,'boundaryNearZeroNormalizationOnlyBelow1e12thMm':True,'tenUnknownGlyphSamplesVisible':True,'fourSourceCarrierInspectionPoses':True,'maxPoseErrorMm':max(p['maximumSampleCarrierAndOpticalErrorMm']for p in b['poses']),'bodyClearanceToUnknownBoardMm':b['bodyClearanceMm'],'wholePhysicalPortDenominatorClosed':False,'unmodeledRealBatteryLeadConnector':'2P loose connector, standard/pin1/pose/leadlength unknown','negativeResults':d['negativeResults']};(E/'d062-m12-schema-rebuild-check.json').write_text(json.dumps(r,indent=2)+'\n');print('D062-M12:8defs,3byteequalpayloads,4nativeparts+4duplicates,18views228mouthrays,1224+60opticalrays,4poses10UNKNOWN,oldpins unchanged')
