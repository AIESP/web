"""Measure a retained native canonical USB-C lip without changing source geometry."""
import importlib.util
from pathlib import Path
import numpy as np
def measure(values):
 v=np.asarray(values,dtype=float);assert v.ndim==2 and v.shape[1]==6 and np.isfinite(v).all();helper=Path(__file__).with_name('correct-waveshare-usb-mouth-slice-20261201.py');spec=importlib.util.spec_from_file_location('slices',helper);slices=importlib.util.module_from_spec(spec);spec.loader.exec_module(slices);candidates=[];accepted=[]
 for name,direction in [('positiveX',[1,0,0]),('negativeX',[-1,0,0]),('positiveY',[0,1,0]),('negativeY',[0,-1,0])]:
  d=np.array(direction);projection=v[:,:3]@d;near=projection>projection.max()-.003;normals=v[near&(v[:,3:6]@d>.999)&(abs(v[:,5])<1e-5),3:6]
  if not len(normals):continue
  n=normals.mean(axis=0);n[2]=0;n/=np.linalg.norm(n);t=np.array([-n[1],n[0],0]);q=v[:,:3]@n;u=v[:,:3]@t;front=float(q.max());mask=abs(q-front)<.003;lo=float(u[mask].min());hi=float(u[mask].max());zlo=float(v[mask,2].min());zhi=float(v[mask,2].max());record={'seed':name,'normal':n.tolist(),'lipVertices':int(mask.sum()),'tangentWidthMm':hi-lo,'zHeightMm':zhi-zlo,'profileMatches8_94x3_16':abs(hi-lo-8.94)<.002 and abs(zhi-zlo-3.16)<.002};candidates.append(record)
  if not record['profileMatches8_94x3_16']:continue
  middle=(lo+hi)/2;frame=v.copy();frame[:,0]=u;frame[:,1]=q;z_cross=slices.z_crossings(frame,middle,front-.02);assert len(z_cross)==4 and abs(z_cross[0]-zlo)<1e-4 and abs(z_cross[-1]-zhi)<1e-4;z=(zlo+zhi)/2;assert abs((z_cross[1]+z_cross[2])/2-z)<1e-4 and 2.4<z_cross[2]-z_cross[1]<3;u_cross=slices.z_crossings(frame[:,[1,2,0,4,5,3]],front-.02,z);assert len(u_cross)==4 and abs((u_cross[1]+u_cross[2])/2-middle)<1e-4;point=middle*t+front*n;point[2]=z;accepted.append({'positionMm':point.tolist(),'normal':n.tolist(),'tangent':t.tolist(),'frontSupportMm':front,'sourceLipVertices':int(mask.sum()),'sourceLipTangentBoundsMm':[lo,hi],'sourceLipZBoundsMm':[zlo,zhi],'inwardOffsetMm':.02,'inwardZCrossingsMm':z_cross,'inwardTangentCrossingsMm':u_cross,'innerClearHeightMm':z_cross[2]-z_cross[1],'innerClearWidthMm':u_cross[2]-u_cross[1],'wholeBodyBoundsMm':[v[:,:3].min(axis=0).tolist(),v[:,:3].max(axis=0).tolist()],'wholeBoundsCenterZMinusMouthZmm':float((v[:,2].min()+v[:,2].max())/2-z)})
 assert len(accepted)==1,'Canonical lip is absent or ambiguous; manual source review is required.';result=accepted[0];result['candidatePlanes']=candidates;return result
