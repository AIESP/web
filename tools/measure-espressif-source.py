#!/usr/bin/env python3
"""Measure original manufacturer 3MF independently from the patched model."""
import argparse,hashlib,importlib.util,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--cad',type=pathlib.Path,required=True);p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);a=p.parse_args()
spec=importlib.util.spec_from_file_location('mosaico_source',pathlib.Path(__file__).with_name('build-mosaico-model.py'));mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
data=a.cad.read_bytes();assert hashlib.sha256(data).hexdigest()=='aa84074593344c37684cc2f36c58b5698ed5b695246e701ff05e49d325c176b3';shell=mod.manufacturer_meshes(data)[0];vertices=shell['vertices'];rows=[]
for sign in [-1,1]:
 side=[v for v in vertices if abs(v[0]-sign*22.45)<.01]
 for zEdge in [-.28003,-2.82203]:
  edge=sorted({round(v[1],5) for v in side if abs(v[2]-zEdge)<.0001});assert len(edge)==20
  centers=[(edge[i]+edge[i+1])/2 for i in range(0,20,2)];assert max(abs((b-c)-2.54) for c,b in zip(centers,centers[1:]))<.00002
  rows.append(dict(side=sign,zUpperMm=zEdge,sourceHoleYEdgesMm=edge,sourceHoleYCentersMm=centers))
usb=[v for v in vertices if abs(v[1]+22.45)<.01 and abs(v[0])<5 and -3.5<v[2]<.2];bounds=mod.bounds(usb);usbcenter=[(bounds[0][i]+bounds[1][i])/2 for i in range(3)]
modelpath=a.evidence/'payload/assets/espressif-esp-mosaico/model.json';m=json.loads(modelpath.read_text());target=(modelpath.parent/'geometry.bin').read_bytes();original=(a.source_root/'web/platform/assets/espressif-esp-mosaico/geometry.bin').read_bytes();boundary=next(x for x in m['parts'] if x['name']=='front-cover')['byteOffset'];assert target[:boundary]==original[:boundary]
report=dict(sourceSha256=hashlib.sha256(data).hexdigest(),sourceTriangleCount=23732,sideRows=rows,usbOpeningBoundsMm=bounds,usbOpeningCenterMm=usbcenter,usbOpeningMm=[bounds[1][i]-bounds[0][i] for i in [0,2]],immutableManufacturerBytes=boundary,manufacturerPrefixSha256=hashlib.sha256(target[:boundary]).hexdigest(),manufacturerBytesUnchanged=True,modelSha256=hashlib.sha256(modelpath.read_bytes()).hexdigest(),geometrySha256=hashlib.sha256(target).hexdigest(),screenIndependentDimensions=dict(coverMm=[43.3,43.3,.7],activeMm=[38.39,38.39],sourceId='display',page=5),screenSeatBasis='Raw shell CAD has Z=4.749969959mm ledge; upper rim Z=5.54997015mm. R5 and whole-product seating remain estimated rather than manufacturer drawing acceptance.')
(a.evidence/'source-measurements.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='sideRows'}))
