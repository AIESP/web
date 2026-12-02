#!/usr/bin/env python3
"""Native connector lip planes plus independent point-in-solid cavity witnesses."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.TopAbs import TopAbs_IN,TopAbs_ON
from OCP.gp import gp_Pnt
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='cb949ae0e6f94110d19e0ee639a9be9fa79263ba3db514c61191678d02861ad2';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);native=cad.shapes(a.step);faces=json.loads((r/'native-support-port-faces.json').read_text())['faces'];M=np.array(json.loads((r/'front-stack-estimate.json').read_text())['sourceToCanonical']);records=[]
def face(i,j):return next(q for q in faces if q['sourceComponent']==i and q['face']==j)
def bound(i,j):return np.array(face(i,j)['boundsRawMm'])
usb=face(243,75);usbcentre=np.mean(np.array(usb['boundsRawMm']),axis=0);sd=face(120,7);sdcentre=np.array([np.mean(bound(120,7)[:,0]),np.mean([bound(120,15)[:,1].mean(),bound(120,14)[:,1].mean()]),np.mean([bound(120,16)[:,2].mean(),bound(121,1)[:,2].mean()])]);i2c=np.mean(bound(92,9),axis=0);uart=np.mean(bound(106,9),axis=0);bat=np.array([np.mean(bound(78,30)[:,0]),np.mean(bound(78,30)[:,1]),min(bound(78,23)[:,2])])
specs=[('usb-c-native','USB-C','usb-native-assembly',[243],usbcentre,np.array(usb['normalRaw']),[75,9,11,152,333,384],(1,2),(7.3,12.6),(-3.20,-1.40)),('micro-sd-native','microSD','sd-native-120',[120,121],sdcentre,np.array(sd['normalRaw']),[7,14,15,16],(1,2),(5.7,16.0),(.79,1.42)),('i2c-4p-native','SH-1.0-4P-I2C','i2c-native-4p-housing',[92],i2c,np.array(face(92,9)['normalRaw']),[9,20,22],(0,1),(59.2,62.85),(1.95,3.60)),('uart-4p-native','SH-1.0-4P-UART','uart-native-4p-housing',[106],uart,np.array(face(106,9)['normalRaw']),[9,20,22],(0,1),(59.15,62.8),(16.50,18.15)),('battery-3p-native','battery-1.25-3P','battery-native-3p-housing',[78],bat,np.array([0.,0.,-1.]),[23,26,30,107,92,72],(0,1),(9.7,13.5),(4.45,6.60))]
for id,typ,parent,indices,centre,normal,sourcefaces,axes,rangeA,rangeB in specs:
 normal=normal/np.linalg.norm(normal);samples=[];states=[]
 for u in np.linspace(*rangeA,7):
  for v in np.linspace(*rangeB,5):
   p=centre.copy();p[axes[0]]=u;p[axes[1]]=v;samples.append(p);inside=p-normal*.05;classifications=[]
   for i in indices:
    c=BRepClass3d_SolidClassifier(native[i],gp_Pnt(*inside.tolist()),1e-7);classifications.append({'nativeComponent':i,'state':str(c.State()),'insideOrOn':c.State()in[TopAbs_IN,TopAbs_ON]})
   states.append({'pointRawMm':p.tolist(),'sampleDepthInsideLipMm':.05,'classifications':classifications})
 canonical=centre@M[:3,:3].T+M[:3,3];n=M[:3,:3]@normal;sam=np.array(samples)@M[:3,:3].T+M[:3,3];records.append({'id':id,'type':typ,'parentPart':parent,'sourceNativeComponents':indices,'sourceNativeFaces':sourcefaces,'rawLipPositionMm':centre.tolist(),'rawLipNormal':normal.tolist(),'positionMm':canonical.tolist(),'normal':n.tolist(),'mouthViewSamplesMm':sam.tolist(),'parentLocalToClosedAssembly':np.eye(4).tolist(),'samplesSameParentAbsoluteMillimetres':True,'nativeLipCavityPointStates':states,'stockBatteryPlugOccupiesSocket':id=='battery-3p-native','sourceToCanonical':M.tolist(),'physicalMatingPin1ProductionRevisionNotCertified':True})
record={'sourceStepSha256':hashlib.sha256(a.step.read_bytes()).hexdigest(),'basis':'Native planar lip/wall faces determine real mouth centres/normals. Cavity states sampled 0.05mm inside native lip; no synthetic hollow, no source shape or camera alteration. Cavity samples can include real tongues/contacts; retained classifications are not a universal plug-fit certificate.','records':records,'sourceIds':['bar-stage22-native-cad','bar-stage22-pinmap','bar-stage22-dwg-top','bar-stage22-dwg-bottom'],'sourceToCanonical':M.tolist()};(r/'native-port-lip-cavity-witnesses.json').write_text(json.dumps(record,indent=2)+'\n');print('SOURCE mouths',len(records),'actualnative lipplanes +',sum(len(q['nativeLipCavityPointStates'])for q in records),'nativecavitypointstates; stockoccupied BATexplicit')
