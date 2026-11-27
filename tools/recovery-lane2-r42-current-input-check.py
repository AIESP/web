#!/usr/bin/env python3
"""Verify current post-Mbus new67-view identity without /tmp or old Git objects."""
import argparse,gzip,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
E=ROOT/'docs/platform/evidence/accessory-recovery-lane2-r42'
F=E/'cpu-current-fixtures'
KEYS=['geometry','variants','textures','expanded','boundsMm','cpuDecalSeparationMm','cpuDecalSurfaceCount']
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--fresh-scenes',type=Path,help='Optional independently exported/prepared actual Three scene directory; compare complete canonical bytes with retained rendered fixtures.');args=parser.parse_args()
 if not(F/'fixture-index.json').exists():raise RuntimeError('Current post-Mbus CPU proof pending; historical RF fixtures cannot substitute.')
 index=json.loads((F/'fixture-index.json').read_bytes());assert index['allViewsNew']is True;binding=json.loads((E/'cpu-final/cpu-review-binding.json').read_bytes());prepare=json.loads((F/'prepare-receipt.json').read_bytes());render=json.loads((F/'render-receipt.json').read_bytes());primary=json.loads((F/'primary-render-receipt.json').read_bytes());assert sha((F/'prepare-receipt.json').read_bytes())==index['prepareReceiptSha256'];assert sha((F/'render-receipt.json').read_bytes())==index['renderReceiptSha256'];assert sha((F/'primary-render-receipt.json').read_bytes())==index['primaryRenderReceiptSha256'];rows=[]
 def scene(row):
  raw=(F/row['file']).read_bytes();assert sha(raw)==row['sha256']and len(raw)==row['bytes'];plain=gzip.decompress(raw);assert sha(plain)==row['uncompressedSha256']and len(plain)==row['uncompressedBytes'];return json.loads(plain)
 def norm(v):
  if isinstance(v,dict):return{k:Path(x).name if k=='sourceFile'and isinstance(x,str)else norm(x)for k,x in v.items()}
  if isinstance(v,list):return[norm(x)for x in v]
  return v
 for item in index['models']:
  ident=item['id'];asset=ROOT/'web/platform/assets'/ident;meta=json.loads((asset/'model.json').read_bytes());mh=sha((asset/'model.json').read_bytes());data=scene(item['scene']);captured=next(t for t in prepare['models']if t['id']==ident);receipt=next(t for t in render['models']if t['id']==ident);bound=next(t for t in binding['models']if t['id']==ident);assert mh==item['modelSha256']==data['modelSha256']==captured['modelSha256']==receipt['modelSha256']==bound['currentModelSha256']==bound['renderedModelSha256'];assert len(receipt['renders'])==13
  for name,digest in meta['artifacts'].items():assert sha((asset/name).read_bytes())==digest,(ident,name)
  def canonical(d):
   value=norm({k:d[k]for k in KEYS});textures={}
   for t in d['textures']:
    if'sourceFile'not in t:continue
    name=Path(t['sourceFile']).name;assert name in meta['artifacts'],(ident,'foreign/unowned texture source',name);textures[name]=sha((asset/name).read_bytes());assert textures[name]==meta['artifacts'][name]
   value['sourceTextureSha256']=textures;return json.dumps(value,sort_keys=True,separators=(',',':')).encode()
  raw=canonical(data);digest=sha(raw);assert digest==item['completeActualCpuCanonicalInputSha256']==captured['portableActualCpuInputSha256']==bound['currentPortableActualCpuInputSha256']==bound['renderedPortableActualCpuInputSha256'];expected=set(receipt['renders']);assert expected=={v['file']for v in bound['acceptedViews']if not v['file'].startswith('primary-')}
  if args.fresh_scenes:
   fresh=json.loads((args.fresh_scenes/(ident+'.json')).read_bytes());assert fresh['modelSha256']==mh;assert canonical(fresh)==raw,(ident,'independent complete current actualCPU input bytes differ')
  if ident.endswith('m148'):
   ps=scene(item['primaryScene']);pr=next(t for t in primary['models']if t['id']==ident);assert mh==ps['modelSha256']==pr['modelSha256']and len(pr['renders'])==2;assert sha(canonical(ps))==item['primaryCompleteActualCpuCanonicalInputSha256']
   for key in KEYS:
    if key=='boundsMm':assert ps[key]!=data[key]
    else:assert ps[key]==data[key],('Primary changed non-camera input',key)
  rows.append(dict(id=ident,currentAndRenderedModelSha256=mh,completeActualCpuCanonicalInputSha256=digest,canonicalBytes=len(raw),allViewsNew=True))
 for image in binding['curatedImages']:
  raw=(E/'cpu-final'/image['file']).read_bytes();assert sha(raw)==image['sha256']and len(raw)==image['bytes'],image['file']
 assert len(rows)==5 and binding['acceptedViewCount']==sum(len(r['acceptedViews'])for r in binding['models'])==67
 print(json.dumps(dict(status='CURRENT post-Mbus actualCPU input identity; visual-only scope, no browser/guest/fit claim',models=rows,newViews=67,oldViewsReused=0,requiresTmp=False,requiresOldGitObjects=False,freshCompleteActualCpuInputsCompared=args.fresh_scenes is not None)))
if __name__=='__main__':main()
