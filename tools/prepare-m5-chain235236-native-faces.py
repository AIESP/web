#!/usr/bin/env python3
"""Freeze exact own raw STL installed face identities, no component-order assumption."""
import collections,hashlib,json,pathlib,struct
import numpy as np
R=pathlib.Path(__file__).resolve().parents[1];C=R/'docs/platform/research/m5-functional-five-resume-20261128';out=C/'chain-native-source-plans';out.mkdir(exist_ok=True)
enc=lambda x:(json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode();sha=lambda b:hashlib.sha256(b).hexdigest()
for sku,folder,name in [('U235','m5stack-chain-imu-u235','Chain_IMU.stl'),('U236','m5stack-chain-dlight-u236','Chain_DLight.stl')]:
 A=R/'web/platform/assets'/folder;raw=(A/name).read_bytes();assert sha(raw)=='8fd84c2adc3c3b2ebd86423612b5f3731a3724bf7d93e1ca1e3bdf7c843a77d0';n=struct.unpack_from('<I',raw,80)[0];assert n==7688 and len(raw)==84+n*50;tri=np.array([struct.unpack_from('<12fH',raw,84+i*50)[3:12]for i in range(n)]).reshape(-1,3,3);parent=list(range(n));edges=collections.defaultdict(list)
 def root(x):
  while parent[x]!=x:parent[x]=parent[parent[x]];x=parent[x]
  return x
 for i,t in enumerate(tri):
  for j in range(3):edges[tuple(sorted([tuple(t[j]),tuple(t[(j+1)%3])]))].append(i)
 for ids in edges.values():
  if len(ids)==2:parent[root(ids[0])]=root(ids[1])
 groups=collections.defaultdict(list)
 for i in range(n):groups[root(i)].append(i)
 components=sorted(groups.values(),key=min);assert sorted(map(len,components))==[800,800,3044,3044]
 old=json.loads((A/'model-plan.json').read_bytes());M=np.array(old['sourceTransform']['matrixRows']);selected=[]
 for ids in components:
  p=tri[ids];lo=p.reshape(-1,3).min(0);hi=p.reshape(-1,3).max(0)
  if lo[0]>=260 or hi[0]>=270:continue
  t=p @ M[:3,:3].T+M[:3,3];closed=collections.Counter();directed=collections.Counter()
  for face in p:
   for j in range(3):v,w=tuple(face[j]),tuple(face[(j+1)%3]);closed[tuple(sorted([v,w]))]+=1;directed[(v,w)]+=1
  assert all(x==2 for x in closed.values())and all(directed[(a,b)]==directed[(b,a)]for a,b in directed);volume=float(np.einsum('ij,ij->i',t[:,0],np.cross(t[:,1],t[:,2])).sum()/6);assert volume>0
  selected.append(dict(id='case-body-native'if len(ids)==3044 else'case-cap-native',sourceFile=name,rawFaceIndices=ids,faceCount=len(ids),matrixRows=M.tolist(),scale=1,transformedBoundsMm=[t.reshape(-1,3).min(0).tolist(),t.reshape(-1,3).max(0).tolist()],signedVolumeMm3=volume,exactRawFloatEdgeManifoldAndOpposedWinding=True))
 assert sorted(z['faceCount']for z in selected)==[800,3044]
 # Independent vertical surface probes identify real native paper/board-seat
 # floors for the subsequent producer. These do not establish electrical pin1.
 probes=[]
 for xy in [(0,0),(0,7),(0,9),(0,-9),(10,0),(-10,0),(0,-11),(0,11),(4,4),(-4,-4),(6,5),(-9.5,0),(9.5,0)]:
  hits=[]
  for z in selected:
   t=tri[z['rawFaceIndices']] @ M[:3,:3].T+M[:3,3];v0=t[:,1]-t[:,0];v1=t[:,2]-t[:,0];v2=np.array([*xy,0])-t[:,0];det=v0[:,0]*v1[:,1]-v0[:,1]*v1[:,0];ok=abs(det)>1e-10;u=np.divide(v2[:,0]*v1[:,1]-v2[:,1]*v1[:,0],det,out=np.zeros(len(det)),where=ok);v=np.divide(v0[:,0]*v2[:,1]-v0[:,1]*v2[:,0],det,out=np.zeros(len(det)),where=ok);ok &= (u>=-1e-8)&(v>=-1e-8)&(u+v<=1+1e-8)
   zz=t[:,0,2]+u*v0[:,2]+v*v1[:,2];hits.extend([dict(part=z['id'],zMm=float(zz[i]))for i in np.flatnonzero(ok)])
  probes.append({'xyMm':list(xy),'verticalSurfaceHits':hits})
 record={'schemaVersion':'1','sku':sku,'sourceFile':name,'sourceSha256':sha(raw),'sourceBytes':len(raw),'producerSha256':sha(pathlib.Path(__file__).read_bytes()),'method':'Original binary-STL faces grouped only across manifold shared edges. Select installed actual coordinate envelope, freeze original rawFaceIndices, rigid Rz(pi)+translation only. Original print copies preserved in source but omitted from model.','installed':selected,'omittedCopiesFaceCount':3844,'surfaceProbes':probes,'zeroNewModelCredit':True};(out/(sku+'.json')).write_bytes(enc(record));print(sku,[(x['id'],x['faceCount'],x['transformedBoundsMm'])for x in selected]);print([(x['xyMm'],[(h['part'],round(h['zMm'],4))for h in x['verticalSurfaceHits']])for x in probes])
