#!/usr/bin/env python3
"""Verify final payload against retained source CAD/photograph observations."""
import argparse,array,gzip,hashlib,json,math
from pathlib import Path
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();base=a.source_root/'web/platform/assets/waveshare-esp32-s3-lcd-1-28';out=a.evidence/'payload/web/platform/assets/waveshare-esp32-s3-lcd-1-28';m=json.loads((out/'model.json').read_text());old=json.loads((base/'model.json').read_text());assert m['parts']==old['parts'];assert m['derivedParts']==old['derivedParts'];assert m['binary']==old['binary']
 artifact=[]
 for name,expected in m['artifacts'].items():
  path=out/name if (out/name).exists() else base/name;actual=sha(path);assert expected==actual,name;artifact.append({'file':name,'sha256':actual,'passed':True})
 values=array.array('f');values.frombytes(gzip.decompress((base/m['binary']).read_bytes()));assert all(math.isfinite(v) for v in values)
 parts={p['name']:p for p in m['parts']}
 def top(x,y):
  p=parts['lcd-stack'];tri=values[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6];zs=[]
  for k in range(0,len(tri),18):
   x0,y0,z0=tri[k:k+3];x1,y1,z1=tri[k+6:k+9];x2,y2,z2=tri[k+12:k+15];den=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
   if abs(den)<1e-12:continue
   u=((y1-y2)*(x-x2)+(x2-x1)*(y-y2))/den;v=((y2-y0)*(x-x2)+(x0-x2)*(y-y2))/den
   if min(u,v,1-u-v)>=-1e-7:zs.append(u*z0+v*z1+(1-u-v)*z2)
  return max(zs) if zs else None
 screen=[]
 for i in range(64):
  angle=2*math.pi*i/64;x=16.15*math.cos(angle);y=16.15*math.sin(angle);z=top(x,y);assert z is not None and abs(z+.05)<1e-6;screen.append({'angleDegrees':i*360/64,'sampleMm':[x,y,z],'newFramebufferAboveSourceMm':m['presentation']['screen']['positionMm'][2]-z})
 assert m['presentation']['screen']['sizeMm']==[32.4,32.4];assert abs(m['presentation']['screen']['positionMm'][2]+.042)<1e-9
 # Independent hand-picked photo mouth/face centers, oriented rear photograph.
 # They are not generated from the model. 1mm uncertainty was declared in the
 # retained photo registration, so this is photograph agreement, not fit.
 photo={'usb-c':[809,184],'gpio-h1':[515,631],'gpio-h2':[1093,632],'battery':[650,485]};ports=[]
 for anchor in m['connectorAnchors']:
  p=parts[anchor['parentPart']];x,y,z=anchor['positionMm'];n=anchor['normal'];t=anchor['tangent'];assert abs(sum(v*v for v in n)-1)<1e-6;assert abs(sum(v*v for v in t)-1)<1e-6;assert abs(sum(u*v for u,v in zip(n,t)))<1e-6
  assert all(p['boundsMm'][0][i]-.05<=anchor['positionMm'][i]<=p['boundsMm'][1][i]+.05 for i in range(3));assert anchor['allowConnections'] is False
  pixel=[809+21.15068493150685*x,633.5+21.139240506329113*y];delta=[pixel[i]-photo[anchor['id']][i] for i in range(2)];residual=math.hypot(*delta)/21.145;assert residual<=1,anchor['id'];ports.append({'id':anchor['id'],'parentPart':p['name'],'mouthMm':anchor['positionMm'],'normal':n,'tangent':t,'photoTargetPx':photo[anchor['id']],'projectedPx':pixel,'photoResidualMm':residual,'photoUncertaintyMm':1.0,'status':'source-bound-mouth-proxy-not-mating-certification'})
 result={'productId':m['id'],'modelSha256':sha(out/'model.json'),'modelPlanSha256':sha(out/'model-plan.json'),'geometrySha256':sha(base/m['binary']),'finiteVertexNormalScalars':len(values),'unchangedNativeGeometry':True,'artifactHashes':artifact,'ports':ports,'screen':{'sourceActivePlaneZMm':-.05,'sourceRimZMm':0,'framebufferZMm':-.042,'diameterMm':32.4,'sampleRadiusMm':16.15,'sampleCount':64,'sourceMeshFacetingAllowanceMm':.05,'cardinalAndAngularCoverage':screen,'enclosure':'not-applicable-bare-SKU','nativeOpticsAndLiveImageShareInspectionGroup':set(['lcd-stack','live-display']).issubset(set(m['presentation']['inspectionGroups'][0]['parts']))},'notVerified':['exact mating aperture/depth/fit','pin1 and local pin sequence','optical bonding or manufacturer tolerance','guest firmware','physical hardware']}
 (a.evidence/'lcd128-numeric-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'finiteScalars':len(values),'artifactHashes':len(artifact),'ports':len(ports),'maxPhotoResidualMm':max(p['photoResidualMm'] for p in ports),'screenSamples':len(screen)},indent=2))
if __name__=='__main__':main()
