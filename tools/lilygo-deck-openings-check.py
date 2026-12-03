#!/usr/bin/env python3
"""Independent meshtriangle ray probes of actualholes and realsleeve backstops; no rayindex dependency."""
import argparse,gzip,hashlib,json
from pathlib import Path
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;d=r/'draft-payload/web/platform/assets/lilygo-t-deck';m=json.loads((d/'model.json').read_text());v=np.frombuffer(gzip.decompress((d/m['binary']).read_bytes()),'<f4').reshape(-1,6);triangles=[]
for p in m['parts']:
 z=v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount'],:3].reshape(-1,3,3).astype(float);triangles.append((p['name'],z))
def ray(origin,direction,maxdist=200,only=None):
 origin=np.array(origin);direction=np.array(direction);out=[]
 for name,t in triangles:
  if only is not None and name not in only:continue
  e1=t[:,1]-t[:,0];e2=t[:,2]-t[:,0];h=np.cross(direction,e2);det=np.einsum('ij,ij->i',e1,h);mask=abs(det)>1e-10;inv=np.divide(1,det,out=np.zeros_like(det),where=mask);s=origin-t[:,0];u=inv*np.einsum('ij,ij->i',s,h);q=np.cross(s,e1);w=inv*np.einsum('j,ij->i',direction,q);distance=inv*np.einsum('ij,ij->i',e2,q);ok=mask&(u>=-1e-8)&(w>=-1e-8)&(u+w<=1+1e-8)&(distance>=1e-5)&(distance<maxdist)
  if ok.any():
   j=np.where(ok)[0][np.argmin(distance[ok])];out.append({'part':name,'distanceMm':float(distance[j]),'pointMm':(origin+distance[j]*direction).tolist(),'triangle':int(j)})
 return sorted(out,key=lambda q:q['distanceMm'])
reg=json.loads((r/'source-photo-registration.json').read_text());off=np.array(reg['dxfToNative']['translationXYMm']);dxf=json.loads((r/'original-dxf-profiles.json').read_text());holes=[]
for circle in[q for q in dxf['sourceCircles']if q['radiusMm']<1.1]:
 c=np.array(circle['centreDxfMm'])+off
 for side in[-1,1]:
  origin=[*c,side*20];direction=[0,0,-side];hits=ray(origin,direction,maxdist=40);holes.append({'sourceCircleEntity':circle['entityIndex'],'radiusMm':circle['radiusMm'],'originMm':origin,'direction':direction,'allPhysicalHits':hits,'throughAllVisibleAssembly':not hits})
ports=[]
for id,origin,direction,allowed,minD,maxD in [('usb-upper',[-.109968,-50.963367,-1.4],[0,1,0],['back-usb-c-hollow-shell'],6.5,7.6),('usb-lower',[-.109968,-50.963367,-3.0],[0,1,0],['back-usb-c-hollow-shell'],6.5,7.6),('micro-sd',[33.276636,(21.569031+36.301036)/2,-1.5],[-1,0,0],['back-microsd-inner-black-stop','back-microsd-hollow-metal-shell'],13,15),('grove',[-33.235772,(27.632034+39.632035)/2,-3.2],[1,0,0],['back-grove-hollow-housing'],8,10)]:
 hits=ray(origin,direction);first=hits[0]if hits else None;valid=first is not None and first['part']in allowed and minD<first['distanceMm']<maxD;ports.append({'id':id,'originMm':origin,'direction':direction,'firstActualHit':first,'expectedBackstopPart':allowed,'acceptedDepthRangeMm':[minD,maxD],'trueOpenCavityBackstop':valid})
q=next(q for q in json.loads((r/'source-back-visible-assembly.json').read_text())['ghFamilyReferencePorts']if q['id']=='battery');origin=[q['centreX'],q['mouthY']-.2,-2.65];hits=ray(origin,[0,1,0]);first=hits[0]if hits else None;ports.append({'id':'battery-empty','originMm':origin,'direction':[0,1,0],'firstActualHit':first,'trueOpenCavityBackstop':first is not None and first['part']=='back-battery-gh-reference-housing'and 3.4<first['distanceMm']<3.8})
report={'modelSha256':hashlib.sha256((d/'model.json').read_bytes()).hexdigest(),'geometrySha256':hashlib.sha256((d/m['binary']).read_bytes()).hexdigest(),'all14BothSideHoleRays':holes,'fiveActualCavityBackstops':ports,'allHoleRaysThrough':all(q['throughAllVisibleAssembly']for q in holes),'allCavityRaysHitInteriorBackstops':all(q['trueOpenCavityBackstop']for q in ports),'sourceHoleRadiusAndCavityProfilesEstimatedNotManufacturingCertified':True};(r/'physical-opening-checks.json').write_text(json.dumps(report,indent=2)+'\n');print('Deck14bothsideholes',report['allHoleRaysThrough'],'fivebackstops',report['allCavityRaysHitInteriorBackstops']);assert report['allHoleRaysThrough']and report['allCavityRaysHitInteriorBackstops'],report
