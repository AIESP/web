from pathlib import Path
import json,gzip,hashlib,math
import numpy as np,trimesh
import argparse
p=argparse.ArgumentParser();p.add_argument('--assets',type=Path,required=True);p.add_argument('--asset-overlay',type=Path);p.add_argument('--browser-inputs',type=Path,required=True);p.add_argument('--output',type=Path,required=True);taskArgs=p.parse_args();C=taskArgs.assets;browser=json.loads(taskArgs.browser_inputs.read_text());rows=[]

def mesh(m,buf,name):
 p=next(x for x in m['parts'] if x['name']==name);v=np.frombuffer(buf,dtype='<f4',offset=p['byteOffset'],count=p['vertexCount']*6).reshape(-1,6)[:,:3];return trimesh.Trimesh(v,np.arange(len(v)).reshape(-1,3),process=True)
def qmatrix(q):return trimesh.transformations.quaternion_matrix([q[3],*q[:3]])
def projection(state,point):
 root=qmatrix(state['viewer']['orientation']);world=root @ np.array([*point,1]);cam=qmatrix(state['camera']['quaternion']);cam[:3,3]=state['camera']['position'];proj=np.array(state['camera']['projection']).reshape(4,4,order='F');clip=proj @ np.linalg.inv(cam) @ world;ndc=clip[:3]/clip[3];return np.array([(ndc[0]+1)*550,(1-ndc[1])*450]),ndc
for p in browser['products']:
 id=p['id'];folder=taskArgs.asset_overlay/id if taskArgs.asset_overlay and (taskArgs.asset_overlay/id/'model.json').is_file() else C/id;assert hashlib.sha256((folder/'model.json').read_bytes()).hexdigest()==p['modelResponse']['sha256'];m=json.loads((folder/'model.json').read_text());raw=(folder/m['binary']).read_bytes();raw=gzip.decompress(raw) if m.get('binaryCompression')=='gzip' else raw;s=m['presentation']['screen'];sx,sy=s['sizeMm'];cx,cy,cz=s['positionMm'];front=mesh(m,raw,'front-glass-frame' if id.endswith('154') else 'front-cover');sample=[];offsetSamples=[];notes=[]
 if id.startswith('metalio'):
  for fx in np.linspace(-1,1,5):
   for fy in np.linspace(-1,1,5):
    x=cx+fx*(sx/2-.02);y=cy+fy*(sy/2-.02);hits=front.ray.intersects_location([[x,y,50]],[[0,0,-1]])[0];assert len(hits);z=float(hits[:,2].max());sample.append({'xyMm':[x,y],'localFrontZMm':z,'aaZMm':cz,'offsetMm':cz-z});offsetSamples.append(([x,y,cz],[x,y,z]))
  coverage={'method':'25 independent rays to retained native continuous cover under the AA rectangle, including four edges/corners','covered':25,'samples':25};offsets=[x['offsetMm'] for x in sample];notes.append('Continuous native front cover with a renderer AA overlay; no separate physical glass cavity is claimed.')
 else:
  middle=float(front.bounds[:,2].mean());edges=[]
  for direction in [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]]:
   loc=front.ray.intersects_location([[cx,cy,middle]],[direction])[0];loc=[q for q in loc if np.dot(q-[cx,cy,middle],direction)>0];point=min(loc,key=lambda q:np.linalg.norm(q-[cx,cy,middle]));outside=point[:2]+np.array(direction[:2])*.02;z=float(front.ray.intersects_location([[*outside,50]],[[0,0,-1]])[0][:,2].max());edges.append(point.tolist());sample.append({'xyMm':outside.tolist(),'localFrontZMm':z,'aaZMm':cz,'offsetMm':cz-z});offsetSamples.append(([*point[:2],cz],[*point[:2],z]))
  b=next(x['geometry'] for x in m['derivedParts'] if x['id']=='display-backing');underlap=[b['centerMm'][0]+b['sizeMm'][0]/2-edges[0][0],edges[1][0]-(b['centerMm'][0]-b['sizeMm'][0]/2),b['centerMm'][1]+b['sizeMm'][1]/2-edges[2][1],edges[3][1]-(b['centerMm'][1]-b['sizeMm'][1]/2)];assert min(underlap)>.19;coverage={'method':'Actual local aperture four-axis edge rays; backing extends beyond aperture bounds on all four sides and moves with front/AA','apertureEdgesMm':edges,'backingUnderlapMm':underlap,'backingTopBelowAaMm':cz-b['centerMm'][2]-b['sizeMm'][2]/2};offsets=[x['offsetMm'] for x in sample];notes.append('Rounded aperture corners intentionally mask rectangular panel corners. The side-view dark underlay is finite source-supported appearance, not a verified physical LCD assembly.')
 pixel=[]
 for state in p['states']:
  if state['name'] not in ['pattern-front','oblique','left-grazing','right-grazing','top-grazing','bottom-grazing','AA-near-oblique']:continue
  gaps=[]
  for aa,frontPoint in offsetSamples:
   a,n=projection(state,aa);b,k=projection(state,frontPoint)
   if max(abs(n[0]),abs(n[1]),abs(k[0]),abs(k[1]))<=1:gaps.append(float(np.linalg.norm(a-b)))
  pixel.append({'view':state['name'],'visibleComparedSamples':len(gaps),'maxProjectedLocalAaToCoverOffsetPx':max(gaps) if gaps else None})
 rows.append({'id':id,'modelSha256':hashlib.sha256((folder/'model.json').read_bytes()).hexdigest(),'aaSizeMm':[sx,sy],'aaCenterMm':[cx,cy,cz],'localSurfaceSamples':sample,'localAaToCoverOffsetRangeMm':[min(offsets),max(offsets)],'coverage':coverage,'projectedOffsetSamples':pixel,'maxProjectedVisibleOffsetPx':max(x['maxProjectedLocalAaToCoverOffsetPx'] or 0 for x in pixel),'notes':notes,'physicalStackVerified':False})
taskArgs.output.write_text(json.dumps({'method':'Independent current stored mesh local-surface rays and actual captured production camera projection;1100x900 viewport. Rendering offsets measured separately from physical stack.','items':rows},indent=2)+'\n');print(json.dumps([{'id':r['id'],'rangeMm':r['localAaToCoverOffsetRangeMm'],'maxPx':r['maxProjectedVisibleOffsetPx']} for r in rows]))
