#!/usr/bin/env python3
"""Make a disclosed CPU-only proxy for coplanar printed native/procedural surfaces.

The actual Three.js export is retained unchanged. Cycles has no WebGL polygon
bias, so duplicate native photo triangles receive 0.005 mm normal separation
only in this review proxy. Product models, source CAD and runtime stay unchanged.
"""
import argparse,hashlib,json,shutil
from pathlib import Path
import numpy as np
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--input',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);records=[]
for src in sorted(a.input.glob('m5stack-*.json')):
 data=json.load(open(src));modified=[]
 for g in data['geometry']:
  if g.get('name')not in ['shell-back-photo-surface','pump-motor-photo-surface','weighing-platform-photo-surface']:continue
  v=np.array(g['vertices']).reshape(-1,3);n=np.array(g['normals']).reshape(-1,3);v+=n*.005;g['vertices']=v.reshape(-1).tolist();modified.append(dict(mesh=g['name'],normalOffsetMm=.005,vertices=len(v)))
 dest=a.output/src.name;dest.write_text(json.dumps(data,separators=(',',':'))+'\n');records.append(dict(file=src.name,inputSha256=hashlib.sha256(src.read_bytes()).hexdigest(),proxySha256=hashlib.sha256(dest.read_bytes()).hexdigest(),changes=modified))
if (a.input/'textures').exists():shutil.copytree(a.input/'textures',a.output/'textures',dirs_exist_ok=True)
(a.output/'cpu-proxy-receipt.json').write_text(json.dumps(dict(method=__doc__,models=records),indent=2)+'\n')
print('Created CPU review proxies:',len(records))
