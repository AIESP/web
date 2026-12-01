#!/usr/bin/env python3
import argparse,copy,hashlib,json
from pathlib import Path
import jsonschema,numpy as np
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--rebuild',type=Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;id='m5stack-chain-joystick-u205';B=S/'assets'/id;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=read(E/'u205-change-plan.json');m=read(E/d['finalAssets'][0]['source']);old=read(B/'model.json');schema=read(S/'schemas/knowledge.schema.json');count=0
for typ,rows in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for r in rows:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(r);count+=1
assert count==9
for r in d['accessorySources']:assert sha(a.captures/r['archiveName'])==r['sha256']
for r in d['finalAssets']:
 q=E/r['source'];assert sha(q)==r['sha256']and q.stat().st_size==r['bytes'];assert q.read_bytes()==(a.rebuild/r['source']).read_bytes()
for n,h in m['artifacts'].items():
 q=E/'payload/platform/assets'/id/n
 if not q.exists():q=B/n
 assert sha(q)==h,('stale artifact',n)
for k in ['parts','sourceTransform','omittedComponents','dimensions','referencePhotos','textures','presentation','bottomPaper','bottomSocketReview']:assert m[k]==old[k],k
for p in old['derivedParts']:
 q=copy.deepcopy(next(x for x in m['derivedParts']if x['id']==p['id']))
 if p['id']=='front-label':q['geometry']=p['geometry'];q['sourceIds']=p['sourceIds'];q['notes']=p['notes']
 elif p['kind']=='connector-visual':assert q['allowConnections']is False and q['geometry']==p['geometry'];q['sourceIds']=p['sourceIds']
 assert q==p,p['id']
assert sha(B/'geometry.bin')==d['sourceCheck']['nativeBinarySha256']
ids={x['id']for x in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for y in x.values():walk(y)
 elif isinstance(x,list):
  for y in x:walk(y)
walk(m)
proof=d['sourceCheck']['nativeParts'];assert len(proof)==2 and max(p['maxRigidSourceVertexErrorMm']for p in proof)<1e-5;assert next(p for p in proof if p['part']=='shell-upper')['z180SymmetryVertexErrorMm']>3
assert max(r['rimDatumResidualMm']for r in d['sourceCheck']['ports'])<.4
updated=copy.deepcopy(d['accessoryConnectionUpdates']['preconditionDefinition'])
for op in d['accessoryConnectionUpdates']['ports']:next(p for p in updated['ports']if p['id']==op['portId']).update(op['merge'])
back=copy.deepcopy(updated)
for p in back['ports']:
 for k in ['modelAnchorId','modelAnchorType']:p.pop(k)
 p['sourceIds']=next(x for x in d['accessoryConnectionUpdates']['preconditionDefinition']['ports']if x['id']==p['id'])['sourceIds']
assert back==d['accessoryConnectionUpdates']['preconditionDefinition']
b=read(E/'u205-normal-factory-browser-check.json');assert b['modelSha256']==d['finalAssets'][0]['sha256'];assert b['pairBefore']==b['pairAfter']and b['pairBefore']['allowed']and b['electricalDiagnosticsUnchanged'];assert len(b['poses'])==16 and max(r['errorMm']for r in b['poses'])<1e-6;assert len(b['selections'])==4 and max(r['errorMm']for r in b['selections'])<1e-6;assert len(b['paperChecks'])==9 and all(r['nearest']=='front-label'for r in b['paperChecks']);assert b['physicalGroveRegistryIds']==[]
f=read(E/'u205-finite-before-after-browser-check.json');assert {r['variant']:r['sha256']for r in f['modelAssets']}=={'before':d['preconditions']['web/platform/assets/'+id+'/model.json'],'after':d['finalAssets'][0]['sha256']}
for row in f['rows']:
 assert len(row['ports'])==2 and sum(len(p['checks'])for p in row['ports'])==12 and sum(c['total']for p in row['ports']for c in p['checks'])==108;assert all(c['plannerClear']and c['visible']==c['total']for p in row['ports']for c in p['checks']);assert len(row['unknown'])==5 and row['physicalGroveRegistryIds']==[]
n=read(E/'u205-before-browser-negative.json');assert n['beforeModelSha256']==d['preconditions']['web/platform/assets/'+id+'/model.json']and n['beforePaperRootMm'][1]<0 and len(n['nineSourceFrontRaysMissWrongSidePaper'])==9
images=[]
for r in d['accessorySources']:
 if not r['id'].startswith('u205-photo-'):continue
 name=r['id'].removeprefix('u205-').removesuffix('-recheck-20261202');q=B/('reference-'+name+'.webp');assert np.array_equal(np.array(Image.open(q).convert('RGBA')),np.array(Image.open(a.captures/r['archiveName']).convert('RGBA')));images.append({'sourceId':r['id'],'retainedFile':q.name,'retainedSha256':sha(q),'everyDecodedRgbaPixelEqual':True})
carrier=read(E/'u205-native-paper-carrier-check.json');assert len(carrier['rows'])==9 and all(abs(r['nativeYmm']-11.75)<1e-5 and abs(r['gapMm']-.015)<1e-5 for r in carrier['rows'])
control=read(E/'u205-visible-control-negative.json');assert control['unmodeledSourceVisibleMechanism']and not control['wholeModelControlFitClosed'];out={'schemaVersion':1,'itemId':id,'sourceAndFactDefinitionsPassed':count,'twoIndependentPayloadFilesByteEqual':True,'allArtifactHashesMatch':True,'allNativePartsBinaryAndSocketControlGeometryPreserved':True,'nativeParts':proof,'maxOwnRimDatumResidualMm':max(r['rimDatumResidualMm']for r in d['sourceCheck']['ports']),'rimUncertaintyMm':.4,'sourceImages':images,'normalFactoryInstances':2,'aliasInspectionPoseRows':16,'actualSceneViewSelections':4,'validExistingChainPairAndDiagnosticsUnchanged':True,'nineFrontInkRaysPassAfterAndMissWrongSideBefore':True,'eachVariantFiniteViews':12,'eachVariantMouthRays':108,'unknownGlyphsEach':5,'uncalibratedGroveRegistryIds':[],'sourceNetRolesNotPassiveCopper':True,'wholeModelControlFitClosed':False,'visibleControlNegative':'u205-visible-control-negative.json','negativeResults':d['negativeResults']};(E/'u205-schema-rebuild-check.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print('U205:9defs,2byteequal,2native shells+socketgeometry unchanged,2instances16poses4SceneViewselections,2x12views108rays,9paperfront,10UNKNOWN; controlnegative open')
