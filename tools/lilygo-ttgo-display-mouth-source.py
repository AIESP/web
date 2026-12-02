#!/usr/bin/env python3
"""Export actual USB annulus and battery front prongs, never housing AABB axes."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='b9bd7ee06d32b3eeb841754cf1a1af987f69bad53bff365851a17e6381242264';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);parts=cad.shapes(a.step);native=np.load(a.cache_dir/'ttgo-display-native.npz');source=json.loads((a.evidence_root/'native-support-port-faces.json').read_text())['faces'];out={};records=[]
for id,i,fids,normal in [('usb-c',721,[308],[0,-1,0]),('battery-1-25-2p',538,[11,17],[0,1,0])]:
 assert np.array_equal(cad.array(parts[i]),native[str(i)]);e=TopExp_Explorer(parts[i],TopAbs_FACE);j=0;rows=[]
 while e.More():
  if j in fids:rows.append(cad.array((getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current())))
  e.Next();j+=1
 out[id]=np.concatenate(rows);records.append({'id':id,'nativeComponent':i,'nativeFaces':fids,'normalRaw':normal,'nativeFaceRecords':[x for x in source if x['sourceComponent']==i and x['face']in fids],'directionBasis':'Actual source outer metal front annulus at rawY−1.357; hollow aperture independently projected.'if i==721 else'Actual source front prongs at rawY10.549, contact ends520/521recessedY9.559; manufacturer backphoto mouth towardantenna+Y, soldertails towardUSB−Y. Housingtop is not mouth.','wholeSourcePartMatchesPinnedNativeCache':True})
p=a.cache_dir/'ttgo-display-native-mouths.npz';np.savez_compressed(p,**out);(a.evidence_root/'selected-native-mouths.json').write_text(json.dumps({'cacheFilename':p.name,'cacheSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'ports':records,'allAxesSourceRawMm':True},indent=2)+'\n');print('EXPORTED actual USBface308 andbatteryfront11/17; sourcecache byteexact')
