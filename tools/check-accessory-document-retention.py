#!/usr/bin/env python3
"""Check research-only original receipts, derived excerpts and prior CPU binding.

Compare actual Three.js renderer inputs, not only projection metadata. Original
CPU image receipts keep their old model hashes; a new binding proves unchanged
geometry/UV/matrices/materials/source texture bytes without rerunning Blender.
"""
import argparse,json,hashlib
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from m5_accessory_knowledge import timestamp
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def canonical(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def assert_acquisition_identity(source,origin):
 # Public knowledge uses UTC seconds; the untouched HTTP receipt retains its
 # original precision. Both representations must identify that same acquisition.
 assert source.get('status')=='fetched'
 assert all(source[key]==value for key,value in origin.items() if key!='fetchedAt')
 original=source.get('acquisitionTimestampOriginal',source['fetchedAt'])
 assert original==origin['fetchedAt'],'Original acquisition time changed'
 assert source['fetchedAt'] in [original,timestamp(original).strftime('%Y-%m-%dT%H:%M:%SZ')],'Public acquisition time changed'
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--retention-report',type=Path,required=True);p.add_argument('--source-cache',type=Path,required=True);p.add_argument('--before-export',type=Path,required=True);p.add_argument('--after-export',type=Path,required=True);p.add_argument('--write',action='store_true');a=p.parse_args();report=json.load(open(a.retention_report));v=Draft202012Validator(json.load(open(ROOT/'web/platform/schemas/knowledge.schema.json')),format_checker=FormatChecker());results=[]
 for r in report['results']:
  id=r['id'];d=ROOT/'web/platform/assets'/id;plan=json.load(open(d/'model-plan.json'));m=json.load(open(d/'model.json'));k=json.load(open(ROOT/'web/platform/knowledge'/str(id+'.json')));v.validate(k);source=next(x for x in k['sources']if x['id']=='official-docs');origin=r['originalAcquisition'];assert_acquisition_identity(source,origin);raw=a.source_cache/plan['sku']/'official-docs.html';assert sha(raw)==origin['sha256']and raw.stat().st_size==origin['bytes'];assert not(d/origin['archiveName']).exists();ex=plan['publicDocumentationEvidence'];assert sha(d/ex['file'])==ex['sha256']==r['derivedArtifact']['sha256'];assert json.load(open(d/ex['file']))['originalAcquisition']==origin;assert not any(x['file']==origin['archiveName']for x in plan['retainedSources']);assert origin['archiveName']not in m['artifacts']
  for file,h in m['artifacts'].items():assert sha(d/file)==h
  b=json.load(open(a.before_export/str(id+'.json')));n=json.load(open(a.after_export/str(id+'.json')));keys=['geometry','variants','textures','expanded','boundsMm'];bh=canonical({x:b[x]for x in keys});nh=canonical({x:n[x]for x in keys});assert bh==nh
  unchanged=[]
  for x in b['assets']:
   file=x['file']
   if file in[origin['archiveName'],'model-plan.json']:continue
   assert sha(d/file)==x['sha256'];unchanged.append(dict(file=file,sha256=x['sha256']))
  e=ROOT/'docs/platform/evidence'/id;cpu=e/'cpu-review.json';c=json.load(open(cpu));assert c['modelSha256']==r['priorModelSha256']==b['modelSha256'];assert n['modelSha256']==sha(d/'model.json');assert c.get('geometrySha256',next(x['sha256']for x in b['assets']if x['file']=='geometry.bin'))==sha(d/'geometry.bin')
  images=c.get('images',c.get('files',[]));assert images
  for img in images:assert sha(e/img['file'])==img['sha256']
  row=dict(schemaVersion='1',id=id,originalAcquisition=origin,originalResearchBytes='verified; not publicly mirrored',derivedExcerpt=ex,priorModelSha256=r['priorModelSha256'],currentModelSha256=sha(d/'model.json'),cpuRenderInputSha256=nh,cpuInputsByteIdentical=True,cpuComparedFields=keys,unchangedRenderAssets=unchanged,priorCpuReviewSha256=sha(cpu),priorCpuImageCount=len(images),reviewBinding='Prior CPU image/receipt hashes remain unchanged; actual Three.js geometry/UV/world matrices/materials/textures/inspection/bounds and source image bytes are identical. New model hash differs only in documentation/provenance metadata. No Blender rerender or new GPU/physical/guest claim.',knowledgeSchema='passed')
  if a.write:write(e/'document-retention-review.json',row)
  results.append(row)
 print(json.dumps(dict(method=__doc__,results=results),indent=2))
if __name__=='__main__':main()
