#!/usr/bin/env python3
"""Replay own STEP front lips, original raw voids and independent rear-photo chirality."""
import argparse,gzip,hashlib,importlib.util,importlib.metadata,json,math,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_EDGE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface,BRepAdaptor_Curve
from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Circle
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt

def sha(b):return hashlib.sha256(b).hexdigest()
def load(name):
 p=Path(__file__).with_name(name);sp=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m

def register_photo(photo,binding,bounds):
 assert sha(photo.read_bytes())==binding['historicalSource']['sha256']=='224ee5042a718a7c6694c70076d07eb138d2ac79a63386a9ccb39dc299cff986';img=np.array(Image.open(photo).convert('RGB'));landmarks=[]
 for index,roi in [(3,[185,300,218,333]),(2,[577,297,611,330]),(9,[267,568,301,600]),(10,[502,568,536,601])]:
  x0,y0,x1,y1=roi;crop=img[y0:y1,x0:x1].astype(float);R,G,B=crop[:,:,0],crop[:,:,1],crop[:,:,2];mask=(R-B>35)&(G-B>20)&(R>130)&(G>110);yy,xx=np.where(mask);assert len(xx)>50;landmarks.append({'sourceComponent':index,'sourceXYmm':bounds[index].mean(0)[:2].tolist(),'roiPixels':roi,'goldPixels':len(xx),'observedPixels':[float(xx.mean()+x0),float(yy.mean()+y0)]})
 X=np.array([r['sourceXYmm']+[1]for r in landmarks]);Y=np.array([r['observedPixels']for r in landmarks]);A=np.linalg.lstsq(X,Y,rcond=None)[0].T
 for r in landmarks:r['projectedPixels']=(A @ np.r_[r['sourceXYmm'],1]).tolist();r['residualPixels']=float(np.linalg.norm(np.array(r['projectedPixels'])-r['observedPixels']))
 assert max(r['residualPixels']for r in landmarks)<1;checks=[]
 for index,roi,label in [(11,[462,206,591,338],'unique visible microSD shell'),(6,[175,341,205,370],'BOOT-side neutral actuator region')]:
  x0,y0,x1,y1=roi;crop=img[y0:y1,x0:x1].astype(float);mask=(crop.min(2)>120)&(np.ptp(crop,axis=2)<45);yy,xx=np.where(mask);assert len(xx)>40;obs=np.array([xx.mean()+x0,yy.mean()+y0]);xy=bounds[index].mean(0)[:2];mirror=np.array([-xy[0],xy[1]]);actual=np.linalg.solve(A[:,:2],obs-A[:,2]);res=float(np.linalg.norm(actual-xy));counter=float(np.linalg.norm(actual-mirror));assert res<2 and counter>30;checks.append({'sourceComponent':index,'semantic':label,'roiPixels':roi,'neutralPixels':len(xx),'observedVisibleRegionCentroidPixels':obs.tolist(),'sourceComponentBboxCentreXYmm':xy.tolist(),'projectedBboxCentrePixels':(A @ np.r_[xy,1]).tolist(),'independentNonFitResidualMm':res,'mirrorCounterexamplePixels':(A @ np.r_[mirror,1]).tolist(),'mirrorCounterexampleMm':counter,'scope':'Visible-region centroid confirms handedness/identity only, not mouth/actuator or production-pose metrology.'})
 return{'sourcePhotoSha256':sha(photo.read_bytes()),'sourceImagePixels':[img.shape[1],img.shape[0]],'registrationLandmarks':landmarks,'pixelFromSourceXY':A.tolist(),'maxStandoffResidualPixels':max(r['residualPixels']for r in landmarks),'independentAsymmetricChecks':checks,'manualSilkscreenIdentity':{'nativeUsbTextRoiPixels':[254,513,286,540],'uartUsbTextRoiPixels':[516,509,551,539],'observation':'Original photo USB is beside image-left source345, UART beside image-right source367; independent unique microSD and BOOT-side feature reject mirror.','determinantAloneNotProof':True},'noUsbOrRfPointUsedForRegistration':True,'noModelMoveScaleOrPhotoEdit':True,'sourceRecordReusedNotRecaptured':binding['historicalSource']}

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--asset-root',type=Path,required=True);ap.add_argument('--model',type=Path,required=True);ap.add_argument('--photo-binding',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();m=json.loads(a.model.read_text());mid='waveshare-esp32-s3-touch-lcd-2-1';assert m['id']==mid;carrier=next(p for p in m['parts']if p['name']=='native-components-18');assert carrier['sourceComponents']==[345,367]and carrier['vertexCount']==41640;stored=(a.asset_root/'source.stp.gz').read_bytes();cad=gzip.decompress(stored);source=next(s for s in m['provenance']['sources']if s['id']=='official-cad');assert sha(cad)==source['sha256']and len(cad)==source['bytes'];binary=(a.asset_root/m['binary']).read_bytes();assert sha(binary)==m['artifacts'][m['binary']];raw=gzip.decompress(binary);whole=np.frombuffer(raw,'<f4').reshape(-1,6).astype(float);v=np.frombuffer(raw,'<f4',offset=carrier['byteOffset'],count=carrier['vertexCount']*6).reshape(-1,6).astype(float);assert not any(abs(v[:,0])<1);builder=load('build-waveshare-models.py');loops=load('waveshare-mouth-face-loops-20261201.py');cross=load('add-waveshare-c3lcd147-tf-20261202.py');records=[]
 with tempfile.TemporaryDirectory(prefix='touch21-dual-usb-source-')as tmp:
  p=Path(tmp)/'source.step';p.write_bytes(cad);shapes=builder.topology(p);assert len(shapes)==522;bounds={i:builder.bounds(shapes[i])for i in [2,3,6,9,10,11,345,367]};photo=register_photo(a.asset_root/'back-photo.jpg',json.loads(a.photo_binding.read_text()),bounds)
  for index in [345,367]:
   sign=1 if index==345 else -1;shape=shapes[index];ex=TopExp_Explorer(shape,TopAbs_FACE);faces=[];i=0
   while ex.More():
    face=TopoDS.Face_s(ex.Current());surface=BRepAdaptor_Surface(face)
    if surface.GetType()==GeomAbs_Plane:
     plane=surface.Plane();axis=plane.Axis().Direction();n=np.array([axis.X(),axis.Y(),axis.Z()]);n*=(-1 if face.Orientation()==TopAbs_REVERSED else 1)
     if abs(n[2])<1e-6 and n[1]<-.5 and n[0]*sign>.5:
      loc=plane.Location();props=GProp_GProps();BRepGProp.SurfaceProperties_s(face,props);edges=TopExp_Explorer(face,TopAbs_EDGE);circles=[]
      while edges.More():
       curve=BRepAdaptor_Curve(TopoDS.Edge_s(edges.Current()))
       if curve.GetType()==GeomAbs_Circle:
        c=curve.Circle();xyz=c.Location();circles.append({'radiusMm':c.Radius(),'centreMm':[xyz.X(),xyz.Y(),xyz.Z()]})
       edges.Next()
      faces.append({'faceIndex':i,'outwardNormal':n.tolist(),'planeSupportMm':float(np.dot(n,[loc.X(),loc.Y(),loc.Z()])),'areaMm2':props.Mass(),'boundsMm':builder.bounds(face).tolist(),'circleEdges':circles})
    ex.Next();i+=1
   front=max(faces,key=lambda f:f['planeSupportMm']);assert front['faceIndex']==46 and len(front['circleEdges'])==8;n=np.array(front['outwardNormal']);n[2]=0;n/=np.linalg.norm(n);t=np.array([-n[1],n[0],0]);Q=np.array([t,[0,0,1],n]).T;outer=np.array([c['centreMm']for c in front['circleEdges']if abs(c['radiusMm']-1.28)<1e-6]);assert len(outer)==4;point=outer.mean(0);assert abs(point @ n-front['planeSupportMm'])<1e-6;subset=v[v[:,0]*sign>0];assert len(subset)==20820;local=subset.copy();local[:,:3]=subset[:,:3] @ Q;local[:,3:]=subset[:,3:] @ Q;q=float(local[:,2].max());assert abs(q-front['planeSupportMm'])<2e-6;faceLoops,count=loops.face_loops(local,q);assert count==74 and len(faceLoops)==1;allLocal=whole.copy();allLocal[:,:3]=whole[:,:3] @ Q;allLocal[:,3:]=whole[:,3:] @ Q;samples=[]
   for dt in [-2.4,0,2.4]:
    for dz in [-.75,0,.75]:
     world=point+t*dt+np.array([0,0,dz]);c=world @ Q;hits=cross.crossings(allLocal,float(c[0]),float(c[1]));outward=[q for q in hits if q>c[2]+.001];near=[q for q in hits if c[2]-.019<q<c[2]+.001];assert not outward and not near;states=[]
     for depth in [0,-.019]:
      p=world+n*depth;state=str(BRepClass3d_SolidClassifier(shape,gp_Pnt(*p.tolist()),1e-7).State());assert state.endswith('TopAbs_OUT');states.append({'offsetAlongNormalMm':depth,'state':state})
     samples.append({'absoluteMm':world.tolist(),'originalAllPartCrossingsAlongNormalMm':hits,'outwardBeyondMouthHits':outward,'near019mmHits':near,'independentStepSolidPointChecks':states})
   records.append({'sourceComponent':index,'id':'usb-c'if index==345 else'uart-usb-c','carrierPart':'native-components-18','sourceRawVertices':len(subset),'sourceRawInterleavedSha256':sha(subset.astype('<f4').tobytes()),'pointMm':point.tolist(),'normal':n.tolist(),'tangent':t.tolist(),'yawDegrees':math.degrees(math.atan2(n[1],n[0])),'sourceAnalyticMouthSupportMm':front['planeSupportMm'],'rawFrontSupportMm':q,'sourceFrontFace':front,'rawFrontTriangles':count,'rawFrontBoundaries':faceLoops,'frontBoundaryScope':'One actual source boundary includes0.01mm top slit; do not invent two closed loops or change native lip.','analyticInnerApertureMm':[8.54,2.76],'analyticOuterLipMm':[8.94,3.16],'samples':samples,'allOriginalRawSourcePartsRetained':True,'allOriginalPartsIncluded':True,'noCarrierIgnored':True,'observedImageSide':'left USB'if index==345 else'right UART'})
 deviation=abs(records[1]['yawDegrees']-(-180-records[0]['yawDegrees']));assert .49<deviation<.50;result={'status':'source-measurement-only-not-whole-product-accepted','targetId':mid,'requiresDepthMaterial':'a1a3bca0fafb33fafc49701fb1f4040d2d9bdd4b','sourceModelSha256':sha(a.model.read_bytes()),'originalSourceSha256':sha(cad),'originalSourceBytes':len(cad),'storedSourceSha256':sha(stored),'geometrySha256':sha(binary),'geometryRawSha256':sha(raw),'toolSha256':sha(Path(__file__).read_bytes()),'helpers':{n:sha(Path(__file__).with_name(n).read_bytes())for n in ['build-waveshare-models.py','waveshare-mouth-face-loops-20261201.py','add-waveshare-c3lcd147-tf-20261202.py']},'versions':{n:importlib.metadata.version(n)for n in ['numpy','Pillow','cadquery-ocp']},'nativeTopologyCount':522,'photoRegister':photo,'mirrorYawDeviationDegrees':deviation,'mouths':records,'normalInfiniteMeshChecksNotFiniteCameraAcceptance':True,'newCaptures':0};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'mouths':len(records),'yawDeviationDegrees':deviation,'nativeFaces':[r['sourceFrontFace']['faceIndex']for r in records],'wholeModelOutsideNormalsClear':18,'photoResidualsMm':[r['independentNonFitResidualMm']for r in photo['independentAsymmetricChecks']]}))
if __name__=='__main__':main()
