#!/usr/bin/env python3
"""Check native P4 rigid preservation and actual source support/cover clearances."""
import argparse,gzip,hashlib,json
from pathlib import Path
import numpy as np
from shapely.geometry import box,Point

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_text())
def ray(a,x,y):
 tri=a[:,:3].reshape(-1,3,3).astype(float);base=tri[:,0,:2];u=tri[:,1,:2]-base;v=tri[:,2,:2]-base;det=u[:,0]*v[:,1]-u[:,1]*v[:,0];ok=abs(det)>1e-10;delta=np.array([x,y])-base;inv=np.divide(1,det,out=np.zeros_like(det),where=ok);s=(delta[:,0]*v[:,1]-delta[:,1]*v[:,0])*inv;t=(u[:,0]*delta[:,1]-u[:,1]*delta[:,0])*inv;hit=ok&(s>=-1e-8)&(t>=-1e-8)&(s+t<=1+1e-8);return tri[hit,0,2]+s[hit]*(tri[hit,1,2]-tri[hit,0,2])+t[hit]*(tri[hit,2,2]-tri[hit,0,2])
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);args=ap.parse_args();r=args.evidence_root;src=args.source_root/'web/platform/assets/lilygo-t-display-p4';old=read(src/'model.json');dest=r/'payload/web/platform/assets/lilygo-t-display-p4';m=read(dest/'model.json');receipt=read(r/'p4-rebuild-checks.json');b=read(r/'browser/checks.json');assert b['modelSha256']==sha(dest/'model.json')and not b['pageErrors'];raw=np.frombuffer(gzip.decompress((src/old['binary']).read_bytes()),dtype='<f4').reshape(-1,6);out=np.frombuffer((dest/m['binary']).read_bytes(),dtype='<f4').reshape(-1,6);assert np.isfinite(out).all()and max(abs(np.linalg.norm(out[:,3:],axis=1)-1))<1e-5;assert sha(dest/m['binary'])==m['artifacts'][m['binary']];parts={p['name']:p for p in m['parts']};tx=np.array(receipt['canonicalAfterOriginalModel']);rot=tx[:3,:3];assert np.isclose(np.linalg.det(rot),1)and np.allclose(rot.T@rot,np.eye(3));native={};same=[]
 def actual(name):
  p=parts[name];return out[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
 for rec in receipt['nativeComponents']:
  i=rec['component'];p=next(p for p in old['parts']if p.get('sourceComponents')==[i]);v=raw[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']].copy();v[:,:3]=v[:,:3]@rot.T+tx[:3,3];v[:,3:]=v[:,3:]@rot.T;assert np.array_equal(v,actual(rec['part']));native[i]=v;same.append({'component':i,'triangles':len(v)//3,'exactRigidPreservation':True})
 assert len(same)==19 and not m['connectorAnchors']and not m['derivedParts'];screen=m['presentation']['screen'];assert screen['sizeMm']==[41.9904,91.104]and len(screen['holesMm'][0])==48
 footprint=box(-17,-42.75,17,42.75).buffer(5,quad_segs=24);support=[]
 for x in np.linspace(-22,22,23):
  for y in np.linspace(-47.75,47.75,49):
   if not footprint.covers(Point(x,y)):continue
   hits=ray(native[1],x,y);support.append({'xyMm':[x,y],'nativeSupportZMm':float(hits.max())if len(hits)else None})
 highest=max(s['nativeSupportZMm']for s in support if s['nativeSupportZMm']is not None);assert abs(highest-8.98715035)<1e-5;module=actual('tft-module');back=float(module[:,2].min());assert back-highest>.0399
 intersections=[];surroundSamples=[];surround=actual('source-fit-black-surround')
 for x in np.linspace(-24.55,24.55,27):
  for y in np.linspace(-50.85,50.85,53):
   face=ray(surround,x,y)
   if not len(face):continue
   surroundSamples.append([x,y])
   for i in[1,2,3,9]:
    hits=np.unique(np.round(ray(native[i],x,y),5));above=hits[hits>10.48215]
    if len(above)%2:intersections.append({'xyMm':[x,y],'component':i,'sourceCrossingsAboveMidPlane':above.tolist()})
 assert not intersections,'Source-constrained surround penetrates native structure'
 assert len(b['activeCarrierSamples'])==24 and len(b['surroundCoverageSamples'])==8 and b['resetPassed'];assert all(t['bootControl']=='boot'for t in b['displayCarrierTransforms']);assert b['rendererConditionalCandidate']=='e4b962ec2efba48ae75a8126dfbb8153c2705018'
 result={'status':'PASS conditional candidate renderer; exact panel stack estimates, all sockets pending','nativeComponents':same,'nativeTriangleCount':sum(x['triangles']for x in same),'supportScan':{'samples':len(support),'highestZMm':highest,'moduleBackMm':back,'minimumSupportGapMm':back-highest},'surroundNativeStructureScan':{'sourceParts':[1,2,3,9],'surroundBackZMm':10.47715035,'surroundFrontZMm':10.48715035,'sampleCount':len(surroundSamples),'solidIntersections':intersections},'actualRendererEvidence':{'holeRays':len(b['screenHoleRays']),'physicalLensRays':len(b['physicalCameraHoleRays']),'activeCarrierSamples':24,'surroundMaskSamples':8,'GPUHoleRGBA':b['gpuPixelSamples'][0]['rgba'],'UVFullActiveSize':True,'inspectionRotatedResetPoses':4},'noPortCompletionClaim':True,'noPhysicalPermissionAdded':True,'limits':m['limitations']};(r/'independent-checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('P4 independent checks PASS',len(support),'support points')
if __name__=='__main__':main()
