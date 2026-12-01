#!/usr/bin/env python3
"""Validate retained native bytes and the bounded rear-cover repair."""
import argparse,gzip,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--frozen-evidence',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();id='waveshare-esp32-c6-touch-amoled-1-43-b';base=a.source_root/'web/platform/assets'/id;out=a.evidence/'payload/web/platform/assets'/id;frozen=a.frozen_evidence/'payload/web/platform/assets'/id;old=json.loads((frozen/'model.json').read_text());m=json.loads((out/'model.json').read_text());raw=gzip.decompress((out/m['binary']).read_bytes());original=gzip.decompress((base/old['binary']).read_bytes());assert raw[:len(original)]==original;assert m['parts'][:len(old['parts'])]==old['parts'];assert m['presentation']['screen']==old['presentation']['screen'];assert m['presentation']['inspectionGroups'][0]==old['presentation']['inspectionGroups'][0];assert m['derivedParts'][0]==old['derivedParts'][0];data=np.frombuffer(raw,dtype='<f4');assert np.isfinite(data).all();parts={p['name']:p for p in m['parts']};helper=Path(__file__).with_name('rebuild-waveshare-lcd128b-case-20261201.py');spec=importlib.util.spec_from_file_location('h',helper);h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
 def mesh(name):
  p=parts[name];v=data[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6].reshape(-1,6);obj=h.tm.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=True);obj.merge_vertices();return obj
 rear=mesh('case-rear-closed');assert rear.is_volume;intersections=[];sections=[]
 helper_slice=Path(__file__).with_name('correct-waveshare-usb-mouth-slice-20261201.py');ss=importlib.util.spec_from_file_location('sl',helper_slice);sl=importlib.util.module_from_spec(ss);ss.loader.exec_module(sl)
 for anchor in m['connectorAnchors']:
  p=parts[anchor['parentPart']];v=data[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6].reshape(-1,6);x,y,z=anchor['positionMm'];inside=z+.02
  cross_x=sl.z_crossings(v[:,[1,2,0,4,5,3]],y,inside);cross_y=sl.z_crossings(v[:,[0,2,1,3,5,4]],x,inside)
  sections.append({'id':anchor['id'],'sourcePart':anchor['parentPart'],'inwardSliceZmm':inside,'offsetFromSourceHousingFaceMm':.02,'xCrossingsAtCenterYmm':cross_x,'yCrossingsAtCenterXmm':cross_y,'interpretation':'Gang housing-face reference only: section solids/keys and individual cavities are not one certified center opening. No contact mating or full insertion fit claim.'})
 for name in ['header-left','header-right','battery-connector','speaker-connector']+[f'case-rear-screw-{i}'for i in range(1,5)]:
  obj=mesh(name)
  if obj.is_volume:
   result=h.tm.boolean.intersection([rear,obj],engine='manifold')
   # Coplanar contact faces have zero solid volume and undefined mass centroid.
   # Use the signed tetrahedron sum directly rather than querying mass properties.
   triangles=np.empty((0,3,3)) if result is None else result.triangles
   vol=abs(float(np.einsum('ij,ij->i',triangles[:,0],np.cross(triangles[:,1],triangles[:,2])).sum()/6))
   assert np.isfinite(vol) and vol<1e-5,name;intersections.append({'part':name,'closedVolume':True,'rearIntersectionMm3':vol,'intersectionFaces':len(triangles),'volumeMethod':'absolute signed tetrahedron sum; coplanar contact is not penetration'})
  else:intersections.append({'part':name,'closedVolume':False,'rearIntersectionMm3':None,'scope':'No solid-volume claim for an open source mesh.'})
 artifacts=[]
 for f,digest in m['artifacts'].items():p=out/f if(out/f).exists()else base/f;assert sha(p)==digest;artifacts.append({'file':f,'sha256':digest})
 for anchor in m['connectorAnchors']:
  p=parts[anchor['parentPart']];assert all(p['boundsMm'][0][i]-1e-5<=anchor['positionMm'][i]<=p['boundsMm'][1][i]+1e-5 for i in range(3));assert anchor['normal']==[0,0,-1]and anchor['allowConnections']is False
 result={'modelSha256':sha(out/'model.json'),'planSha256':sha(out/'model-plan.json'),'geometrySha256':sha(out/m['binary']),'nativePrefixBytes':len(original),'nativePrefixSha256':hashlib.sha256(original).hexdigest(),'unchangedNativeParts':len(old['parts']),'finiteVertexNormalScalars':len(data),'artifactHashes':artifacts,'rearIntersectionChecks':intersections,'sourceInwardSections':sections,'nativeOpticalPresentationAndGroupUnchanged':True,'originalFrontRimUnchanged':True,'catalogNewPorts':4,'physicalMatingRegistryEnrolled':False,'wholeCaseCollisionCertified':False,'remainingSidewallIoProblem':'Actual browser additionally probes unchanged blockedUSB axis; no sidewall fit acceptance is claimed.'};(a.evidence/'numeric-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'nativePrefixBytes':len(original),'finiteScalars':len(data),'artifactHashes':len(artifacts),'rearChecks':intersections},indent=2))
if __name__=='__main__':main()
