#!/usr/bin/env python3
"""Verify source-bound PbHub geometry without granting electrical channel mappings."""
import argparse,copy,hashlib,json
from pathlib import Path
import jsonschema,numpy as np,trimesh
from scipy.spatial import cKDTree
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--rebuild',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;id='m5stack-unit-pbhub-u041b';B=S/'assets'/id;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=read(E/'pbhub-change-plan.json');m=read(E/d['finalAssets'][0]['source']);old=read(B/'model.json');schema=read(S/'schemas/knowledge.schema.json');count=0
for typ,rows in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for r in rows:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(r);count+=1
assert count==11
for r in d['accessorySources']:assert sha(a.captures/r['archiveName'])==r['sha256']
for f in d['finalAssets']:
 q=E/f['source'];assert sha(q)==f['sha256']and q.stat().st_size==f['bytes'];assert q.read_bytes()==(a.rebuild/f['source']).read_bytes()
for n,h in m['artifacts'].items():
 q=E/'payload/platform/assets'/id/n
 if not q.exists():q=B/n
 assert sha(q)==h,('stale artifact',n)
raw=(B/'geometry.bin').read_bytes();assert (E/'payload/platform/assets'/id/'geometry.bin').read_bytes()[:len(raw)]==raw
for k in ['sourceTransform','omittedComponents','dimensions','textures','referencePhotos','presentation','reviewViews']:assert m.get(k)==old.get(k),k
for part in old['parts']:
 if part['name']not in ['pcb-photo-face','back-paper']:assert part==next(x for x in m['parts']if x['name']==part['name'])
for part in old['derivedParts']:
 q=copy.deepcopy(next(x for x in m['derivedParts']if x['id']==part['id']))
 if part['id'].startswith('port-'):
  assert q['allowConnections']is False and q['geometry']['centerMm'][0::2]==part['geometry']['centerMm'][0::2];q['geometry']['centerMm']=part['geometry']['centerMm'];q['sourceIds']=part['sourceIds'];q['notes']=part['notes']
 assert q==part,part['id']
ids={x['id']for x in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for y in x.values():walk(y)
 elif isinstance(x,list):
  for y in x:walk(y)
walk(m)
sc=d['sourceCheck'];assert max(r['afterPhotoResidualMm']for r in sc['ports'])<.7;assert min(r['beforePhotoResidualMm']for r in sc['ports'])>1;assert sc['newUpperRoofYmm']<sc['nativeWindowUpperYmm']<sc['oldUpperRoofYmm'];assert abs(sc['newPaperCenterYmm']-sc['paperPhotoTargetCenterYmm'])<.01
op=d['accessoryConnectionUpdates'];before=copy.deepcopy(op['preconditionDefinition']);p=next(x for x in before['ports']if x['id']=='in');p.update(op['ports'][0]['merge']);proposal=d['conditionalAccessoryDisplayProposal'];assert before==proposal['beforeDefinition'];after=copy.deepcopy(proposal['afterDefinition']);display=after.pop('displayPorts');assert len(display)==6
for p in after['ports']:
 if p['id']!='in':assert p.pop('legacyUnmapped')is True
assert after==before
for i,p in enumerate(display):assert p['id']==f'source-channel-{i}'and p['modelAnchorId']==f'port-{i}'and p['direction']=='unknown'and p['displayOnly']is True and not {'pins','protocols','replacementPortIds'}&p.keys()
facts=d['knowledgeIntegration']['facts'];v=facts[1]['value'];assert v['protocolReadWriteBothIo']and v['io0ExtraADC']and v['declaredGpioInputOutputV']==3.3 and not v['actualUnitFirmwareVersionObserved'];negative=read(E/'pbhub-net-name-direction-negative.json');assert negative['wrongDraftNeverFrozen']
b=read(E/'pbhub-normal-factory-browser-check.json');assert b['modelSha256']==d['finalAssets'][0]['sha256'];assert len(b['sevenAliasFourPoseRows'])==56 and max(r['errorMm']for r in b['sevenAliasFourPoseRows'])<1e-6
assert b['generic']['factory']['electricalGraphUnchanged'] and b['generic']['factory']['pairingAndCommandsRejected'] and b['generic']['factory']['diagnosticsUnchanged'] and b['generic']['factory']['savedPlannerIdsPreserved'];assert b['generic']['browser']['sourceSelections']==12
finite=read(E/'pbhub-finite-before-after-browser-check.json');assert {r['variant']:r['sha256']for r in finite['modelAssets']}=={'before':d['preconditions']['web/platform/assets/'+id+'/model.json'],'after':d['finalAssets'][0]['sha256']}
for row in finite['rows']:
 assert len(row['ports'])==7 and sum(len(p['checks'])for p in row['ports'])==42 and sum(c['total']for p in row['ports']for c in p['checks'])==378
 assert all(c['plannerClear']and c['visible']==c['total']for p in row['ports']for c in p['checks']);assert row['physicalGroveRegistryIds']==[] and len(row['unknown'])==5
native=[];cs=trimesh.load(B/'source.stl',force='mesh').split(only_watertight=False)
for part in old['parts']:
 if part['name']not in ['shell-back','shell-front']:continue
 v=np.frombuffer(raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],np.float32).reshape(-1,6)[:,:3];candidates=[]
 for i,c in enumerate(cs):
  q=c.vertices+np.array([80,0,0]);error=max(cKDTree(q).query(v)[0].max(),cKDTree(v).query(q)[0].max());candidates.append((error,i))
 err,i=min(candidates);assert err<1e-5;native.append({'part':part['name'],'sourceComponent':i,'maxRigidSourceVertexErrorMm':float(err)})
r={'schemaVersion':1,'itemId':id,'sourceAndFactDefinitionsPassed':count,'threeIndependentPayloadFilesByteEqual':True,'allInternalArtifactHashesMatch':True,'originalBinaryPrefixBytes':len(raw),'originalBinaryPrefixSha256':sha(B/'geometry.bin'),'nativeShellsExactSourceRigidTransform':native,'allOpaqueUnknownPcbAndMcuBodiesPreserved':True,'sourceTextureRgbAlphaBytesUnchanged':True,'inputGeometryAndAllNormalsUnchanged':True,'maximumOwnPhotoPortResidualMm':max(r['afterPhotoResidualMm']for r in sc['ports']),'photoUncertaintyMm':.7,'paperCenterResidualMm':abs(sc['newPaperCenterYmm']-sc['paperPhotoTargetCenterYmm']),'normalFactoryTwoInstancesSevenAliasesFourPosesRows':56,'beforeAndAfterFiniteViewsEach':42,'beforeAndAfterFiniteMouthRaysEach':378,'unknownGlyphsEach':5,'allUncalibratedGrovePhysicalRegistryIds':[],'bothGpioLinesFirmwareConfigurable':True,'sourceNetNamesNotFixedDirection':True,'oldGraphPinsProtocolsBridgeSimulationAndIdsPreserved':True,'oldGraphToVendorChannelMapping':'UNPROVEN_DO_NOT_APPLY','fixtureScope':b['scope'],'negativeResults':d['negativeResults']};(E/'pbhub-schema-rebuild-check.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print('PbHub:11defs,3byteequal,2native,56aliasposes,2x42views378rays,10UNKNOWN; graph identity unchanged')
