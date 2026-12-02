#!/usr/bin/env python3
"""Export exact existing source lips; housing-reference planes are not mouth axes."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
ap=argparse.ArgumentParser();ap.add_argument('--native-step',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();assert hashlib.sha256(a.native_step.read_bytes()).hexdigest()=='422d076a67d6e15defbad188ef8ca20e167cf3b2b78c476c847f3265a85b4fdc';s=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(s);s.loader.exec_module(cad);parts=cad.shapes(a.native_step);source=json.loads((a.evidence_root/'native-port-faces.json').read_text());native=np.load(a.cache_dir/'amoled-plus-native.npz');wanted=[('usb-c',331,[12],[-0.,-1,0],'inner-opening-centre'),('i2c-sh4',292,[35],[0,-1,0],'inner-opening-centre'),('uart-sh4',293,[35],[0,-1,0],'inner-opening-centre'),('battery-1-25-2p',296,[4,9],[0,1,0],'between-real-front-prongs'),('antenna-micro-coax',1,[35],[0,0,1],'inner-opening-centre'),('micro-sd',25,[42],[0,1,0],'front-lip-surface-only'),('lcd-fpc33-internal',446,[2715],None,'latch-carrier-only-not-mouth')];arrays={};records=[]
for name,index,fids,normal,mode in wanted:
 assert np.array_equal(cad.array(parts[index]),native[str(index)]);e=TopExp_Explorer(parts[index],TopAbs_FACE);j=0;out=[]
 while e.More():
  if j in fids:out.append(cad.array((getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current())))
  e.Next();j+=1
 arrays[name]=np.concatenate(out);records.append({'id':name,'nativeComponent':index,'nativeFaces':fids,'faceRecords':[x for x in source if x['sourceComponent']==index and x['face']in fids],'normalRaw':normal,'positionMode':mode,'sourceWholePartTessellationMatchesCache':True,'coordinateFrame':'original source millimetres; apply commonRy180/XYrecenter after independent source proof','directionBasis':'Battery actual front-prongs4/9 and contact-tip91/117 face+rawY, housing top16 is not mouth.'if index==296 else'FPC33 insertion axis unknown; source2715 is an actual latch surface for location only; omit normal and mouth samples.'if index==446 else'Actual source front-lip outward plane, not arbitrary package AABB axis.'})
path=a.cache_dir/'amoled-plus-native-mouth-faces.npz';np.savez_compressed(path,**arrays);(a.evidence_root/'selected-native-port-faces.json').write_text(json.dumps({'sourceStepSha256':hashlib.sha256(a.native_step.read_bytes()).hexdigest(),'exportSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'ports':records},indent=2)+'\n');print('exported7actual carriers:USB/SH hollowlips,battery+Yprongs,IPEXannulus,SDfrontlip,FPCunknown-axis latch')
