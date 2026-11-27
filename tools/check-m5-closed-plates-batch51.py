#!/usr/bin/env python3
"""Recovered numerical proof for NEW source51 float32 plate buffers, no historical pass reuse."""
import hashlib,json,pathlib
import numpy as np
import trimesh
from shapely.geometry import Polygon,Point
R=pathlib.Path(__file__).resolve().parents[1];IDS=['m5stack-module-lora433-v11-m005','m5stack-module-display-m126','m5stack-module-air-quality-m134','m5stack-module-rs232-m131','m5stack-module-4encodermotor-v11-m138'];sha=lambda b:hashlib.sha256(b).hexdigest()
def write(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,indent=2)+'\n')
suite=[]
for id in IDS:
 A=R/'web/platform/assets'/id;p=json.loads((A/'model-plan.json').read_bytes());mb=(A/'model.json').read_bytes();m=json.loads(mb);binary=(A/'geometry.bin').read_bytes();rows=[];rays=[]
 for q in p['proxies']:
  if q['shape']!='plate':continue
  part=next(v for v in m['parts']if v['name']==q['id']);data=np.frombuffer(binary[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],dtype='<f4').reshape(-1,6);mesh=trimesh.Trimesh(data[:,:3],np.arange(len(data)).reshape(-1,3),process=False);mesh.merge_vertices(digits_vertex=6);poly=Polygon(q['outline'],q.get('holes',[]));expected=poly.area*q['depth'];tol=max(.001,expected*1e-5);M=np.asarray(q.get('matrix',np.eye(4)),float);assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3))and np.isclose(np.linalg.det(M[:3,:3]),1)
  row={'part':q['id'],'watertight':bool(mesh.is_watertight),'windingConsistent':bool(mesh.is_winding_consistent),'signedVolumeMm3':float(mesh.volume),'independentPolygonAreaTimesDepthMm3':expected,'volumeErrorMm3':float(abs(mesh.volume-expected)),'toleranceMm3':tol};row['pass']=bool(mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>0 and abs(mesh.volume-expected)<tol);assert row['pass'],row;rows.append(row)
  def add(label,point,normal):
   n=M[:3,:3]@np.asarray(normal,float);v=M[:3,:3]@np.asarray(point,float)+M[:3,3];rays.append({'part':q['id'],'label':label,'startMm':(v+n*.01).tolist(),'direction':(-n).tolist(),'distanceMm':.01,'outwardNormal':n.tolist()})
  for hi,loop in enumerate([q['outline']]+q.get('holes',[])):
   for i,(a,b)in enumerate(zip(loop,loop[1:]+loop[:1])):
    a=np.asarray(a,float);b=np.asarray(b,float);e=b-a;length=np.linalg.norm(e)
    if length<1e-8:continue
    mid=(a+b)/2;n=np.array([e[1],-e[0]])/length;eps=min(.001,length*.05)
    if poly.contains(Point(*(mid+n*eps))):n=-n
    assert not poly.contains(Point(*(mid+n*eps)))and poly.contains(Point(*(mid-n*eps)));add(f'boundary-{hi}-{i}',[*mid,q['centerZ']],[*n,0])
  t=poly.representative_point();add('top',[t.x,t.y,q['centerZ']+q['depth']/2],[0,0,1]);add('bottom',[t.x,t.y,q['centerZ']-q['depth']/2],[0,0,-1])
 write(R/'docs/platform/evidence'/id/'closed-plate-check.json',{'schemaVersion':'1','id':id,'modelSha256':sha(mb),'geometrySha256':m['artifacts']['geometry.bin'],'method':'Actualfloat32 buffers, sixdecimal analysisweld, watertight +positivevolume vsindependent sourcePolygon*depth. Outward solid/void boundary sourceclassification; no tolerancewidening.','generatedSolids':rows});suite.append({'id':id,'modelSha256':sha(mb),'probes':rays})
write(R/'docs/platform/evidence/m5-accessory-batch51/plate-boundary-probes.json',{'schemaVersion':'1','models':suite})
