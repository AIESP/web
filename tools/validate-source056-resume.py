#!/usr/bin/env python3
"""Validate restored056 on real047 without rewriting original receipts/CPU.
OriginalHTTP identity is frozen; explicit publicderivatives are checked asderivatives,
never called freshlyfetched rawbodies. Frozen source/input equality is checked; originalrawscene packet is notretained, so historicalCPU stays reference untilfreshreview.
"""
import argparse,datetime,hashlib,json,re,importlib.metadata
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-base26-proto-k026b','m5stack-module-rs232f-m130']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def canon(s):return re.sub('[^a-z0-9-]','-',s.lower())
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--offline',type=Path,required=True);ap.add_argument('--write',type=Path,required=True);ap.add_argument('--fresh-binding',type=Path);a=ap.parse_args();schema=ROOT/'web/platform/schemas';registry=Registry().with_resources((p.name,Resource.from_contents(json.load(open(p))))for p in schema.glob('*.json'));catalog=json.load(open(ROOT/'research/batch56-entries.json'));Draft202012Validator(json.load(open(schema/'catalog.schema.json')),registry=registry,format_checker=FormatChecker()).validate(catalog);kv=Draft202012Validator(json.load(open(schema/'knowledge.schema.json')),registry=registry,format_checker=FormatChecker());rows=[]
 for entry in catalog['items']:
  id=entry['id'];assert id in IDS;folder=ROOT/'web/platform/assets'/id;plan=json.load(open(folder/'model-plan.json'));meta=json.load(open(folder/'model.json'));kbpath=ROOT/'web/platform/knowledge'/str(id+'.json');kb=json.load(open(kbpath));kv.validate(kb);sources={s['id']:s for s in kb['sources']};assert len(sources)==len(kb['sources']);rawArchive=[];derivativeArchive=[]
  for s in sources.values():
   assert s['status']=='fetched'and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ',s['fetchedAt']);assert datetime.datetime.fromisoformat(s['fetchedAt'])<=datetime.datetime.fromisoformat(kb['updatedAt'])
  for asset in kb['assets']:
   source=sources[asset['sourceId']];assert asset['url']==source['url'];local=ROOT/'web/platform'/asset['localUrl'];assert local.is_file();actual=sha(local)
   if actual==source['sha256']:assert local.stat().st_size==source['bytes'];rawArchive.append(asset['sourceId'])
   else:
    original=next((s for s in plan['provenance']['sources']if canon(s['id'])==asset['sourceId']),None)
    if original:
     d=plan['sourceArchives'].get(original['id'])or plan['sourceArchives'].get(original.get('acquisitionIdOriginal'));assert d and actual==d['sha256']and d['originalHttpSha256']==source['sha256']and d['originalBytes']==source['bytes'];assert actual in source.get('notes','')
    else:
     assert asset['sourceId']=='qwiic-spec';archived=json.load(open(local))['originalAcquisition'];assert all(archived[k]==source[k]for k in['url','sha256','bytes','fetchedAt']);assert actual in source['notes']
    derivativeArchive.append({'sourceId':asset['sourceId'],'originalHttpSha256':source['sha256'],'publicArchiveSha256':actual,'scope':'Originalacquisitionidentityfromprotectedreceipt; publicderivativebyteschecked. OriginalrawHTTPbody not claimedfreshlyrefetched/revalidated.'})
  def refs(node):
   if isinstance(node,list):
    for v in node:refs(v)
   elif isinstance(node,dict):
    for k,v in node.items():
     if k=='sourceIds':assert all(canon(s)in sources for s in v),(id,v)
     elif k=='sourceId'and v is not None:assert canon(v)in sources,(id,v)
     else:refs(v)
  refs(kb);refs(plan)
  cpu=json.load(open(ROOT/'docs/platform/evidence'/id/'cpu-review.json'));assert sha(folder/'model.json')==cpu['modelSha256'];code=[]
  for file,expected in cpu['codeSha256'].items():assert sha(ROOT/file)==expected,file;code.append({'file':file,'sha256':expected,'same':True})
  assetRows=[]
  for file,expected in meta['artifacts'].items():assert sha(folder/file)==expected;assert(folder/file).read_bytes()==(a.offline/id/file).read_bytes();assetRows.append({'file':file,'sha256':expected,'bytes':(folder/file).stat().st_size})
  assert(folder/'model.json').read_bytes()==(a.offline/id/'model.json').read_bytes();textureRows=[]
  for t in meta['textures']:
   image=Image.open(folder/t['file']).convert('RGBA');textureRows.append({'file':t['file'],'artifactSha256':sha(folder/t['file']),'rgbaSha256':hashlib.sha256(image.tobytes()).hexdigest(),'size':list(image.size)})
  for record in cpu['curated']:assert sha(ROOT/'docs/platform/evidence'/id/record['file'])==record['sha256']
  fresh=json.load(open(ROOT/'docs/platform/evidence/source056-resume-20261128'/id/'assembly-check.json'));assert fresh['modelSha256']==cpu['modelSha256'];assert entry['model']['status']=='visual-only'and entry['compatibility']['simulationSupport']=='unavailable'
  if id.endswith('k026b'):assert entry['summary'].startswith(plan['limitations'][0]);assert plan['modelCompleteness']['fullIncludedProductModeled']is False;assert plan['omittedComponents'][0]['kind']=='functional-component'
  rows.append({'id':id,'modelSha256':cpu['modelSha256'],'geometrySha256':meta['artifacts']['geometry.bin'],'knowledgeSha256':sha(kbpath),'strictSchema':'Draft2020-12+FormatChecker passed','sourceRefs':len(sources),'rawArchivedIdentityChecks':len(rawArchive),'explicitPublicDerivatives':derivativeArchive,'assetRows':assetRows,'offlineCompared':len(assetRows)+1,'protectedRendererCodeIdentity':code,'texturePixelInputs':textureRows,'presentationSha256':hashlib.sha256(json.dumps(meta['presentation'],sort_keys=True).encode()).hexdigest(),'partsAndDerivedSha256':hashlib.sha256(json.dumps([meta['parts'],meta['derivedParts']],sort_keys=True).encode()).hexdigest(),'freshActualThreePins':fresh['cavityContactRays']['total'],'historicalActualThreeSceneSha256':cpu['actualThreeSceneSha256'],'originalFullScenePacketAvailable':False,'CPUReuse':'Historical28CPUonly, originaltimestamps/modelhashes retained. Exact82files/21sourcehashes/numericversions pass, but no literalold/newcompleteexportarray comparison canbeclaimed withoutoriginalfullscene packet. Current047actualloadercontact/Box3/resetpasses; fresh28frames pendingbefore currentCPUacceptance. No guestacceptance.'})
 report={'schemaVersion':'1','checkedAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'protectedSourceCommit':'8e023d1d8a31f82bd91f87bb0e2f492594de2e9b','currentBaseCommit':'9110fbb3614594c79d23c9ab2c6dc45d699f2946','basePolicy':'133exactnetnewfiles, not a recreationofold094cwholebase. No catalog/indexwrites ornewcredituntilpublisherregisters5.','records':rows,'offlineCompared':sum(r['offlineCompared']for r in rows),'historicalCPUImagesRetained':28,'currentCPUImagesRendered':0,'currentCPUAcceptance':'Pendingfresh28review; historicalreferenceonly, not fullinputliteralcomparison','currentActualThreePins':sum(r['freshActualThreePins']for r in rows),'versions':{p:importlib.metadata.version(p)for p in['numpy','opencv-python-headless','Pillow','trimesh','shapely','jsonschema','cadquery','cadquery-ocp']}};
 if a.fresh_binding:
  fresh=json.load(open(a.fresh_binding));assert fresh['currentBaseCommit']==report['currentBaseCommit']and fresh['currentCPUImagesRendered']==28;packet=a.fresh_binding.parent/fresh['inputPacket']['file'];assert sha(packet)==fresh['inputPacket']['sha256'];assert {r['id']:r['modelSha256']for r in fresh['models']}=={r['id']:r['modelSha256']for r in rows}
  for frame in fresh['frames']:assert sha(a.fresh_binding.parent/'frames'/frame['file'])==frame['sha256']
  report.update(currentCPUImagesRendered=28,currentCPUAcceptance=fresh['currentCPUAcceptance'],freshBinding={'file':str(a.fresh_binding.relative_to(ROOT))if a.fresh_binding.is_absolute()else str(a.fresh_binding),'sha256':sha(a.fresh_binding)})
  for row in rows:row['CPUReuse']='Historical28 retained immutable; current acceptance uses newly rendered actual047 complete scene packet and 28 fresh frames bound by freshBinding, not legacy input equality.'
 a.write.parent.mkdir(parents=True,exist_ok=True);a.write.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({k:report[k]for k in['offlineCompared','historicalCPUImagesRetained','currentCPUAcceptance','currentActualThreePins','versions']}))
if __name__=='__main__':main()
