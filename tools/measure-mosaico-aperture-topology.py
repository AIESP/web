#!/usr/bin/env python3
"""Independently extract the manufacturer's exposed side-hole loops from 3MF."""
import argparse,hashlib,importlib.util,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--cad',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
raw=a.cad.read_bytes();assert hashlib.sha256(raw).hexdigest()=='aa84074593344c37684cc2f36c58b5698ed5b695246e701ff05e49d325c176b3'
spec=importlib.util.spec_from_file_location('source',pathlib.Path(__file__).with_name('build-mosaico-model.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);shell=next(x for x in m.manufacturer_meshes(raw)if x['objectId']==2);result=[]
for sign in [-1,1]:
 side=[v for v in shell['vertices']if abs(v[0]-sign*22.45)<.01]
 for row,(lo,hi)in enumerate([(-3.82003,-2.82203),(-1.28203,-.28003)]):
  ys=sorted({round(v[1],5)for v in side if abs(v[2]-hi)<.0001});assert len(ys)==20
  zs=sorted({v[2]for v in side if abs(v[2]-lo)<.0001 or abs(v[2]-hi)<.0001});z0,z1=min(zs),max(zs)
  for col in range(10):
   y0,y1=ys[col*2:col*2+2];plane=[v[0]for v in side if abs(v[2]-hi)<.0001 and y0-.0001<=v[1]<=y1+.0001];x=min(plane)if sign<0 else max(plane);result.append(dict(side=sign,row=row,col=col,mouthAtShellExteriorMm=[x,(y0+y1)/2,(z0+z1)/2],yBoundsMm=[y0,y1],zBoundsMm=[z0,z1],openingMm=[y1-y0,z1-z0]))
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(dict(sourceId='official-enclosure-3mf',sourceUrl='https://mosaico.ai/api/v1/files/attachments/1/9734120a8783.3mf',sourceSha256=hashlib.sha256(raw).hexdigest(),method='Manufacturer assembly transform and original millimetre coordinates; extract 20 original exterior loop-edge vertices per row, pair consecutive Y edges. No generated header geometry supplies these source targets.',holes=result),indent=2)+'\n');print('Source side apertures:',len(result))
