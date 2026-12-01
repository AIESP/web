"""Generated-only sharp feature normals; never for manufacturer/native CAD."""
import math
import numpy as np,trimesh
from accessory_expansion_asset import Asset
class GeneratedSurfaceAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  assert basis!='manufacturer-cad' and not self.plan.get('nativeInstalled'),'Native geometry requires its original source normals/pose path'
  if isinstance(q,trimesh.Trimesh):mesh=q
  else:
   vertices,faces=q.val().tessellate(.035,.15);mesh=trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in vertices]),faces=np.array(faces),process=True)
  incident=[[]for _ in mesh.vertices];angles=trimesh.triangles.angles(mesh.triangles)
  for f,face in enumerate(mesh.faces):
   for corner,v in enumerate(face):incident[v].append((f,angles[f,corner]))
  normals=np.empty((len(mesh.faces),3,3));threshold=math.cos(math.radians(30))
  for f,face in enumerate(mesh.faces):
   for corner,v in enumerate(face):
    items=incident[v];ids=np.array([item[0]for item in items]);weight=np.array([item[1]for item in items]);keep=mesh.face_normals[ids]@mesh.face_normals[f]>=threshold;normal=(mesh.face_normals[ids[keep]]*weight[keep,None]).sum(axis=0);normals[f,corner]=normal/np.linalg.norm(normal)
  values=np.concatenate([mesh.vertices[mesh.faces],normals],axis=2).reshape(-1,6).astype('<f4');self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=mesh.bounds.tolist(),**extra));self.offset+=values.nbytes;return mesh,values
