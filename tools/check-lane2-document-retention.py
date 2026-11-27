#!/usr/bin/env python3
"""Bind unchanged historical CPU review to source-only metadata changes.

Checks actual Three geometry/UV/world matrices/material variants/texture inputs,
original HTTP receipt identity and separately hashed derived excerpts. Historical
CPU records/images are not edited or presented as newly rendered acceptance.
"""
import argparse,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def canonical(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--report',type=Path,required=True);p.add_argument('--source-cache',type=Path,required=True);p.add_argument('--before-export',type=Path,required=True);p.add_argument('--after-export',type=Path,required=True);p.add_argument('--prior-cpu-report',type=Path,required=True);p.add_argument('--output',type=Path,required=True);o=p.parse_args();report=json.load(open(o.report));cpu=json.load(open(o.prior_cpu_report));rows=[];keys=['geometry','variants','textures','expanded','boundsMm'];curated=[dict(file=p.name,sha256=sha(p),bytes=p.stat().st_size,role='source-drawing-crop'if'drawing'in p.name else'cpu-contact-port-sheet-or-detail')for p in sorted(o.prior_cpu_report.parent.iterdir())if p.suffix in['.jpg','.png']]
 for r in report['results']:
  id=r['id'];d=ROOT/'web/platform/assets'/id;plan=json.load(open(d/'model-plan.json'));m=json.load(open(d/'model.json'));k=json.load(open(ROOT/'web/platform/knowledge'/str(id+'.json')));origin=r['originalAcquisition'];source=next(s for s in k['sources']if s['id']=='docs');assert all(source[key]==origin[key]for key in origin);cache=o.source_cache/plan['sku']/'docs.html';assert sha(cache)==origin['sha256']and cache.stat().st_size==origin['bytes'];http=json.load(open(str(cache)+'.receipt.json'));assert all(http[key]==origin[key]for key in['url','resolvedUrl','fetchedAt','sha256','bytes']);assert not(d/origin['archiveName']).exists();ex=plan['publicDocumentationEvidence'];assert sha(d/ex['file'])==ex['sha256'];assert json.load(open(d/ex['file']))['originalAcquisition']==origin;assert origin['archiveName']not in m['artifacts'];assert not any(x['file']==origin['archiveName']for x in plan['retainedSources'])
  for file,h in m['artifacts'].items():assert sha(d/file)==h,(id,file)
  b=json.load(open(o.before_export/str(id+'.json')));a=json.load(open(o.after_export/str(id+'.json')));bh=canonical({x:b[x]for x in keys});ah=canonical({x:a[x]for x in keys});assert bh==ah,(id,'actual CPU input changed');historical=next(x for x in cpu['models']if x['id']==id);assert historical['modelSha256']==r['priorModelSha256']==b['modelSha256'];assert a['modelSha256']==sha(d/'model.json');assert len(historical['renders'])>0
  unchanged=[]
  for asset in b['assets']:
   if asset['file']in[origin['archiveName'],'model-plan.json']:continue
   assert sha(d/asset['file'])==asset['sha256'],(id,asset['file']);unchanged.append(dict(file=asset['file'],sha256=asset['sha256']))
  views=list(historical['renders']);detail=cpu.get('detail')
  if isinstance(detail,dict)and detail.get('id')==id:
   assert detail['modelSha256']==r['priorModelSha256'];views+=detail['renders']
  rows.append(dict(id=id,sku=plan['sku'],originalAcquisition=origin,originalResearchHttpBytesAndReceipt='verified identical',derivedExcerpt=ex,priorModelSha256=r['priorModelSha256'],currentModelSha256=sha(d/'model.json'),actualThreeCpuInputSha256=ah,cpuInputsByteIdentical=True,comparedActualFields=keys,unchangedRenderAssets=unchanged,priorCpuReviewSha256=sha(o.prior_cpu_report),historicalCpuViewCount=len(views),historicalCpuViewNames=views,reviewBinding='Original CPU modelhash/viewnames and curated image bytes remain historical and unchanged; actualThree CPU input equality supports reuse, no new Blender/browser/GPU/guest/1:1 acceptance.',individualPngRetention='Ordinary historical single-view PNGs are reproducible scratch and no longer retained; not rehashed or claimed newly verified. Retained contact/port/detail PNG or JPG and source crops are independently hashed with roles.'))
 result=dict(schemaVersion='1',method=__doc__,results=rows,historicalCpuViewCount=sum(r['historicalCpuViewCount']for r in rows),priorCpuReviewSha256=sha(o.prior_cpu_report),retainedCuratedImages=curated);o.output.parent.mkdir(parents=True,exist_ok=True);o.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('ActualThree CPU input identity:',len(rows),'models,',result['historicalCpuViewCount'],'historical views,',len(curated),'retained curated sheets')
if __name__=='__main__':main()
