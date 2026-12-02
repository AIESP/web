#!/usr/bin/env python3
"""Measure the actual TF entrance profile, distinct from the forward lock ear."""
import argparse,gzip,hashlib,importlib.util,json,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt

def sha(b):return hashlib.sha256(b).hexdigest()
def load(name):
 p=Path(__file__).with_name(name);s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--asset-root',type=Path,required=True);ap.add_argument('--frozen-usb',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();mid='waveshare-esp32-s3-touch-lcd-2-1';assert sha((a.frozen_usb/'source-checks.json').read_bytes())=='ed2441cf2e090947eec94447bf323849c678f651862a57c40ea4e21e34fb0500';record=json.loads((a.frozen_usb/'source-checks.json').read_text())['models'][0];mb=(a.frozen_usb/'payload/web/platform/assets'/mid/'model.json').read_bytes();assert sha(mb)==record['modelSha256'];m=json.loads(mb);part=next(p for p in m['parts']if p['name']=='native-components-12');assert part['sourceComponents']==[11]and part['vertexCount']==110010;binbody=(a.asset_root/m['binary']).read_bytes();assert sha(binbody)==m['artifacts'][m['binary']];raw=gzip.decompress(binbody);whole=np.frombuffer(raw,'<f4').reshape(-1,6).astype(float);v=np.frombuffer(raw,'<f4',offset=part['byteOffset'],count=part['vertexCount']*6).reshape(-1,6).astype(float);cadstored=(a.asset_root/'source.stp.gz').read_bytes();cad=gzip.decompress(cadstored);source=next(s for s in m['provenance']['sources']if s['id']=='official-cad');assert sha(cad)==source['sha256'];builder=load('build-waveshare-models.py');cross=load('add-waveshare-c3lcd147-tf-20261202.py');faces=[]
 with tempfile.TemporaryDirectory(prefix='touch21-tf-actual-mouth-')as tmp:
  p=Path(tmp)/'source.step';p.write_bytes(cad);shapes=builder.topology(p);assert len(shapes)==522;shape=shapes[11];ex=TopExp_Explorer(shape,TopAbs_FACE);i=0
  while ex.More():
   f=TopoDS.Face_s(ex.Current())
   if i in[162,994]:
    s=BRepAdaptor_Surface(f);assert s.GetType()==GeomAbs_Plane;plane=s.Plane();axis=plane.Axis().Direction();n=np.array([axis.X(),axis.Y(),axis.Z()]);n*=(-1 if f.Orientation()==TopAbs_REVERSED else 1);loc=plane.Location();faces.append({'index':i,'normal':n.tolist(),'supportMm':float(n @ np.array([loc.X(),loc.Y(),loc.Z()])),'boundsMm':builder.bounds(f).tolist()})
   ex.Next();i+=1
  front=next(f for f in faces if f['index']==162);ear=next(f for f in faces if f['index']==994);n=np.array(front['normal']);assert n[0]<-.6 and n[1]>.7 and abs(n[2])<1e-8;n[2]=0;n/=np.linalg.norm(n);assert abs(ear['supportMm']-front['supportMm']-.7)<1e-8;t=np.array([-n[1],n[0],0]);Q=np.array([t,[0,0,1],n]).T;q=front['supportMm'];local=v.copy();local[:,:3]=v[:,:3] @ Q;local[:,3:]=v[:,3:] @ Q;allv=whole.copy();allv[:,:3]=whole[:,:3] @ Q;allv[:,3:]=whole[:,3:] @ Q
  def vertical(u,d):return cross.crossings(local[:,[0,2,1,3,5,4]],float(u),q-d)
  def lateral(z,d):return cross.crossings(local[:,[1,2,0,4,5,3]],float(z),q-d)
  inset=.00001;u=float((local[:,0].min()+local[:,0].max())/2);zs=vertical(u,inset);assert len(zs)==4;z=sum(zs[1:3])/2;xs=lateral(z,inset);frontXs=xs.copy();gap=next((lo,hi)for lo,hi in zip(xs,xs[1:])if lo<u<hi);u=sum(gap)/2;frontZ=vertical(u,inset);z=sum(frontZ[1:3])/2;point=u*t+q*n;point[2]=z;inside=vertical(u,.02);samples=[];profiles=[]
  for zz in [inside[1]+.15,z,inside[2]-.15]:
   xs=lateral(zz,.02);g=next((lo,hi)for lo,hi in zip(xs,xs[1:])if lo<u<hi);profiles.append({'zMm':float(zz),'allWidthCrossingsMm':xs,'actualKeyedVoidMm':g})
   for xx in np.linspace(g[0]+.15,g[1]-.15,5):
    pos=xx*t+q*n;pos[2]=zz;hits=cross.crossings(allv,float(xx),float(zz));near=[h for h in hits if q-.019<h<q+.001];outside=[h for h in hits if h>q+.001];assert not near;states=[]
    for d in[0,-.019]:
     p=pos+n*d;state=str(BRepClass3d_SolidClassifier(shape,gp_Pnt(*p.tolist()),1e-7).State());assert state.endswith('TopAbs_OUT');states.append({'offsetAlongNormalMm':d,'state':state})
    samples.append({'absoluteMm':pos.tolist(),'tangentZmm':[float(xx),float(zz)],'normalCrossingsAllNativeMm':hits,'near019mmBlockers':near,'fullOutsideBlockers':outside,'independentStepVoidChecks':states})
  old=json.loads((a.frozen_usb/'source-measurement.json').read_text());reg=old['photoRegister'];photo=a.asset_root/'back-photo.jpg';assert sha(photo.read_bytes())==reg['sourcePhotoSha256'];img=np.array(Image.open(photo).convert('RGB'));A=np.array(reg['pixelFromSourceXY']);scan=[]
  for d in np.arange(-1.5,1.5001,.15):
   pixel=A @ np.r_[(point+n*d)[:2],1];xy=np.rint(pixel).astype(int);scan.append({'normalOffsetMm':round(float(d),6),'pixel':xy.tolist(),'rgb':img[xy[1],xy[0]].tolist()})
  drops=[{'before':left,'after':right,'minRgbDrop':min(left['rgb'])-min(right['rgb'])}for left,right in zip(scan,scan[1:])if left['pixel']!=right['pixel']];edge=max(drops,key=lambda x:x['minRgbDrop']);assert edge['minRgbDrop']>60;edgeOffset=(edge['before']['normalOffsetMm']+edge['after']['normalOffsetMm'])/2;assert abs(edgeOffset)<.5
  result={'requiresMaterial':'948ec4f572f9e851f99d42e6ab75226bd1f993ca','inputModelSha256':sha(mb),'sourceOriginalSha256':sha(cad),'sourceStoredSha256':sha(cadstored),'geometrySha256':sha(binbody),'sourceRawTfSliceSha256':sha(v.astype('<f4').tobytes()),'sourceComponent':11,'sourceRawVertices':len(v),'parentPart':part['name'],'actualCoreFrontFace':front,'forwardLockEarFace':ear,'normal':n.tolist(),'tangent':t.tolist(),'positionMm':point.tolist(),'actualCoreLipPlaneSupportMm':q,'wholeMeshMaxForwardSupportMm':float(local[:,2].max()),'actualAnalyticEarAheadMm':ear['supportMm']-q,'frontProfileProbeInsetMm':inset,'frontCentralVerticalZmm':frontZ,'frontCentralWidthCrossingsMm':frontXs,'frontVoidRangeMm':gap,'frontWidthMm':gap[1]-gap[0],'inward20umCentralVerticalZmm':inside,'inward20umKeyedProfiles':profiles,'samples':samples,'sourceNearClearSamples':15,'fullNativeInfiniteNormalClearSamples':sum(not s['fullOutsideBlockers']for s in samples),'completeNormalNotMerely2mmRay':True,'finiteCameraNotClaimedByThisSourceMeasure':True,'photoFrontRoofEdge':{'originalPhotoSha256':sha(photo.read_bytes()),'fixedPriorFourStandoffRegister':reg,'predictedMouthPixels':(A @ np.r_[point[:2],1]).tolist(),'originalRgbScanAlongActualNormal':scan,'selectedStrongestNeutralMetalToOutsideDrop':edge,'observedNormalDirectionEdgeOffsetMm':edgeOffset,'scope':'One-dimensional roof-edge validation along fixed source normal; no USB/TF point used for affinefit.0.15mm scan spacing, originalpixels. Does not establish depth/current-production/mating accuracy or tangential subpixel metrology.'},'allOriginalCadGeometryColoursRolesAndSourceTrueViewUnchanged':True,'noNewCaptures':True,'toolSha256':sha(Path(__file__).read_bytes()),'helpers':{f:sha(Path(__file__).with_name(f).read_bytes())for f in ['build-waveshare-models.py','add-waveshare-c3lcd147-tf-20261202.py']}}
  a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'pointMm':point.tolist(),'frontWidthMm':result['frontWidthMm'],'earAheadMm':result['actualAnalyticEarAheadMm'],'all15OutsideNormalClear':result['fullNativeInfiniteNormalClearSamples'],'independentPhotoEdgeNormalOffsetMm':edgeOffset}))
if __name__=='__main__':main()
