#!/usr/bin/env python3
"""Match retained native binary ranges against global raw STL triangles, read-only."""
import argparse,gzip,hashlib,json,pathlib,struct
import numpy as np
from scipy.spatial import cKDTree
R=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest()
for id,expected in [('m5stack-gps-u032-v11',3580),('m5stack-unit-dlight-u136',3216)]:
 A=R/'web/platform/assets'/id;mb=(A/'model.json').read_bytes();m=json.loads(mb);source=(A/'source.stl').read_bytes();count=struct.unpack_from('<I',source,80)[0];assert len(source)==84+50*count
 raw=np.frombuffer(source,dtype=np.dtype([('n','<f4',(3,)),('v','<f4',(3,3)),('a','<u2')]),count=count,offset=84)['v'].astype(float);M=np.asarray(m['sourceTransform']['matrixRows']);assert m['sourceTransform']['scale']==1;assert np.allclose(M[:3,:3].T@M[:3,:3],np.eye(3))and np.isclose(np.linalg.det(M[:3,:3]),1)
 world=raw@M[:3,:3].T+M[:3,3];centroids=world.mean(1);tree=cKDTree(centroids);binary=(A/'geometry.bin').read_bytes();rows=[];mappings=[];tolerance=5e-5
 for part in m['parts']:
  if not isinstance(part.get('sourceComponent'),int):continue
  data=np.frombuffer(binary,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,3,6).astype(float);tri=data[:,:,:3];dist,near=tree.query(tri.mean(1),k=12);assert np.all(dist[:,0]<tolerance);mapping=[];maximum=0.;minimumDot=1.
  for i,buf in enumerate(tri):
   best=None
   for faceIndex in near[i]:
    if np.linalg.norm(centroids[faceIndex]-buf.mean(0))>tolerance:continue
    for permutation in [(0,1,2),(1,2,0),(2,0,1)]:
     error=float(np.abs(world[faceIndex,list(permutation)]-buf).max())
     if best is None or error<best[0]:best=(error,int(faceIndex),permutation)
   assert best and best[0]<tolerance,(id,part['name'],i,best)
   error,index,permutation=best;cross=np.cross(world[index,1]-world[index,0],world[index,2]-world[index,0]);stored=data[i,:,3:].mean(0);dot=float(np.dot(cross/np.linalg.norm(cross),stored)/np.linalg.norm(stored));assert dot>0;assert np.allclose(np.linalg.norm(data[i,:,3:],axis=1),1,atol=1e-5);maximum=max(maximum,error);minimumDot=min(minimumDot,dot);mapping.append([index,list(permutation)])
  rows.append(dict(part=part['name'],triangles=len(tri),maximumSourceToBufferErrorMm=maximum,minimumSourceFaceToMeanSmoothNormalDot=minimumDot));mappings.append(dict(part=part['name'],rows=mapping))
 assert sum(x['triangles']for x in rows)==expected
 packed=gzip.compress(json.dumps(dict(id=id,sourceSha256=sha(source),geometrySha256=sha(binary),matrixRows=M.tolist(),mappingColumns=['globalRawStlFaceIndex','cyclicSourceCornerPermutation'],parts=mappings),separators=(',',':')).encode(),mtime=0);mappingFile=id+'-native-map.json.gz';(a.output/mappingFile).write_bytes(packed)
 report=dict(id=id,modelSha256=sha(mb),sourceSha256=sha(source),geometrySha256=sha(binary),sourceRawStlTriangles=count,nativeTrianglesMatched=expected,rows=rows,mappingFile=mappingFile,mappingSha256=sha(packed),method='Read global50byte binarySTL facet order. Retained rigid transform and unchanged native f32buffer positions match cyclic source corners; source winding/mean smooth-normal hemisphere and unit normals checked. Translated printing duplicates omitted by original component selection. No native/input geometry rewritten.',sourceToExportToleranceMm=tolerance)
 (a.output/(id+'-native-check.json')).write_text(json.dumps(report,indent=2)+'\n');print(id,expected,'unchanged native facets independently matched')
