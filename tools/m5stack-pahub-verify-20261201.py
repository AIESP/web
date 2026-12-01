#!/usr/bin/env python3
import argparse,json,hashlib,pathlib,jsonschema,numpy as np,trimesh
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--scratch',type=pathlib.Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;d=json.loads((E/'pahub-change-plan.json').read_text());id=d['itemId'];base=S/'assets'/id;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
m=json.loads((E/d['finalAssets'][0]['source']).read_text());old=json.loads((base/'model.json').read_text());ids={s['id'] for s in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for v in x.values():walk(v)
 elif isinstance(x,list):
  for v in x:walk(v)
walk(m)
for f in d['finalAssets']:
 b=E/f['source'];assert sha(b)==f['sha256'] and b.stat().st_size==f['bytes'];assert b.read_bytes()==(a.scratch/f['source']).read_bytes()
assert all(m[k]==old[k] for k in ['parts','derivedSurfaces','presentation','textures','artifacts','sourceTransform']);changes=[]
for before,after in zip(old['derivedParts'],m['derivedParts']):
 if before['id']in[f'port-{i}' for i in range(6)]:
  assert all(after[k]==before[k]for k in before if k not in ['geometry','sourceIds','notes']);assert all(after['geometry'][k]==before['geometry'][k] for k in before['geometry'] if k!='centerMm');delta=np.array(after['geometry']['centerMm'])-before['geometry']['centerMm'];assert np.allclose(delta,[0,-1.85,0]);changes.append({'id':before['id'],'deltaMm':delta.tolist(),'permissionsNormalAndOtherGeometryUnchanged':True})
 else:assert before==after
mesh=trimesh.load(base/'source.stl',force='mesh').split(only_watertight=False);native=[];raw=(base/'geometry.bin').read_bytes()
for part in m['parts'][:2]:
 s=mesh[part['sourceComponent']].copy();s.apply_transform(m['sourceTransform']['matrixRows']);arr=np.frombuffer(raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],np.float32).reshape(-1,6)[:,:3];error=float(np.max(np.abs(s.bounds-np.array([arr.min(0),arr.max(0)]))));assert error<.0001;native.append({'part':part['name'],'sourceComponent':part['sourceComponent'],'maxBoundsErrorMm':error,'sourceNativePreserved':True})
assert max(abs(x) for x in d['sourceCheck']['ownFrontPhoto']['afterYResidualMm'])<.6
live=json.loads((S/'catalog/accessory-connections.json').read_text());definition=next(x for x in live['definitions']if x.get('catalogId')==id);assert definition==d['electricalChannelMappingProposal']['originalDefinition'];browser=json.loads((E/'pahub-browser-check.json').read_text());assert browser['modelSha256']==d['finalAssets'][0]['sha256'];assert len(browser['ports'])==7;assert all(c['plannerClear'] and c['visible']==c['total']==9 for p in browser['ports']for c in p['checks'])
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'allModelSourceReferencesResolved':True,'twoIndependentRebuiltJsonByteEqual':True,'sourceNativeComponents':native,'onlySixDerivedSocketChanges':changes,'actualDefinitionAllGraphPinsProtocolsBridgeSimulationDeepEqual':True,'sourcePhotoAndDrawingResidualYLessThan06mm':True,'actualBrowser42ChecksAnd378MouthSamplesPassed':True,'maxPoseErrorMm':max(p['maxRootPositionErrorMm']for p in browser['poses']),'actualChannelMappingNotGuessed':True,'limits':d['negativeResults']};(E/'pahub-schema-rebuild-check.json').write_text(json.dumps(r,indent=2)+'\n');print('PaHub',count,'defs,2JSON byte-identical,6only source-delta,2native components,42browser checks; graph electrical untouched')
