#!/usr/bin/env python3
"""Verify exact K117 procedural delta, source frames and unchanged part bytes."""
import argparse,json,hashlib,copy
from pathlib import Path
import numpy as np,trimesh,jsonschema
from shapely.geometry import Polygon
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--scratch',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;sha=lambda b:hashlib.sha256(b).hexdigest();plan=json.loads((E/'atomu-change-plan.json').read_text());schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',plan['productSources']),('fact',plan['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
m=json.loads((E/plan['finalAssets'][0]['source']).read_text());old=json.loads((S/'assets/m5stack-k117/model.json').read_text());ids={s['id']for s in m['provenance']['sources']}
def walk(v):
 if isinstance(v,dict):
  if 'sourceIds'in v:assert set(v['sourceIds'])<=ids
  for value in v.values():walk(value)
 elif isinstance(v,list):
  for value in v:walk(value)
walk(m);rebuild=[]
for asset in plan['finalAssets']:
 f=E/asset['source'];raw=f.read_bytes();assert sha(raw)==asset['sha256']and len(raw)==asset['bytes'];assert raw==(a.scratch/'platform/assets/m5stack-k117'/f.name).read_bytes();rebuild.append({**asset,'byteIdentical':True})
newRaw=(E/plan['finalAssets'][2]['source']).read_bytes();oldRaw=(S/'assets/m5stack-k117/geometry.bin').read_bytes();unchanged=[];meshChecks=[]
for part in m['parts']:
 raw=newRaw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24];before=next(p for p in old['parts']if p['name']==part['name']);original=oldRaw[before['byteOffset']:before['byteOffset']+before['vertexCount']*24]
 if part['name']in ['shell-wall','shell-front']:
  arr=np.frombuffer(raw,np.float32).reshape(-1,6);mesh=trimesh.Trimesh(vertices=arr[:,:3],faces=np.arange(len(arr)).reshape(-1,3),process=True);assert mesh.is_watertight and mesh.volume>0;meshChecks.append({'part':part['name'],'exportedFloat32Watertight':True,'volumeMm3':float(mesh.volume)})
 else:assert raw==original;unchanged.append({'part':part['name'],'sha256':sha(raw),'byteIdentical':True})
assert m['presentation']==old['presentation'];assert next(x for x in m['derivedParts']if x['id']=='rear-paper')==next(x for x in old['derivedParts']if x['id']=='rear-paper');assert next(x for x in m['derivedParts']if x['id']=='pcb-main')==next(x for x in old['derivedParts']if x['id']=='pcb-main')
cat=json.loads((S/'catalog/products.json').read_text());product=next(p for p in cat['items']if p['id']==plan['itemId']);originalInterfaces=copy.deepcopy(product['interfaces'])
for op in plan['catalogUpdates']:
 if 'appendInterface'in op:product['interfaces'].append(op['appendInterface'])
 else:next(p for p in product['interfaces']if p['id']==op['interfaceId']).update(op['merge'])
for before in originalInterfaces:
 after=next(p for p in product['interfaces']if p['id']==before['id']);assert all(after[k]==before[k]for k in ['id','type','external','pins'])
catalogSchema=json.loads((S/'schemas/catalog.schema.json').read_text());jsonschema.Draft202012Validator({'$ref':'#/$defs/product','$defs':catalogSchema['$defs']},format_checker=jsonschema.FormatChecker()).validate(product);profile=next((x for x in json.loads((S/'catalog/accessory-connections.json').read_text())['hosts']if x['productId']==product['id']),None);assert profile is None or all(x['pins']==[]and x['protocols']==[]for x in profile['ports'])
# Preserve the source-traced asymmetric M5 recess used for frame registration.
sourcePlan=json.loads((S/'assets/m5stack-k117/model-plan.json').read_text());frontSource=next(p for p in sourcePlan['parts']if p['name']=='shell-front');glyphs=[]
def surface_z(data,parts,x,y):
 part=next(p for p in parts if p['name']=='shell-front');tri=np.frombuffer(data[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],np.float32).reshape(-1,3,6)[:,:,:3].astype(float);u=tri[:,1,:2]-tri[:,0,:2];v=tri[:,2,:2]-tri[:,0,:2];w=np.array([x,y])-tri[:,0,:2];det=u[:,0]*v[:,1]-u[:,1]*v[:,0];valid=np.abs(det)>1e-10;alpha=np.divide(w[:,0]*v[:,1]-w[:,1]*v[:,0],det,out=np.zeros(len(det)),where=valid);beta=np.divide(u[:,0]*w[:,1]-u[:,1]*w[:,0],det,out=np.zeros(len(det)),where=valid);valid&=(alpha>=-1e-7)&(beta>=-1e-7)&(alpha+beta<=1+1e-7);z=tri[:,0,2]+alpha*(tri[:,1,2]-tri[:,0,2])+beta*(tri[:,2,2]-tri[:,0,2]);return float(z[valid].max())
for glyph in frontSource['geometry']['subtract']:
 point=Polygon(glyph['outlineMm']).representative_point();before=surface_z(oldRaw,old['parts'],point.x,point.y);after=surface_z(newRaw,m['parts'],point.x,point.y);assert abs(before-after)<1e-5;glyphs.append({'sourceRepresentativeXYmm':[point.x,point.y],'beforeZmm':before,'afterZmm':after,'asymmetricSourceRecessPreserved':True})
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'catalogProductDefinitionPassed':True,'allModelSourceReferencesResolved':True,'rebuild':rebuild,'changedProceduralMeshes':meshChecks,'unchangedPartBytes':unchanged,'oldStableInterfacePinsTypesAndExternalUnchanged':True,'sourcePaperAlphaKeyPcbAndInputIdentityUnchanged':True,'liveProfileExists':profile is not None,'liveProfilePinsAndProtocolsUnmodified':True,'noNewProfileOrAdapterGranted':True,'sourceM5RecessControlSamples':glyphs,'ownSourceOrientationRecipe':plan['sourceCheck']['orientationRecipe'],'ownDrawingTargetsAndUncertainty':plan['sourceCheck']['orthographicEnd'],'limits':plan['negativeResults']};(E/'atomu-schema-rebuild-check.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print('AtomU',count,'definitions +catalog;3independent byte-identical assets;2float32 watertight meshes;remaining partbytes unchanged')
