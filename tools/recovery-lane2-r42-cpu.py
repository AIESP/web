#!/usr/bin/env python3
"""Disclosed0.003mm CPU-only separation for actual exported texture surfaces.

No substitute geometry. The actual Three export remains unchanged. Cycles lacks
WebGL polygonOffset, so textured planes receive only a local-normal3um offset.
Recursive portable CPU identity includes every nested sourceFile and real bytes.
"""
import argparse,hashlib,json,shutil
from pathlib import Path
import numpy as np
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def portable_input(data):
 def norm(x):
  if isinstance(x,dict):return{k:Path(v).name if k=='sourceFile'and isinstance(v,str)else norm(v)for k,v in x.items()}
  if isinstance(x,list):return[norm(v)for v in x]
  return x
 keys=['geometry','variants','textures','expanded','boundsMm','cpuDecalSeparationMm','cpuDecalSurfaceCount'];value=norm({k:data[k]for k in keys});value['sourceTextureSha256']={Path(t['sourceFile']).name:digest(t['sourceFile'])for t in data['textures']if'sourceFile'in t};return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--input',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);rows=[]
 for src in sorted(a.input.glob('m5stack-*.json')):
  data=json.load(open(src));photo={r['id']for r in data['variants']['original']if r['material'].get('map')};changed=[]
  for g in data['geometry']:
   if g['id']not in photo:continue
   v=np.array(g['vertices'],dtype=float).reshape(-1,3);n=np.array(g['normals'],dtype=float).reshape(-1,3);v+=n*.003;g['vertices']=v.reshape(-1).tolist();changed.append(g['name'])
  data['cpuDecalSeparationMm']=.003;data['cpuDecalSurfaceCount']=len(changed);dst=a.output/src.name;dst.write_text(json.dumps(data,separators=(',',':'))+'\n');rows.append(dict(id=data['id'],modelSha256=data['modelSha256'],actualExportSha256=digest(src),preparedSceneSha256=digest(dst),portableActualCpuInputSha256=portable_input(data),normalOffsetMm=.003,surfaces=changed))
 (a.output/'prepare-receipt.json').write_text(json.dumps(dict(method=__doc__,models=rows),indent=2)+'\n');print(len(rows),'actualThree CPU scenes prepared')
if __name__=='__main__':main()
