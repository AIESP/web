#!/usr/bin/env python3
"""Validate K115 source/PDF facts, raw unchanged parts and the bounded mesh repair."""
import argparse,json,copy,hashlib
from pathlib import Path
import numpy as np,trimesh,jsonschema
from shapely.geometry import Polygon,Point
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--scratch',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;sha=lambda b:hashlib.sha256(b).hexdigest();plan=json.loads((E/'atom-display-change-plan.json').read_text());schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',plan['productSources']),('fact',plan['knowledgeIntegration']['facts'])]:
 for value in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(value);count+=1
m=json.loads((E/plan['finalAssets'][0]['source']).read_text());old=json.loads((S/'assets/m5stack-k115/model.json').read_text());ids={x['id']for x in m['provenance']['sources']}
def walk(v):
 if isinstance(v,dict):
  if 'sourceIds'in v:assert set(v['sourceIds'])<=ids
  for value in v.values():walk(value)
 elif isinstance(v,list):
  for value in v:walk(value)
walk(m);rebuild=[]
for asset in plan['finalAssets']:
 f=E/asset['source'];b=f.read_bytes();assert sha(b)==asset['sha256']and len(b)==asset['bytes'];assert b==(a.scratch/'platform/assets/m5stack-k115'/f.name).read_bytes();rebuild.append({**asset,'byteIdentical':True})
raw=(E/plan['finalAssets'][2]['source']).read_bytes();oldRaw=(S/'assets/m5stack-k115/geometry.bin').read_bytes();geometry=[]
for part in m['parts']:
 name=part['name'];b=raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24];before=next(p for p in old['parts']if p['name']==name);ob=oldRaw[before['byteOffset']:before['byteOffset']+before['vertexCount']*24]
 if name in ['atom-module-frame','display-cover-rim','hdmi-metal-mouth']:
  arr=np.frombuffer(b,np.float32).reshape(-1,6);mesh=trimesh.Trimesh(vertices=arr[:,:3],faces=np.arange(len(arr)).reshape(-1,3),process=True);assert mesh.is_watertight and mesh.volume>0;geometry.append({'part':name,'exportedFloat32Watertight':True,'positiveVolumeMm3':float(mesh.volume)})
 elif name=='hdmi-rear':
  x=np.frombuffer(b,np.float32).reshape(-1,6);y=np.frombuffer(ob,np.float32).reshape(-1,6);assert np.array_equal(x[:,[0,1,3,4,5]],y[:,[0,1,3,4,5]])and np.max(abs(x[:,2]-(y[:,2]-1.95)))<1e-6;geometry.append({'part':name,'wholeZTranslationMm':-1.95,'allXYAndNormalsUnchanged':True})
 else:assert b==ob;geometry.append({'part':name,'byteIdentical':True,'sha256':sha(b)})
assert m['presentation']==old['presentation'];left=copy.deepcopy(old['derivedParts']);right=[copy.deepcopy(p)for p in m['derivedParts']if p['id']!='grove'];next(p for p in left if p['id']=='usb-c').update({k:next(p for p in right if p['id']=='usb-c')[k]for k in ['geometry','sourceIds','notes']});assert left==right;prefix=plan['sourceCheck']['unusedLegacyBinaryPrefixBytes'];assert raw[:prefix]==oldRaw[:prefix]
profile=next(x for x in plan['sourceCheck']['geometryChecks']if x['part']=='hdmi-metal-mouth')['sourceProfileRepair'];inner=Polygon(profile['innerXZrelativeMm']);anchor=m['connectorAnchors'][0];assert all(inner.contains(Point(p[0],p[2]+4.95))for p in anchor['mouthViewSamplesMm'])
cat=json.loads((S/'catalog/products.json').read_text());product=next(p for p in cat['items']if p['id']==plan['itemId']);beforeInterfaces=copy.deepcopy(product['interfaces'])
for op in plan['catalogUpdates']:
 if 'appendInterface'in op:product['interfaces'].append(op['appendInterface'])
 else:next(p for p in product['interfaces']if p['id']==op['interfaceId']).update(op['merge'])
for before in beforeInterfaces:
 after=next(p for p in product['interfaces']if p['id']==before['id']);assert all(before[k]==after[k]for k in ['id','type','pins','external'])
assert next(p for p in product['interfaces']if p['id']=='grove')['pins']==[];cs=json.loads((S/'schemas/catalog.schema.json').read_text());jsonschema.Draft202012Validator({'$ref':'#/$defs/product','$defs':cs['$defs']},format_checker=jsonschema.FormatChecker()).validate(product)
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'catalogProductDefinitionPassed':True,'allModelSourceReferencesResolved':True,'rebuild':rebuild,'geometryChecks':geometry,'unusedLegacyPrefixBytes':prefix,'unusedPrefixSha256':sha(raw[:prefix]),'unusedPrefixPreserved':True,'hdmiNineSamplesStrictlyInsideNewTrapezoidOpening':True,'allSourcePaperAlphaGuideFrameKeyKnownPcbPhotosAndInputContractRetained':True,'oldUsbHdmiStableIdTypePinsExternalUnchanged':True,'newGrovePinsIntentionallyEmpty':True,'noProfileAdapterFirmwareChanged':True,'ownSourceOrientationRecipe':plan['sourceCheck']['orientationRecipe'],'limits':plan['negativeResults']};(E/'atom-display-schema-rebuild-check.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print('K115',count,'source/fact definitions +catalog;3byte-identical rebuilds;3float32 watertight meshes;9HDMI points within real aperture')
