"""Extract actual boundary loops of a flat native CAD face, in millimetres."""
import collections
import numpy as np
def face_loops(v,z,decimals=5):
 triangles=v[:,:3].reshape(-1,3,3);triangles=triangles[np.max(abs(triangles[:,:,2]-z),axis=1)<1e-5];counts=collections.Counter()
 for tri in triangles:
  for i in range(3):counts[tuple(sorted([tuple(np.round(tri[i,:2].astype(float),decimals)),tuple(np.round(tri[(i+1)%3,:2].astype(float),decimals))]))]+=1
 adjacency=collections.defaultdict(set)
 for(a,b),count in counts.items():
  if count==1:adjacency[a].add(b);adjacency[b].add(a)
 assert all(len(neighbors)==2 for neighbors in adjacency.values());todo=set(adjacency);loops=[]
 while todo:
  start=todo.pop();q=[start];points=[]
  while q:
   point=q.pop();points.append(point)
   for nxt in adjacency[point]&todo:todo.remove(nxt);q.append(nxt)
  a=np.array(points);lo=a.min(axis=0);hi=a.max(axis=0);loops.append({'vertices':len(a),'pointsMm':sorted(points),'boundsMm':[lo.tolist(),hi.tolist()],'sizeMm':(hi-lo).tolist(),'centerMm':((lo+hi)/2).tolist()})
 return loops,len(triangles)
