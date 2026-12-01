#!/usr/bin/env python3
"""K116-only portable post-curation: exact acquisition aliases -> active KB IDs.

Frozen producer/model/plan/CAD/bin/texture/CPU bytes are never modified. Original
KB and complete raw measurement JSON remain inactive archives. Unknown active
refs are rejected, not exempted as arbitrary raw values. No geometry/rerender.
"""
import argparse,copy,gzip,hashlib,json
from pathlib import Path
import jsonschema
ROOT=Path(__file__).resolve().parents[1];ID='m5stack-base-ac-power-k116';BASE_KB_SHA='dc07b26593501195134a52b293258a4c4613fd75a02704f34755d9e108761b86';MODEL_SHA='183d4ed141f7c01ab335c220bc471a384d2239175657af52bf5ffe4cb0fd18dd'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def encoded(v):return(json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
def canon(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def snapshot(folder):return{p.name:sha(p)for p in sorted(folder.iterdir())if p.is_file()}
def reference_key(k):return k in['sourceId','sourceIds']or k.endswith('SourceId')or k.endswith('SourceIds')
def normalize(value,known,aliases,path='',changes=None):
 changes=[]if changes is None else changes
 if isinstance(value,dict):
  out={}
  for key,item in value.items():
   target=path+'/'+key
   if reference_key(key):
    def ref(old,p):
     if not isinstance(old,str):raise ValueError('Non-string active source ref '+p)
     new=old if old in known else aliases.get(old)
     if new not in known:raise ValueError('Unknown active source ref '+p+':'+old)
     if new!=old:changes.append(dict(path=p,original=old,canonical=new))
     return new
    out[key]=[ref(x,target+'/'+str(i))for i,x in enumerate(item)]if isinstance(item,list)else ref(item,target)
   else:out[key]=normalize(item,known,aliases,target,changes)
  return out
 if isinstance(value,list):return[normalize(x,known,aliases,path+'/'+str(i),changes)for i,x in enumerate(value)]
 return value
def leaves(value,path=''):
 if isinstance(value,dict):
  for key,item in value.items():yield from leaves(item,path+'/'+key)
 elif isinstance(value,list):
  for i,item in enumerate(value):yield from leaves(item,path+'/'+str(i))
 else:yield path,(type(value).__name__,value)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--source-root',type=Path,default=ROOT);p.add_argument('--original',type=Path);p.add_argument('--output',type=Path);p.add_argument('--receipt',type=Path);p.add_argument('--raw-full',type=Path);p.add_argument('--raw-port',type=Path);a=p.parse_args();root=a.source_root.resolve();asset=root/'web/platform/assets'/ID;evidence=root/'docs/platform/evidence/accessory-resume-original042/K116';correction=evidence/'kb-namespace-correction';original=a.original or correction/'fef-original-knowledge.inactive.json.gz';output=a.output or root/'web/platform/knowledge'/str(ID+'.json');receipt=a.receipt or correction/'namespace-receipt.json'
 raw=gzip.decompress(original.read_bytes());assert hashlib.sha256(raw).hexdigest()==BASE_KB_SHA,'Use exact immutable original fixture';old=json.loads(raw);plan=json.load(open(asset/'model-plan.json'));fef=json.load(open(evidence/'final-manifest.json'));cpu=json.load(open(evidence/'cpu-final/cpu-final-binding.json'));beforeAssets=snapshot(asset);beforeCpu=snapshot(evidence/'cpu-final');assert sha(asset/'model.json')==MODEL_SHA==fef['modelSha256']==cpu['full']['modelSha256']==cpu['portCamera']['modelSha256'];assert beforeAssets==json.load(open(evidence/'offline-every-output.json'))['files'];assert len(beforeAssets)==23
 for source in fef['frozenProducers']:assert sha(root/source['file'])==source['sha256'],('Frozenproducer changed',source['file'])
 known={s['id']for s in old['sources']};aliases={}
 for s in plan['provenance']['sources']:
  oldid=s['originalAcquisitionId'];newid=s['id'];assert newid in known;assert oldid not in aliases or aliases[oldid]==newid;aliases[oldid]=newid
 changes=[];new=normalize(old,known,aliases,changes=changes);assert len(changes)==5,changes
 archivePath='docs/platform/evidence/accessory-resume-original042/K116/kb-namespace-correction/namespace-receipt.json';new['facts'][8]['notes']='Active measurement source references normalized through exact frozen originalAcquisitionId aliases. Full original KB and acquisition measurement JSON are preserved as inactive archives in '+archivePath+'. Geometry, hardware values, source facts, time and all render inputs remain unchanged.'
 oldLeaves=dict(leaves(old));newLeaves=dict(leaves(new));allowed={c['path']for c in changes}|{'/facts/8/notes'};changed=[];unchanged=0
 for path in sorted(oldLeaves.keys()|newLeaves.keys()):
  if oldLeaves.get(path)!=newLeaves.get(path):assert path in allowed,('Non-reference hardware/data changed',path);changed.append(path)
  else:unchanged+=1
 assert set(changed)==allowed
 # Boundary proof: an unknown nested alias cannot become accepted by this tool.
 broken=copy.deepcopy(old);broken['facts'][8]['value']['raisedBlackHeads']['sourceIds'][0]='unlisted-acquisition-id';rejected=False
 try:normalize(broken,known,aliases)
 except ValueError:rejected=True
 assert rejected
 active=[]
 def collect(x,path=''):
  if isinstance(x,dict):
   for k,v in x.items():
    if reference_key(k):active.extend([dict(path=path+'/'+k+'/'+str(i),id=z)for i,z in enumerate(v)]if isinstance(v,list)else[dict(path=path+'/'+k,id=v)])
    else:collect(v,path+'/'+k)
  elif isinstance(x,list):
   for i,z in enumerate(x):collect(z,path+'/'+str(i))
 collect(new);assert all(x['id']in known for x in active)
 schema=json.load(open(root/'web/platform/schemas/knowledge.schema.json'));errors=list(jsonschema.Draft202012Validator(schema,format_checker=jsonschema.FormatChecker()).iter_errors(new));assert not errors,[(list(e.path),e.message)for e in errors]
 data=encoded(new);digest=hashlib.sha256(data).hexdigest()
 if output.exists():assert sha(output)in[BASE_KB_SHA,digest],'Refuse to overwrite unrelated KB edits'
 rawPng=[]
 for kind,folder in [('full',a.raw_full),('portCamera',a.raw_port)]:
  if folder:
   for view in cpu[kind]['views']:
    file=folder/view['file'];assert sha(file)==view['sha256'];rawPng.append(dict(file=view['file'],sha256=sha(file),bytes=file.stat().st_size))
 if a.raw_full and a.raw_port:assert len(rawPng)==15
 output.parent.mkdir(parents=True,exist_ok=True);output.write_bytes(data)
 assert snapshot(asset)==beforeAssets and snapshot(evidence/'cpu-final')==beforeCpu
 for kind,folder in [('full',a.raw_full),('portCamera',a.raw_port)]:
  if folder:
   for view in cpu[kind]['views']:assert sha(folder/view['file'])==view['sha256']
 report=dict(schemaVersion='1',sku='K116',status='KB-only active namespace correction, no model/CPU change',originalKnowledgeSha256=BASE_KB_SHA,currentKnowledgeSha256=digest,originalFixture=dict(file=original.name,sha256=sha(original),uncompressedSha256=BASE_KB_SHA,role='inactive historical KB archive only'),aliasAuthority='Only frozenmodel-plan provenance.sources[].originalAcquisitionId -> id with canonical source declared in this exact KB; no pattern replacement/unknown exemption.',exactAliases=aliases,referenceChanges=changes,addedMetadataOnly=['/facts/8/notes'],everyOtherLeafUnchangedCount=unchanged,nonReferenceHardwareValuesUnchanged=True,originalKbMeasurementJson=canon(old['facts'][8]['value']),originalModelPlanMeasurementJson=canon(plan['freshMeasurement']),archiveNamespaceContract='The two serialized JSON strings above preserve complete raw acquisition objects/IDs as inactive evidence, not active knowledge references. All active refs in current KB must be canonical and are recursively checked.',activeCanonicalReferences=active,unknownNestedAliasNegativeRejected=rejected,strictDraft202012=True,formatChecker=True,errors=[],frozenModelSha256=MODEL_SHA,frozenPlanSha256=sha(asset/'model-plan.json'),frozenGeometrySha256=sha(asset/'geometry.bin'),assetsBeforeAfterIdentical=beforeAssets,cpuEvidenceBeforeAfterIdentical=beforeCpu,currentCompleteCpuInputSha256=cpu['full']['completeActualCpuInputSha256'],currentPortCpuInputSha256=cpu['portCamera']['completeActualCpuInputSha256'],rawPngBeforeAfterIdentical=rawPng,rawPngVerifiedCount=len(rawPng),historicalFefFinalManifestSha256=sha(evidence/'final-manifest.json'),generatorUnchanged=True,rerendered=False,scope='No geometry/hardware/sourceURL/sourceSHA/time/UV/material/pose/guest/browser/hardwarevalidation change; originalfefreport/CPU preserved byte-for-byte.')
 receipt.parent.mkdir(parents=True,exist_ok=True);receipt.write_bytes(encoded(report));print('K116 KB-only:',len(changes),'precisealiases;',unchanged,'otherleaves identical;',len(rawPng),'rawPNG unchanged; newKB',digest)
if __name__=='__main__':main()
