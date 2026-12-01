#!/usr/bin/env python3
"""Validate an incremental original049 source/model checkpoint and its offline sources.

Catalog mutation, transport/firmware execution and optical acceptance are out of
scope. Schema resolution is local; this command never fetches remote sources.
"""
import argparse,datetime,hashlib,json,tempfile
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource

ROOT=Path(__file__).resolve().parents[1]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('--entries',type=Path,required=True)
ap.add_argument('--write',type=Path,required=True)
a=ap.parse_args()
schemas=ROOT/'web/platform/schemas'
registry=Registry().with_resources((p.name,Resource.from_contents(json.loads(p.read_text())))for p in schemas.glob('*.schema.json'))
candidate=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=registry,format_checker=FormatChecker())
knowledge=Draft202012Validator(json.loads((schemas/'knowledge.schema.json').read_text()),registry=registry,format_checker=FormatChecker())
entries=json.loads(a.entries.read_text());assert isinstance(entries,list)and 1<=len(entries)<=5,'One to five explicit checkpoint proposals required'
assert len({e['id']for e in entries})==len(entries) and len({e['sku']for e in entries})==len(entries),'Duplicate ID/SKU'
results=[]
def refs(obj,source_ids):
 if isinstance(obj,dict):
  for key,value in obj.items():
   if key in['sourceIds','summarySourceIds']:assert isinstance(value,list)and all(v in source_ids for v in value),f'Unknown source reference {value}'
   elif key=='sourceId':assert value in source_ids,f'Unknown source reference {value}'
   refs(value,source_ids)
 elif isinstance(obj,list):
  for value in obj:refs(value,source_ids)
for entry in entries:
 candidate.validate(entry);id=entry['id'];assert entry['model']['status']=='visual-only'
 assert entry['compatibility']['simulationSupport']=='unavailable'
 assert entry['knowledgeUrl']=='./knowledge/'+id+'.json'
 folder=ROOT/'web/platform/assets'/id;kpath=ROOT/'web/platform/knowledge'/(id+'.json')
 k=json.loads(kpath.read_text());knowledge.validate(k);assert k['id']==id and k['catalogId']==id and k['identity']['sku']==entry['sku']
 source_ids={s['id']for s in k['sources']};assert len(source_ids)==len(k['sources']);refs(k,source_ids)
 for source in k['sources']:
  if source['status']=='fetched':assert datetime.datetime.fromisoformat(source['fetchedAt'])<=datetime.datetime.fromisoformat(k['updatedAt']),'Acquisition chronology'
 meta=json.loads((folder/'model.json').read_text());plan=json.loads((folder/'model-plan.json').read_text());refs(meta,source_ids);refs(plan,source_ids)
 assert meta['id']==id and plan['id']==id and plan['sku']==entry['sku']
 assert meta['provenance']['sources']==k['sources'],'Knowledge/model provenance diverges'
 assert meta['connectorAnchors']['allowConnections']is False,'Unverified mating must not expose connection anchors'
 for filename,digest in meta['artifacts'].items():
  assert Path(filename).name==filename,'Only flat declared asset filenames permitted'
  assert sha(folder/filename)==digest,'Artifact hash mismatch: '+filename
 assert {p.name for p in folder.iterdir()if p.is_file()}==set(meta['artifacts'])|{'model.json','numeric-check.json'},'Undeclared or missing public asset'
 sources={s['id']:s for s in k['sources']};derivations=plan.get('photoCalibration',{}).get('publicImageDerivations',{});derivedfiles={v['file']:v for v in derivations.values()}
 for item in plan['retainedInputs']:
  path=folder/item['file'];assert sha(path)==item['sha256']
  if item['file']!='source-inputs.json':
   original=sources[item['sourceId']]
   if item['file']in derivedfiles:
    d=derivedfiles[item['file']];assert item['sourceId']==d['sourceId']and item['derivationId']==d['id'];assert d['sourceOriginalSha256']==original['sha256']and d['sha256']==sha(path)and d['bytes']==path.stat().st_size
    assert d['outsideDeclaredMasksChangedPixels']==0 and d['fillRgba'][3]==255 and d['opaqueRegions'];assert all(p['byteIdentical']and p['originalSelectedPixelsSha256']==p['publicSelectedPixelsSha256']for p in d['protectedTypeAndDate']);assert not(folder/original['archiveName']).exists(),'Private raw source must not be public'
   else:assert item['file']==original['archiveName']and sha(path)==original['sha256']and path.stat().st_size==original['bytes'],'Retained source receipt mismatch'
 for asset in k['assets']:
  if 'localUrl'in asset:
   filename=asset['localUrl'].removeprefix('./assets/'+id+'/');assert filename in meta['artifacts'];assert sha(folder/filename)==(derivedfiles[filename]['sha256']if filename in derivedfiles else sources[asset['sourceId']]['sha256'])
 numeric=json.loads((folder/'numeric-check.json').read_text());assert numeric['modelSha256']==sha(folder/'model.json')and numeric['sourceTrianglePreservation']=='passed'
 results.append(dict(id=id,sku=entry['sku'],modelSha256=sha(folder/'model.json'),knowledgeSha256=sha(kpath),planSha256=sha(folder/'model-plan.json'),sources=len(k['sources']),retainedInputs=len(plan['retainedInputs']),declaredArtifacts=len(meta['artifacts']),schema='passed',sourceReferences='passed',sourceReceiptsAndChronology='passed',publicFilesDeclared='passed',support='visual-only; guest unavailable'))
report=dict(schemaVersion='1',method='Incremental original049 public accessory schema items and knowledge schema via local Draft2020-12 registry/FormatChecker; all source IDs, acquisition chronology, retained-byte hashes/counts, artifact declarations and no unverified connected anchors. No network, optical fit, browser or guest behavior check.',entriesSha256=sha(a.entries),results=results)
a.write.parent.mkdir(parents=True,exist_ok=True);temporary=None
try:
 with tempfile.NamedTemporaryFile(dir=a.write.parent,prefix=a.write.name+'.',suffix='.pending',delete=False)as f:temporary=Path(f.name);f.write((json.dumps(report,indent=2)+'\n').encode())
 temporary.chmod(0o644);temporary.replace(a.write)
finally:
 if temporary is not None:temporary.unlink(missing_ok=True)
print('Incremental original049 candidate/knowledge schemas, source references, hashes and declarations passed')
