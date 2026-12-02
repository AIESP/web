#!/usr/bin/env python3
"""Measure the inward-facing own12P mouth; preserve remote blockers/photo discrepancy."""
import argparse,gzip,hashlib,importlib.util,json,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def load(name):
 p=Path(__file__).with_name(name);s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--asset-root',type=Path,required=True);ap.add_argument('--frozen-usb',type=Path,required=True);ap.add_argument('--frozen-wire',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();mid='waveshare-esp32-s3-touch-lcd-2-1';mf=a.frozen_wire/'payload/web/platform/assets'/mid/'model.json';assert sha(mf)=='ee83e709316a1dc98d687855c2f74102c559d030eee23c94e1a62163749bfb61';m=json.loads(mf.read_text());raw=gzip.decompress((a.asset_root/m['binary']).read_bytes());part=next(p for p in m['parts']if p['name']=='native-components-17');assert part['sourceComponents']==[7,8,12];vv=np.frombuffer(raw,'<f4',offset=part['byteOffset'],count=part['vertexCount']*6).reshape(-1,3,6).astype(float);vv=vv[np.all((vv[:,:,0]>15)&(vv[:,:,1]>15),axis=1)].reshape(-1,6);assert len(vv)==5052;cross=load('add-waveshare-c3lcd147-tf-20261202.py');loops=load('waveshare-mouth-face-loops-20261201.py');builder=load('build-waveshare-models.py');cad=gzip.decompress((a.asset_root/'source.stp.gz').read_bytes());assert hashlib.sha256(cad).hexdigest()==next(s for s in m['provenance']['sources']if s['id']=='official-cad')['sha256'];planes=[]
 with tempfile.TemporaryDirectory(prefix='touch21-twelve-own-source-')as tmp:
  p=Path(tmp)/'source.step';p.write_bytes(cad);shapes=builder.topology(p);assert len(shapes)==522;ex=TopExp_Explorer(shapes[12],TopAbs_FACE);i=0
  while ex.More():
   f=TopoDS.Face_s(ex.Current());s=BRepAdaptor_Surface(f)
   if s.GetType()==GeomAbs_Plane:
    plane=s.Plane();axis=plane.Axis().Direction();n=np.array([axis.X(),axis.Y(),axis.Z()])*(-1 if f.Orientation()==TopAbs_REVERSED else 1);bounds=builder.bounds(f)
    if abs(n[0])>.6 and abs(n[1])>.6:planes.append({'face':i,'normal':n.tolist(),'supportMm':float(n @ np.array([plane.Location().X(),plane.Location().Y(),plane.Location().Z()])),'boundsMm':bounds.tolist()})
   i+=1;ex.Next()
 face0=next(p for p in planes if p['face']==0);n=np.array(face0['normal']);assert n[0]<-.7 and n[1]<-.7;t=np.array([-n[1],n[0],0]);Q=np.array([t,[0,0,1],n]).T;q=face0['supportMm'];local=vv.copy();local[:,:3]=vv[:,:3]@Q;local[:,3:]=vv[:,3:]@Q;ls,nt=loops.face_loops(local,q);inner=next(l for l in ls if l['vertices']==12);assert np.allclose(inner['sizeMm'],[13.56,2.24935]);u,z=inner['centerMm'];pos=u*t+q*n;pos[2]=z;tips=[]
 for f in planes:
  if np.allclose(f['normal'],n)and abs(f['supportMm']-(q-.5))<1e-7:
   centre=np.array(f['boundsMm']).mean(0);tips.append({'face':f['face'],'centreMm':centre.tolist(),'tangentMm':float(centre@t)})
 tips.sort(key=lambda f:f['tangentMm']);assert len(tips)==12;pitch=np.diff([f['tangentMm']for f in tips]);assert np.allclose(pitch,1);parts={}
 for p in m['parts']:
  v=np.frombuffer(raw,'<f4',offset=p['byteOffset'],count=p['vertexCount']*6).reshape(-1,6).astype(float);w=v.copy();w[:,:3]=v[:,:3]@Q;w[:,3:]=v[:,3:]@Q;parts[p['name']]=w
 samples=[];profiles=[];body=m['derivedParts'][0]['geometry'];assert len(m['derivedParts'])==1;bodyRear=body['centerMm'][2]-body['sizeMm'][2]/2
 for zz in[z-.45,z,z+.45]:
  xs=cross.crossings(local[:,[2,1,0,5,4,3]],q-.02,float(zz));gap=next((lo,hi)for lo,hi in zip(xs,xs[1:])if lo<u<hi);profiles.append({'zMm':zz,'allCrossingsMm':xs,'actualKeyedVoidMm':gap});assert zz<bodyRear
  for uu in np.linspace(gap[0]+.2,gap[1]-.2,5):
   p=uu*t+q*n;p[2]=zz;near=[];full=[]
   for name,v in parts.items():
    hits=cross.crossings(v,float(uu),float(zz));short=[h for h in hits if q-.019<h<q+.1];long=[h for h in hits if h>q+.001]
    if short:near.append({'part':name,'supportsMm':short})
    if long:full.append({'part':name,'supportsMm':long})
   assert not near;samples.append({'absoluteLocalMm':p.tolist(),'near119MicronBlockers':near,'wholeNativeInfiniteOutsideBlockers':full,'estimatedSocExcludedByZ':{'sampleZmm':zz,'bodyRearZmm':bodyRear,'clearanceMm':bodyRear-zz}})
 # Keep the initial broad source-photo mask as a negative, not a fitted translation.
 reg=json.loads((a.frozen_usb/'source-measurement.json').read_text())['photoRegister'];photo=a.asset_root/'back-photo.jpg';assert sha(photo)==reg['sourcePhotoSha256'];A=np.array(reg['pixelFromSourceXY']);rgb=np.array(Image.open(photo).convert('RGB'));roi=[200,190,320,300];x0,y0,x1,y1=roi;sub=rgb[y0:y1+1,x0:x1+1];mask=(sub.min(2)>150)&((sub.max(2).astype(float)-sub.min(2))<45);seen=set();components=[]
 for yy,xx in zip(*np.nonzero(mask)):
  if(yy,xx)in seen:continue
  todo=[(yy,xx)];pts=[];seen.add((yy,xx))
  while todo:
   y,x=todo.pop();pts.append([x+x0,y+y0])
   for dy,dx in[(0,1),(0,-1),(1,0),(-1,0)]:
    k=(y+dy,x+dx)
    if 0<=k[0]<mask.shape[0]and 0<=k[1]<mask.shape[1]and mask[k]and k not in seen:seen.add(k);todo.append(k)
  if len(pts)>40:
   pts=np.array(pts);components.append({'pixels':len(pts),'centroidPx':pts.mean(0).tolist(),'boundsPx':[pts.min(0).tolist(),pts.max(0).tolist()]})
 components.sort(key=lambda p:p['pixels'],reverse=True);bbox=builder.bounds(shapes[12]);centre=bbox.mean(0);pred=A@np.r_[centre[:2],1];res=float(np.linalg.norm((pred-components[0]['centroidPx'])/np.linalg.norm(A[:,:2],axis=1)));assert res>1.2;outside=next(f for f in planes if f['face']==54);result={'requiresMaterial':'1a33b1e3a99322791fe7aed3d6d1c3bc356fcbf5','inputModelSha256':sha(mf),'sourceOriginalCadSha256':hashlib.sha256(cad).hexdigest(),'storedGeometrySha256':m['artifacts'][m['binary']],'sourceComponent':12,'parentPart':part['name'],'sourceSliceVertices':len(vv),'sourceSliceSha256':hashlib.sha256(vv.astype('<f4').tobytes()).hexdigest(),'actualInwardEntryFace0':face0,'rejectedOutwardSolderTailFace54':outside,'normal':n.tolist(),'tangent':t.tolist(),'positionMm':pos.tolist(),'allEntryLoops':ls,'frontTriangleCount':nt,'innerKeyedLoop':inner,'actual12MetalTipFaces':tips,'actualTipPitchMm':pitch.tolist(),'tipsBehindEntryMm':.5,'profiles':profiles,'samples':samples,'near119MicronClearSamples':15,'wholeNativeInfiniteOutsideClearSamples':sum(not s['wholeNativeInfiniteOutsideBlockers']for s in samples),'estimatedSocAllSamplesExcludedByZ':True,'photoNegative':{'sourcePhotoSha256':sha(photo),'fixedRegister':reg,'roiPx':roi,'maskMinAllChannelsExclusive':150,'maskChannelRangeExclusive':45,'components':components,'nativeWholeComponentBBoxCentreMm':centre.tolist(),'predictedBBoxCentrePx':pred.tolist(),'largestNeutralRegionResidualMm':res,'referenceBudgetMm':1.2,'actualProductionPoseAccepted':False,'limitations':'Broad neutral region centroid versus whole CAD bbox is not exact plastic-body homologous point metrology. Segmentation bias, hidden terminals, camera parallax or PCB revision may contribute; this discrepancy is not by itself proof CAD is wrong. No pose/reflection/scale fitted or moved to reduce residual.'},'finiteAndActualGpuNotClaimedByThisMeasure':True,'otherPortsEstimatedSocAndAllGeometryUnchanged':True,'newCaptures':0,'toolSha256':sha(Path(__file__)),'helpers':{f:sha(Path(__file__).with_name(f))for f in ['build-waveshare-models.py','add-waveshare-c3lcd147-tf-20261202.py','waveshare-mouth-face-loops-20261201.py']}};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'pointMm':pos.tolist(),'nearClear':15,'infiniteOutsideClear':result['wholeNativeInfiniteOutsideClearSamples'],'photoRegionResidualMm':res,'poseAccepted':False}))
if __name__=='__main__':main()
