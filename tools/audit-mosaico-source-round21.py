#!/usr/bin/env python3
"""Compare observed mouths to independent original-CAD apertures, CPU only."""
import argparse,hashlib,importlib.util,json,pathlib,math,sys
sys.dont_write_bytecode=True
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--cad',type=pathlib.Path,required=True);p.add_argument('--observed',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
raw=a.cad.read_bytes();digest=hashlib.sha256(raw).hexdigest();assert digest=='aa84074593344c37684cc2f36c58b5698ed5b695246e701ff05e49d325c176b3'
builder=a.source_root/'tools/build-mosaico-model.py';s=importlib.util.spec_from_file_location('mosaico_cad_reader',builder);b=importlib.util.module_from_spec(s);s.loader.exec_module(b)
shell=b.manufacturer_meshes(raw)[0]['vertices'];cpu=json.loads(a.observed.read_text());rows=[]
for sign in [-1,1]:
 side=[v for v in shell if abs(v[0]-sign*22.45)<.01 and abs(v[1])<12 and -4<v[2]<0]
 zs=sorted(set(round(v[2],6) for v in side));assert len(zs)==4
 for row in range(2):
  low,high=zs[row*2:row*2+2];ys=sorted(set(round(v[1],5) for v in side if abs(v[2]-low)<.000002));assert len(ys)==20
  for col in range(10):
   y=(ys[col*2]+ys[col*2+1])/2;z=(low+high)/2;exterior=sum(v[0] for v in side)/len(side)
   candidates=[c for c in cpu['headerCells'] if c['id']==('module-left' if sign<0 else 'module-right')]
   c=min(candidates,key=lambda c:math.hypot(c['mouthMm'][1]-y,c['mouthMm'][2]-z));q=c['mouthMm'];residual=math.hypot(q[1]-y,q[2]-z);assert residual<.00002
   rows.append({'id':c['id'],'visualRow':c['visualRow'],'visualCol':c['visualCol'],'sourceApertureCenterMm':[exterior,y,z],'currentMouthMm':q,'tangentialResidualMm':residual,'nominalRecessMm':sign*(exterior-q[0]),'pin1':'UNKNOWN'})
usb=[v for v in shell if abs(v[1]+22.45)<.01 and abs(v[0])<5 and -3.5<v[2]<.2];bounds=b.bounds(usb);center=[sum(t)/2 for t in zip(*bounds)];mouth=next(x for x in cpu['ports'] if x['id']=='usb-c')['mouthMm'];usb_residual=math.hypot(mouth[0]-center[0],mouth[2]-center[2]);assert usb_residual<.00002
report={'sourceSha256':digest,'readerSha256':hashlib.sha256(builder.read_bytes()).hexdigest(),'observationsSha256':hashlib.sha256(a.observed.read_bytes()).hexdigest(),'method':'Source aperture coordinates extracted from original assembled 3MF, never generated header body; compare only tangential mouth registration. Recess remains an authored estimate, not mating or installed board measurement.','headerApertures':rows,'maxHeaderTangentialResidualMm':max(x['tangentialResidualMm'] for x in rows),'usb':{'sourceOpeningBoundsMm':bounds,'sourceOpeningCenterMm':center,'currentMouthMm':mouth,'tangentialResidualMm':usb_residual},'scope':'Numerical aperture registration retained; no independent PCB installed Z, physical pin1, hidden body depth, insertion or stop acceptance.'}
a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'headerApertures':len(rows),'maxHeaderTangentialResidualMm':report['maxHeaderTangentialResidualMm'],'usbTangentialResidualMm':usb_residual}))
