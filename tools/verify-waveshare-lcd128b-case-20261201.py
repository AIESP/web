#!/usr/bin/env python3
"""Check actual appended case geometry against source dimensions/native solids."""
import argparse,gzip,hashlib,json,math
from pathlib import Path
import numpy as np
import trimesh as tm
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();id='waveshare-esp32-s3-lcd-1-28-b';base=a.source_root/'web/platform/assets'/id;out=a.evidence/'payload/web/platform/assets'/id;evidence=a.evidence/'lcd128b';m=json.loads((out/'model.json').read_text());old=json.loads((base/'model.json').read_text());raw=gzip.decompress((out/m['binary']).read_bytes());original=gzip.decompress((base/old['binary']).read_bytes());assert raw[:len(original)]==original
 values=np.frombuffer(raw,dtype='<f4');assert np.isfinite(values).all();parts={p['name']:p for p in m['parts']}
 def mesh(name):
  p=parts[name];v=values[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6].reshape(-1,6)[:,:3];return tm.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3),process=True)
 shell=mesh('case-shell');cover=mesh('rear-cover');assert shell.is_volume and cover.is_volume
 assert abs(tm.boolean.intersection([shell,cover],engine='manifold').volume)<1e-6
 dimension_residuals={}
 for axis,target in enumerate([48,48,11.5]):
  measured=float(shell.extents[axis]);assert abs(measured-target)<1e-5;dimension_residuals[['width','height','depth'][axis]]={'sourceMm':target,'meshMm':measured,'residualMm':measured-target}
 collision=[]
 for p in old['parts']:
  native=mesh(p['name']);record={'nativePart':p['name'],'watertight':bool(native.is_watertight),'volumeSolid':bool(native.is_volume)}
  if native.is_volume:
   intersection=tm.boolean.intersection([shell,native],engine='manifold');volume=float(abs(intersection.volume));record['shellIntersectionVolumeMm3']=volume;assert volume<1e-6,(p['name'],volume)
  else:record['status']='native-material-group-not-closed-volume-no-solid-collision-claim'
  collision.append(record)
 hashes=[]
 for name,expected in m['artifacts'].items():
  p=out/name if (out/name).exists() else base/name;assert sha(p)==expected,name;hashes.append({'file':name,'sha256':expected})
 result={'id':id,'modelSha256':sha(out/'model.json'),'geometrySha256':sha(out/m['binary']),'finiteVertexNormalScalars':len(values),'nativeGeometryPrefixByteIdentical':True,'nativePrefixBytes':len(original),'nativePrefixSha256':hashlib.sha256(original).hexdigest(),'exteriorDimensionChecks':dimension_residuals,'solidCollisionChecks':collision,'sourceApertureDiameterMm':33,'activeDisplayDiameterMm':32.4,'sourceRimPlaneMm':0,'imagePlaneMm':-.042,'caseFrontPlaneMm':.5,'estimatedRecessMm':.542,'radialOpeningBorderMm':.3,'artifactHashes':hashes,'scope':'Exterior dimensions from independent manufacturer drawing. Case internals/reliefs remain inferred; collision clearance does not certify manufacturer geometry or physical mating.'}
 (evidence/'numeric-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'finiteScalars':len(values),'nativeParts':len(collision),'solidCollisionChecked':sum(x['volumeSolid'] for x in collision),'maxIntersectionMm3':max(x.get('shellIntersectionVolumeMm3',0) for x in collision),'artifactHashes':len(hashes)},indent=2))
if __name__=='__main__':main()
