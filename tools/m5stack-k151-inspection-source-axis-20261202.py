#!/usr/bin/env python3
"""Read-only native-solid axis/path audit for K151. No rendering/camera can change these tests."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
p=argparse.ArgumentParser();p.add_argument('--assets',type=Path,required=True);p.add_argument('--mouth-receipt',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();m=json.loads((a.assets/'model.json').read_bytes());raw=(a.assets/'geometry.bin').read_bytes();rece=json.loads(a.mouth_receipt.read_bytes());ports=rece['variants'][1]['finite'];parts={}
for part in m['parts']:
 v=np.frombuffer(raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],'<f4').reshape(-1,6)[:,:3].astype(float);t=v.reshape(-1,3,3);parts[part['name']]={'triangles':t,'bounds':np.array([v.min(0),v.max(0)])}
def crossingZ(name,point):
 t=parts[name]['triangles'];p=np.array(point);v0=t[:,0];e1=t[:,1]-v0;e2=t[:,2]-v0;den=e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0];ok=abs(den)>1e-10;u=np.zeros(len(t));v=u.copy();d=p[:2]-v0[:,:2];u[ok]=(d[ok,0]*e2[ok,1]-d[ok,1]*e2[ok,0])/den[ok];v[ok]=(e1[ok,0]*d[ok,1]-e1[ok,1]*d[ok,0])/den[ok];good=ok&(u>=-1e-8)&(v>=-1e-8)&(u+v<=1+1e-8);z=v0[good,2]+u[good]*e1[good,2]+v[good]*e2[good,2];return np.unique(np.round(z,6))
def inside(name,p):
 b=parts[name]['bounds'];p=np.array(p)
 if np.any(p<b[0]-1e-6)or np.any(p>b[1]+1e-6):return False
 z=crossingZ(name,p);return sum(z>p[2]+1e-5)%2==1
axis=[]
for port in ports:
 if port['id']not in ['grove-b','grove-c']:continue
 for i,p in enumerate(port['samplesMm']):
  z=crossingZ('shell-main',p);higher=z[z>p[2]+1e-5];axis.append({'portId':port['id'],'sample':i,'rootMm':p,'nativeCrossingsZmm':z.tolist(),'solidAheadTowardPositiveZ':bool(len(higher)),'continuousShellNegativeZEscapeClear':not len(higher)})
oldOffsets={n:np.array(g['offsetMm'],float)for g in m['presentation']['inspectionGroups']for n in g['parts']};newOffsets={k:v.copy()for k,v in oldOffsets.items()}
for g in m['presentation']['inspectionGroups']:
 v=[0,0,-75]if g['id']=='head-outer-enclosure'else[0,0,76]if g['id']=='cores3-front-module'else g['offsetMm']
 for n in g['parts']:newOffsets[n]=np.array(v,float)
rows=[]
for label,offsets in [('old',oldOffsets),('axis-candidate',newOffsets)]:
 for progress in np.linspace(0,1,41):
  failures=[]
  for port in ports:
   move=offsets.get(port['id'],np.zeros(3))*progress
   for i,p in enumerate(port['samplesMm']):
    root=np.array(p)+move
    if inside('shell-main',root-offsets['shell-main']*progress):failures.append({'port':port['id'],'sample':i,'rootMm':root.tolist(),'nativeShellMm':(root-offsets['shell-main']*progress).tolist()})
  rows.append({'variant':label,'progress':float(progress),'mouthSamples':sum(len(x['samplesMm'])for x in ports),'insideNativeMainBody':failures})
old50=next(x for x in rows if x['variant']=='old'and x['progress']==.5);assert [x['sample']for x in old50['insideNativeMainBody']if x['port']=='grove-b']==[6,7,8];assert all(x['continuousShellNegativeZEscapeClear']for x in axis);assert not any(x['insideNativeMainBody']for x in rows if x['variant']=='axis-candidate')
result={'itemId':m['id'],'beforeModelSha256':hashlib.sha256((a.assets/'model.json').read_bytes()).hexdigest(),'method':'Native triangle XY barycentric line/solid parity queries; no camera, hiding or normal changes. Continuous±Z escape proof for observedB/Csamplecolumns ifno nativeintersections ahead. All6×9samples across41progresschecks forold andcandidate.','sourceNativeMainBodyBoundsMm':parts['shell-main']['bounds'].tolist(),'existingGroupNotes':[{'id':g['id'],'offsetMm':g['offsetMm'],'sourceIds':g['sourceIds'],'notes':g['notes']}for g in m['presentation']['inspectionGroups']],'portWindowOpenAxisWitness':axis,'progressRows':rows,'candidateOffsetsMm':{'head-outer-enclosure':[0,0,-75],'cores3-front-module':[0,0,76]},'rootCause':'Old[-65,+42,0] isexplicitviewlayout, notsource assemblyaxis; itsrightwall sweepsstationaryGroveBmouth. Board/socketidentitygrouping retained; old trajectory erroneousintermediategeometry, notnormalphysicalocclusion.','sourceConstraint':'NativeB/Cwindows open towardpositiveZ, so maincase slidesnegativeZ awayfromelectronics throughopenfrontedge. FrontCoreS3seam/frontglass plane normalpositiveZ constrainsfrontmoduledisplayseparation. Travel75/76mm estimate, not mechanicaldisassemblyvalidation ofbearing/arm/fasteners.','limits':'Witnesscovers observedmouthpaths/native shell, not allhiddencomponents or manufacturability. Existingbearings/servo-arm groupretainedasvisualassembly; attachment/release detailsunknown. Fullrenderer finite/screen/wirecarrier checks requiredbefore adoption.'};a.out.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'oldHalfInside':old50['insideNativeMainBody'],'candidateProgressChecks':41,'candidateInside':0,'continuousBAndCWindowWitnessSamples':len(axis)}))
