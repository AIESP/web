"""Read manufacturer GLB primitives in millimetres, preserving indices and rigid node hierarchy."""
import hashlib,json,struct
import numpy as np

def read_primitives(path,node_ids):
 raw=path.read_bytes();magic,version,total=struct.unpack_from('<4sII',raw);assert magic==b'glTF'and version==2 and total==len(raw);length,kind=struct.unpack_from('<II',raw,12);assert kind==0x4e4f534a;doc=json.loads(raw[20:20+length]);offset=20+length;size,kind=struct.unpack_from('<II',raw,offset);assert kind==0x004e4942;binary=raw[offset+8:offset+8+size];dtypes={5126:np.dtype('<f4'),5123:np.dtype('<u2'),5125:np.dtype('<u4'),5121:np.dtype('u1')};components={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4};rows=[];wanted=set(node_ids)
 def accessor(index):
  a=doc['accessors'][index];v=doc['bufferViews'][a['bufferView']];assert not a.get('sparse');dtype=dtypes[a['componentType']];n=components[a['type']];at=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',dtype.itemsize*n);return np.ndarray((a['count'],n),dtype=dtype,buffer=binary,offset=at,strides=(stride,dtype.itemsize)).copy()
 def visit(index,parent,ancestors):
  node=doc['nodes'][index];assert not any(k in node for k in ['translation','rotation','scale']);matrix=parent @ np.array(node.get('matrix',np.eye(4).reshape(-1,order='F').tolist())).reshape(4,4,order='F');ancestors=ancestors+[index]
  if index in wanted:
   assert'mesh'in node
   for primitiveIndex,p in enumerate(doc['meshes'][node['mesh']]['primitives']):
    assert p.get('mode',4)==4;positions=accessor(p['attributes']['POSITION']);normals=accessor(p['attributes']['NORMAL']);indices=accessor(p['indices']).reshape(-1);world=(np.c_[positions,np.ones(len(positions))] @ matrix.T)[:,:3]*1000;normalMatrix=np.linalg.inv(matrix[:3,:3]).T;normals=normals @ normalMatrix.T;normals/=np.linalg.norm(normals,axis=1)[:,None];vertices=np.c_[world[indices],normals[indices]];rows.append({'nodeIndex':index,'meshIndex':node['mesh'],'primitiveIndex':primitiveIndex,'sourceNodePath':ancestors,'sourceNodeNames':[doc['nodes'][i].get('name')for i in ancestors],'materialIndex':p.get('material'),'sourceMaterial':doc['materials'][p['material']],'sourcePositionsAccessorSha256':hashlib.sha256(positions.tobytes()).hexdigest(),'sourceIndicesAccessorSha256':hashlib.sha256(indices.tobytes()).hexdigest(),'sourceGlbSha256':hashlib.sha256(raw).hexdigest(),'sourceGltfMetersToMillimetres':1000,'rootMatrix':doc['nodes'][ancestors[0]].get('matrix'),'boundsMm':[world.min(0).tolist(),world.max(0).tolist()],'verticesMm':vertices})
  for child in node.get('children',[]):visit(child,matrix,ancestors)
 for root in doc['scenes'][doc.get('scene',0)]['nodes']:visit(root,np.eye(4),[])
 assert{r['nodeIndex']for r in rows}==wanted
 return doc,rows
