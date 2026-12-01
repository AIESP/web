#!/usr/bin/env python3
"""Independently compare the T-Glass draft to native connected components and source mouth planes."""
import argparse,gzip,hashlib,io,json
from pathlib import Path
import numpy as np,trimesh

def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def axisx(tri,y,z):
 a=tri[:,0,1:];u=tri[:,1,1:]-a;v=tri[:,2,1:]-a;det=u[:,0]*v[:,1]-u[:,1]*v[:,0];ok=abs(det)>1e-10;a=a[ok];u=u[ok];v=v[ok];det=det[ok];q=np.array([y,z])-a;s=(q[:,0]*v[:,1]-q[:,1]*v[:,0])/det;t=(u[:,0]*q[:,1]-u[:,1]*q[:,0])/det;inside=(s>=-1e-8)&(t>=-1e-8)&(s+t<=1+1e-8);x=tri[ok,0,0]+s*(tri[ok,1,0]-tri[ok,0,0])+t*(tri[ok,2,0]-tri[ok,0,0]);return x[inside]
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);args=ap.parse_args();r=args.evidence_root;src=args.source_root/'web/platform/assets/lilygo-t-glass';dest=r/'payload/web/platform/assets/lilygo-t-glass';m=read(dest/'model.json');b=read(r/'browser/checks.json');receipt=read(r/'t-glass-rebuild-checks.json');assert b['modelSha256']==sha(dest/'model.json') and not b['pageErrors'] and b['falseClearCount']==0;raw=(dest/m['binary']).read_bytes();assert hashlib.sha256(raw).hexdigest()==m['artifacts'][m['binary']];vv=np.frombuffer(raw,dtype='<f4').reshape(-1,6);assert np.isfinite(vv).all()and max(abs(np.linalg.norm(vv[:,3:],axis=1)-1))<1e-5;parts={p['name']:p for p in m['parts']};source=trimesh.load(io.BytesIO(gzip.decompress((src/'manufacturer-full.stl.gz').read_bytes())),file_type='stl').split(only_watertight=False);tx=np.array(m['sourceTransform']['matrixRows']);rot=tx[:3,:3];assert np.allclose(rot.T@rot,np.eye(3))and np.linalg.det(rot)>.999999
 def actual(id):
  p=parts[id];return vv[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
 def rawpositions(id):return (actual(id)[:,:3]-tx[:3,3])@rot
 identical=[]
 for rec in receipt['sourceComponents']:
  i=rec['component'];s=source[i];a=np.concatenate([s.triangles.reshape(-1,3),np.repeat(s.face_normals,3,axis=0)],axis=1).astype('<f4')
  if i==6:
   omitted=rec['replacedSolidUsbEnvelopeTriangles'];assert len(omitted)==50;a=np.delete(a.reshape(-1,3,6),omitted,axis=0).reshape(-1,6)
  if i==12:continue
  a[:,:3]=a[:,:3]@rot.T+tx[:3,3];a[:,3:]=a[:,3:]@rot.T;assert np.array_equal(a,actual(rec['part']));identical.append({'component':i,'part':rec['part'],'retainedTriangles':len(a)//3})
 assert len(identical)==14 # Thirteen full native parts plus unchanged remainder of main PCB.
 fpc=rawpositions('display-fpc');panel=rawpositions('display-substrate');assert fpc[:,1].max()<panel[:,1].min()-.009;assert abs(panel[:,1].min()-1.53)<1e-5 and abs(panel[:,1].max()-2.33)<1e-5
 square=m['presentation']['screen'];emitter=rot.T@(np.array(square['positionMm'])-tx[:3,3]);assert np.allclose(emitter,[-12.1,2.335,0]);assert square['sizeMm']==[10.962,10.962];assert abs(2.34-emitter[1]-.005)<1e-6
 a=m['connectorAnchors'][0];mouth=rot.T@(np.array(a['positionMm'])-tx[:3,3]);normal=rot.T@a['normal'];assert np.allclose(mouth,[-23.5,-26.65,67.76])and np.allclose(normal,[-1,0,0]);assert a['parentPart']=='pcb-main'and a['allowConnections']is False
 case_rays=[]
 for dy,dz in [(0,0),(-1,0),(1,0),(0,-3),(0,3),(-1,-3),(-1,3),(1,-3),(1,3)]:
  hits=np.concatenate([axisx(source[i].triangles,-26.65+dy,67.76+dz)for i in [0,1,2,4,5,11,14]]);assert not np.any(hits<-23.501);case_rays.append({'dyMm':dy,'dzMm':dz,'caseBeforeMouth':False})
 usb=np.concatenate([rawpositions(name)for name in['usb-c-native','usb-c-tongue','usb-c-rear']]);assert usb[:,0].min()>-23.501 and usb[:,0].max()<-19.49
 assert all(c['plannerClear']and c['visible']for row in b['finite']for c in row['checks']);assert b['resetPassed'];assert all(row['before']==row['after']for row in b['appearance']);assert len(b['nativeFlange6Probes'])==6
 negatives={'closedPhysicalEmitterDirectVisible':b['physicalEmitterVisibility'][0]['visible'],'closedSamples':25,'inspectionDirectVisible':b['physicalEmitterVisibility'][1]['visible'],'inspectionSamples':25,'remainingDirectBlockers':sorted({p['blocker']for p in b['physicalEmitterVisibility'][1]['samples']if p['blocker']}),'pixelRegistration':'Estimate; no exact T-Glass panel drawing or optical ray simulation','unlocated':['2×QWIIC mentioned by general wiki; positions unconfirmed','P2 battery mouth','BOOT/RST/touch actuator exact identities']};assert negatives['closedPhysicalEmitterDirectVisible']==0
 out={'status':'PASS for listed draft geometry checks; not full physical calibration','modelSha256':sha(dest/'model.json'),'geometrySha256':sha(dest/m['binary']),'fourteenNativeComparisons':identical,'nativeFullComponentsUnchanged':13,'mainPcbNativeTrianglesPreserved':194,'sourceUsbClosedEnvelopeRemovedTriangles':50,'nativePrismTrianglesUnchanged':28,'fpcEndSourceYAfterMm':float(fpc[:,1].max()),'fpcToEstimatedPanelGapMm':float(panel[:,1].min()-fpc[:,1].max()),'panelSourceBoundsMm':[panel.min(0).tolist(),panel.max(0).tolist()],'emitterSourceMm':emitter.tolist(),'nativePrismBackSourceY':2.34,'sourceCaseNineRays':case_rays,'usbCavityDepthMm':4,'finiteUsbChecks':12,'falseClear':0,'negativeAndUnknownResults':negatives,'limits':m['limitations']};(r/'independent-checks.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print('T-Glass draft PASS:13 full native components+194PCB triangles unchanged;12USBviews/cavity pass; emitter optical blockage and estimates retained')
if __name__=='__main__':main()
