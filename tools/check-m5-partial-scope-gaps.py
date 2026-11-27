#!/usr/bin/env python3
"""Strict schemas/source graph and metadata-overlay offline bytes; no new geometry claim."""
import pathlib,json,hashlib,importlib.util,tempfile
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
R=pathlib.Path(__file__).resolve().parents[1];E=R/'docs/platform/evidence/m5-partial-scope-gaps';E.mkdir(parents=True,exist_ok=True);sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
spec=importlib.util.spec_from_file_location('builder',R/'tools/rebuild-m5-partial-scope-gaps.py');g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g);schemas={p.name:json.loads(p.read_bytes())for p in(R/'web/platform/schemas').glob('*.json')};reg=Registry().with_resources((n,Resource.from_contents(v))for n,v in schemas.items());kv=Draft202012Validator(schemas['knowledge.schema.json'],registry=reg,format_checker=FormatChecker());cv=Draft202012Validator(schemas['catalog.schema.json'],registry=reg,format_checker=FormatChecker());defs=json.loads((R/'docs/platform/research/m5-partial-scope-gap-updates.json').read_bytes());cv.validate(defs);assert len(defs['items'])==2;rows=[]
for id in g.IDS:
 A=R/'web/platform/assets'/id;D=R/'docs/platform/evidence'/id/'partial-scope-overlay';m=json.loads((A/'model.json').read_bytes());p=json.loads((A/'model-plan.json').read_bytes());base=json.loads((A/'scope-baseline-model.json').read_bytes());k=json.loads((R/'web/platform/knowledge'/(id+'.json')).read_bytes());kv.validate(k);ids={s['id']for s in k['sources']};assert len(ids)==len(k['sources']);assert all(set(f['sourceIds'])<=ids for f in k['facts']+k['unknowns']);sourcechecks=[]
 for s in k['sources']:
  if s.get('archiveName')and(A/s['archiveName']).is_file():assert sha(A/s['archiveName'])==s['sha256']and(A/s['archiveName']).stat().st_size==s['bytes'];sourcechecks.append({'id':s['id'],'file':s['archiveName'],'sha256':s['sha256']})
 audit=json.loads((R/'docs/platform/evidence'/id/'source-audit.json').read_bytes());assert audit['modelPlanSha256']==sha(A/'model-plan.json');assert p['scopeMetadataOverlay']['rebuildToolSha256']==sha(R/'tools/rebuild-m5-partial-scope-gaps.py');unchanged=[]
 for f,h in base['artifacts'].items():
  if f in['model.json','model-plan.json']:continue
  assert m['artifacts'][f]==h and sha(A/f)==h;unchanged.append({'file':f,'sha256':h})
 if 'model-plan.json'in base['artifacts']:assert sha(A/'scope-baseline-model-plan.json')==base['artifacts']['model-plan.json']
 for key in set(base)-{'artifacts','provenance','limitations','completeness'}:assert base[key]==m[key],key
 three=json.loads((D/'actual-three-comparison.json').read_bytes());assert three['modelSha256']==sha(A/'model.json');assert m['completeness']['fullIncludedProductModeled']is False;assert m['limitations'][0].startswith('PARTIAL');assert '未' in k['summary']
 expected=set(m['artifacts'])|{'model.json','model-plan.json'};files=[]
 with tempfile.TemporaryDirectory(prefix='m5-scope-overlay-')as t:
  out=pathlib.Path(t);g.build(id,A,out);assert {f.name for f in out.iterdir()if f.is_file()}==expected
  for f in sorted(expected):assert (A/f).read_bytes()==(out/f).read_bytes(),f;files.append({'file':f,'bytes':(out/f).stat().st_size,'sha256':sha(out/f)})
 row={'schemaVersion':'1','id':id,'baselineCommit':p['scopeMetadataOverlay']['baselineCommit'],'baselineModelSha256':p['scopeMetadataOverlay']['baselineModelSha256'],'modelSha256':sha(A/'model.json'),'geometrySha256':m['artifacts'][m['binary']],'modelPlanSha256':sha(A/'model-plan.json'),'knowledgeSha256':sha(R/'web/platform/knowledge'/(id+'.json')),'geometryChanged':False,'everyOldNonMetadataArtifactByteIdentical':unchanged,'currentSourceHashChecks':sourcechecks,'strictKnowledge':{'draft':'2020-12','FormatChecker':True,'Registry':True,'errors':0,'schemaSha256':sha(R/'web/platform/schemas/knowledge.schema.json')},'metadataOfflineRebuild':{'completeFiles':files,'allBytesEqual':True,'scope':'Metadata overlay retains existinggeometry buffers; not a new nativeCADretessellation.'},'actualThreeComparison':{'meshes':three['actualMeshCount'],'states':three['statesChecked'],'equalitySha256':three['rendererFieldsEqualitySha256']},'completeness':m['completeness'],'limits':'Only scope/source metadata changes; no new cell/coax geometry, no hiddenfit, no routing/behavior/guest/GPU/hardware acceptance.'};write(D/'verification.json',row);write(R/'docs/platform/evidence'/id/'verification.json',row);rows.append({'id':id,'modelSha256':row['modelSha256'],'modelPlanSha256':row['modelPlanSha256'],'geometrySha256':row['geometrySha256'],'unchangedArtifacts':len(unchanged),'offlineFiles':len(files),'actualMeshes':three['actualMeshCount'],'newGeometry':False,'newCatalogTargets':0,'strictErrors':0})
write(E/'verification-summary.json',{'schemaVersion':'1','rows':rows,'strictCandidateCatalogErrors':0,'noSharedCatalogOrKnowledgeIndexChange':True});print(json.dumps(rows,indent=2))
