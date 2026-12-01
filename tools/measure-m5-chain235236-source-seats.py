#!/usr/bin/env python3
"""Independent native raw-triangle ray probes before choosing any photo plane."""
import hashlib,json,pathlib,struct
import numpy as np
R=pathlib.Path(__file__).resolve().parents[1];C=R/'docs/platform/research/m5-functional-five-resume-20261128';sha=lambda b:hashlib.sha256(b).hexdigest();enc=lambda v:(json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode();A=R/'web/platform/assets/m5stack-chain-imu-u235';p=json.loads((C/'chain-native-source-plans/U235.json').read_bytes());b=(A/p['sourceFile']).read_bytes();raw=np.array([struct.unpack_from('<12fH',b,84+i*50)[3:12]for i in range(7688)]).reshape(-1,3,3);tri=[];owners=[]
for q in p['installed']:
 M=np.array(q['matrixRows']);t=raw[q['rawFaceIndices']] @ M[:3,:3].T+M[:3,3];tri.extend(t);owners += [q['id']]*len(t)
tri=np.array(tri);e1=tri[:,1]-tri[:,0];e2=tri[:,2]-tri[:,0]
def ray(origin,direction):
 d=np.array(direction,dtype=float);o=np.array(origin,dtype=float);h=np.cross(np.broadcast_to(d,e2.shape),e2);a=np.einsum('ij,ij->i',e1,h);valid=abs(a)>1e-10;f=np.divide(1,a,out=np.zeros(len(a)),where=valid);s=o-tri[:,0];u=f*np.einsum('ij,ij->i',s,h);q=np.cross(s,e1);v=f*np.einsum('j,ij->i',d,q);t=f*np.einsum('ij,ij->i',e2,q);valid &= (u>=-1e-8)&(v>=-1e-8)&(u+v<=1+1e-8)&(t>0);return [dict(part=owners[i],pointMm=(o+t[i]*d).tolist(),distanceMm=float(t[i]),normal=(np.cross(e1[i],e2[i])/np.linalg.norm(np.cross(e1[i],e2[i]))).tolist())for i in sorted(np.flatnonzero(valid),key=lambda i:t[i])]
rows=[]
for x,y in [(0,8.5),(-10,6.5),(10,6.5),(-8.5,10.3),(8.5,10.3),(-10,9),(10,9),(0,6.2),(0,10.5)]:rows.append(dict(purpose='front-name-paper',xyMm=[x,y],hits=ray([x,y,30],[0,0,-1])))
for x,y in [(0,0),(-4.5,-3.7),(4.5,-3.7),(-4.5,3.7),(4.5,3.7),(-2,-3.7),(2,3.7),(-2.35,0),(4.5,0),(-4.5,-2.2),(-4.5,2.2),(-3.5,-1.2),(-3.5,1.2)]:rows.append(dict(purpose='back-pin-paper',xyMm=[x,y],hits=ray([x,y,-20],[0,0,1])))
for x,z in [(0,8),(-6.5,4.5),(6.5,4.5),(-6.5,11.5),(6.5,11.5),(0,5),(0,11)]:rows.append(dict(purpose='rgb-side-paper',xzMm=[x,z],hits=ray([x,-30,z],[0,1,0])))
report={'schemaVersion':'1','sourceSha256':sha(b),'nativeFacePlanSha256':sha((C/'chain-native-source-plans/U235.json').read_bytes()),'appliesTo':'Both exact own sourceSTL bodies independently sameSHA, no product electronics identity equivalence implied.','producerSha256':sha(pathlib.Path(__file__).read_bytes()),'rawNativeRayProbes':rows,'notElectricalOrMatingAcceptance':True};(C/'chain-source-paper-seat-probes.json').write_bytes(enc(report))
for x in rows:print(x['purpose'],x.get('xyMm',x.get('xzMm')),[(z['part'],[round(v,4)for v in z['pointMm']])for z in x['hits'][:2]])
