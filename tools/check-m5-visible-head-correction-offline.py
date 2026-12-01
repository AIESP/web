#!/usr/bin/env python3
"""Corrected metal-face schema/own-source/native-preservation and all-file offline overlay checks."""
import argparse,hashlib,importlib.util,json,pathlib,tempfile
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('id');a=p.parse_args();A=R/'web/platform/assets'/a.id;D=R/'docs/platform/evidence'/a.id/'head-visible-face-correction';sha=lambda b:hashlib.sha256(b).hexdigest();mb=(A/'model.json').read_bytes();m=json.loads(mb);recipe=json.loads((A/'legacy-a-visual-recipe.json').read_bytes());kb=(R/'web/platform/knowledge'/(a.id+'.json')).read_bytes();k=json.loads(kb);schemas={p.name:json.loads(p.read_bytes())for p in(R/'web/platform/schemas').glob('*.json')};reg=Registry().with_resources((n,Resource.from_contents(v))for n,v in schemas.items());Draft202012Validator(schemas['knowledge.schema.json'],registry=reg,format_checker=FormatChecker()).validate(k);own={s['id']for s in m['provenance']['sources']};known={s['id']for s in k['sources']};assert len(known)==len(k['sources'])and len(own)==len(m['provenance']['sources'])
def refs(d,ids):
 if isinstance(d,dict):
  if 'sourceIds'in d:assert set(d['sourceIds'])<=ids,(d.get('id'),set(d['sourceIds'])-ids)
  for v in d.values():refs(v,ids)
 elif isinstance(d,list):
  for v in d:refs(v,ids)
refs(k,known);refs(m,own)
for s in recipe['newSources']:
 b=(A/s['archiveName']).read_bytes();assert sha(b)==s['sha256']and len(b)==s['bytes'];assert s['archiveName']in m['artifacts'],'Everynewsourcefile mustbeincludedinofflinepacket'
for f,h in m['artifacts'].items():assert sha((A/f).read_bytes())==h
assert sha((A/'geometry.bin').read_bytes())==recipe['geometrySha256'];assert sha((A/'source.stl').read_bytes())==recipe['sourceStlSha256'];old=json.loads((A/'legacy-a-baseline-model.json').read_bytes());expectedParts=json.loads(json.dumps(old['parts']));
for t in recipe.get('generatedPartTranslations',[]):
 part=next(q for q in expectedParts if q['name']==t['id']);assert part.get('sourceComponent')is None
 part['boundsMm']=[[v+d for v,d in zip(b,t['translationMm'])]for b in part['boundsMm']]
 if part.get('texture',{}).get('projection')=='xy':part['texture']['boundsMm']=[v+t['translationMm'][i%2]for i,v in enumerate(part['texture']['boundsMm'])]
assert expectedParts==m['parts'];
if recipe.get('generatedPartTranslations'):
 original=(A/recipe['nativeBufferInput']).read_bytes();current=(A/'geometry.bin').read_bytes();assert sha(original)==recipe['baselineGeometrySha256'];assert len(original)==len(current)
 for part in old['parts']:
  if part.get('sourceComponent')is not None:
   start=part['byteOffset'];end=start+part['vertexCount']*24;assert original[start:end]==current[start:end],'ManufacturerCADrangechanged'
assert old.get('connectorAnchors',[])==m.get('connectorAnchors',[]);expectedDerived=json.loads(json.dumps(old.get('derivedParts',[])));
for d in expectedDerived:
 if d['id']=='pcb-main':d['geometry'].update(recipe.get('pcbLabelOverrides',{}))
for override in recipe.get('derivedOverrides',[]):
 d=next(d for d in expectedDerived if d['id']==override['id'])
 for key,value in override.items():
  if key=='geometry':d['geometry'].update(value)
  elif key!='id':d[key]=value
expectedDerived.extend(recipe.get('additionalDerivedParts',[]));assert expectedDerived==m.get('derivedParts',[]),'Only declared visualoverrides/additions and explicitPCBlabel maychange derivedcontracts';assert m['referencePhotos']==old['referencePhotos'];assert m['provenance']['sources'][:len(old['provenance']['sources'])]==old['provenance']['sources'];oldK=json.loads((A/'legacy-a-baseline-knowledge.json').read_bytes());assert k['sources'][:len(oldK['sources'])]==oldK['sources'];assert k['facts'][:len(oldK['facts'])]==oldK['facts'];assert {n:v for n,v in k.items()if n not in['sources','facts','updatedAt']}=={n:v for n,v in oldK.items()if n not in['sources','facts','updatedAt']};catalog=json.loads((R/'web/platform/catalog/accessories.json').read_bytes());entry=next(e for e in catalog['items']if e['id']==a.id);assert entry['model']==recipe['baselineCatalogBehavior'];assert sha((R/'docs/platform/evidence'/a.id/'legacy-a/native-face-check.json').read_bytes())==recipe['rawStlFacetProofSha256'];assert json.loads((R/'docs/platform/evidence'/a.id/'legacy-a/native-face-check.json').read_bytes())['geometrySha256']==recipe['geometrySha256'];s=importlib.util.spec_from_file_location('builder',R/'tools'/recipe.get('builderFile','rebuild-m5-legacy-visual-review.py'));g=importlib.util.module_from_spec(s);s.loader.exec_module(g)
checks=[]
with tempfile.TemporaryDirectory(prefix='legacyvisual-offline-')as temp:
 out=pathlib.Path(temp)/'output';rebuiltK=g.build(A,out);expected=set(m['artifacts'])|{'model.json','model-plan.json'};assert {p.name for p in out.iterdir()if p.is_file()}==expected
 for f in sorted(expected):
  b=(out/f).read_bytes();assert b==(A/f).read_bytes(),f;checks.append({'file':f,'sha256':sha(b),'bytes':len(b)})
 assert g.encoded(rebuiltK)==kb
actual=json.loads((D/'actual-scene-check.json').read_bytes());port=json.loads((D/'port-ownership-check.json').read_bytes());assert actual['modelSha256']==port['modelSha256']==sha(mb);report={'schemaVersion':'1','id':a.id,'checkerSha256':sha(pathlib.Path(__file__).read_bytes()),'modelSha256':sha(mb),'geometrySha256':recipe['geometrySha256'],'knowledgeSha256':sha(kb),'strictDraft202012KnowledgeFormatChecker':'passed','knowledgeSchemaSha256':sha((R/'web/platform/schemas/knowledge.schema.json').read_bytes()),'nestedOwnSourceReferences':'passed','existingCatalogBehaviorModelId':entry['model']['id'],'nativeBuffersAndPartContracts':'ManufacturerCADranges/IDs unchanged; explicitgeneratedpaper translation iflisted','generatedPartTranslations':recipe.get('generatedPartTranslations',[]),'offlineAllAssetFiles':len(checks),'offlineKnowledgeByteIdentical':True,'method':'Current frozen visualoverlay builder, emptyoutput directory, fullfilename set and everyassetbyte+KBbyte compared. SourceverifiednativeCADranges intentionally carried unchanged, not retessellated; explicitlylisted generatedpaper translations rebuilt deterministically from immutable baseline. Independent rawSTLfacet map proves native CADidentity. No network/privatehistory. NewactualThree receipts bind current metadataSHA, rawfacetproof binds sameimmutable geometrySHA.','checks':checks};(D/'strict-offline-check.json').write_text(json.dumps(report,indent=2)+'\n');print(a.id,len(checks),'assets + KB offlinebyteexact; strictschema/ownrefs/nativebehaviorcontract passed')
