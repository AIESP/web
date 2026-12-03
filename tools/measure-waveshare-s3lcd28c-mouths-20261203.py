import argparse,gzip,hashlib,importlib.util,json,math
from pathlib import Path
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--cad-probe',type=Path,required=True);ap.add_argument('--helpers',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
def load(n):
 sp=importlib.util.spec_from_file_location(n,a.helpers/n);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
cross=load('add-waveshare-c3lcd147-tf-20261202.py');loops=load('waveshare-mouth-face-loops-20261201.py');result=[]
for model in json.loads(a.cad_probe.read_text())['models']:
 touch='touch'in model['id'];root=a.source_root/model['id'];m=json.loads((root/'model.json').read_text());raw=gzip.decompress((root/m['binary']).read_bytes());allv=np.frombuffer(raw,'<f4').reshape(-1,6).astype(float);descriptors=[('usb-native',318,415),('usb-uart',340,415),('gpio12',483,0),('rtc',485,0),('battery',486,1),('i2c',487,0),('uart4',488,0),('ipex',287,49)]if touch else[('usb-native',319,45),('usb-uart',341,45),('gpio12',484,0),('rtc',486,0),('battery',487,1),('i2c',488,0),('uart4',489,0),('ipex',288,8)]
 for id,index,faceIndex in descriptors:
  src=next(p for p in model['parts']if p['sourceComponent']==index);face=next(f for f in src['faces']if f['face']==faceIndex);part=next(p for p in m['parts']if p.get('sourceComponent')==index);n=np.array(face['normalWorld']);n/=np.linalg.norm(n);t=np.cross([0,0,1],n)
  if np.linalg.norm(t)<.01:t=np.array([1.,0,0]);t-=n*np.dot(t,n)
  t/=np.linalg.norm(t);up=np.cross(n,t);Q=np.column_stack([t,up,n]);q=face['supportMm'];v=np.frombuffer(raw,'<f4',offset=part['byteOffset'],count=part['vertexCount']*6).reshape(-1,6).astype(float);body=v.copy();body[:,:3]=v[:,:3] @ Q;body[:,3:]=v[:,3:] @ Q;allf=allv.copy();allf[:,:3]=allv[:,:3] @ Q;allf[:,3:]=allv[:,3:] @ Q;front=body[np.abs(body[:,2]-q)<1e-4];ls=[];le=None
  try:ls,nt=loops.face_loops(body,q)
  except Exception as e:le=type(e).__name__+': '+str(e)
  datum=None;profiles=[];samples=[];tips=[]
  if id=='ipex':
   c=next(c for c in face['circles']if abs(c['radiusMm']-.86)<.001);datum=np.array(c['centerWorldMm']);u,z=(datum @ Q)[:2]
   for rho in[.3,.65]:
    for angle in np.linspace(0,2*math.pi,8,endpoint=False):samples.append((datum+rho*(math.cos(angle)*t+math.sin(angle)*up)).tolist())
  else:
   inner=min(ls,key=lambda x:np.prod(x['sizeMm']))if len(ls)>1 else None
   if inner:u,z=inner['centerMm'];height=inner['sizeMm'][1]
   else:
    bounds=np.array([front[:,:2].min(0),front[:,:2].max(0)]);u,z=bounds.mean(0);height=bounds[1,1]-bounds[0,1]
   for f in src['faces']:
    if np.dot(f['normalWorld'],n)>.99999 and abs(f['supportMm']-(q-.5))<1e-5 and .03<f['areaMm2']<.3:tips.append(f)
   if id=='battery'and len(tips)==2:
    uv=np.array([np.array(f['centroidWorldMm']) @ Q for f in tips]);u,z=uv.mean(0)[:2];height=1.2
   if id.startswith('usb-'):height=2.72
   if id=='lcd-fpc':
    vertical=cross.crossings(body[:,[0,2,1,3,5,4]],float(u),float(q-.02));pairs=[(lo,hi)for lo,hi in zip(vertical,vertical[1:])if hi-lo>.3];gap=min(pairs,key=lambda p:abs(sum(p)/2-z));z=sum(gap)/2;height=gap[1]-gap[0]
   datum=Q @ np.array([u,z,q]);margin=min(.2,height*.2)
   for zz in[z-height/2+margin,z,z+height/2-margin]:
    lateral=cross.crossings(body[:,[1,2,0,4,5,3]],float(zz),float(q-.02));gaps=[(lo,hi)for lo,hi in zip(lateral,lateral[1:])if lo<u<hi]
    if not gaps:profiles.append({'zMm':zz,'crossingsUmm':lateral,'noSeedGap':True});continue
    gap=gaps[0];profiles.append({'zMm':zz,'crossingsUmm':lateral,'voidUmm':list(gap)})
    for uu in np.linspace(gap[0]+min(.2,(gap[1]-gap[0])*.1),gap[1]-min(.2,(gap[1]-gap[0])*.1),5):samples.append((Q @ np.array([uu,zz,q])).tolist())
  checks=[]
  for p in samples:
   uvq=np.array(p) @ Q;hits=cross.crossings(allf,float(uvq[0]),float(uvq[1]));near=[h for h in hits if q-.019<h<q+.1];outside=[h for h in hits if h>q+.001];checks.append({'absoluteParentLocalMm':p,'wholeNativeNormalCrossingsQmm':hits,'near19umInwardBlockersQmm':near,'completeOutsideBlockersQmm':outside})
  row={'productId':model['id'],'id':id,'sourceComponent':index,'parentPart':part['name'],'nativeSourceFace':face,'positionMm':datum.tolist(),'normal':n.tolist(),'tangent':t.tolist(),'up':up.tolist(),'supportMm':q,'frontFaceLoops':ls,'faceLoopError':le,'contactTipFacesAt0_5mmBehindLip':tips,'profiles':profiles,'mouthViewSamplesMm':samples,'wholeNativeChecks':checks,'nearClear':sum(not c['near19umInwardBlockersQmm']for c in checks),'outsideClear':sum(not c['completeOutsideBlockersQmm']for c in checks),'occupiedNativeLcdFpc':id=='lcd-fpc','currentProductionPoseOrPinOrderAccepted':False};result.append(row);print(model['id'],id,index,'samples',len(samples),'near',row['nearClear'],'outside',row['outsideClear'],'loops',[l['sizeMm']for l in ls],'tipcount',len(tips),flush=True)
a.output.write_text(json.dumps({'anchors':result},ensure_ascii=False,indent=2)+'\n')
