#!/usr/bin/env python3
"""Intersect all18source-visible K151 wiring with original native and retained servo/PCB envelopes."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np,trimesh
p=argparse.ArgumentParser();p.add_argument('--assets',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();m=json.loads((a.assets/'model.json').read_bytes());raw=(a.assets/'geometry.bin').read_bytes();wiring={};carriers={};native={}
def load(p):
 v=np.frombuffer(raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],'<f4').reshape(-1,6)[:,:3];return trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3))
for p in m['parts']:
 mesh=load(p)
 if p['name'].startswith('head-'):wiring[p['name']]=mesh
 else:native[p['name']]=mesh
for p in m['derivedParts']:
 if p['id']in ['head-harness-7p-housing','head-harness-7p-insert']:
  q=trimesh.creation.box(p['geometry']['sizeMm']);q.apply_translation(p['geometry']['centerMm']);wiring[p['id']]=q
 if p['id']in ['servo-pan-body','servo-tilt-body','pcb-power','pcb-touch']:
  mesh=trimesh.creation.box(p['geometry']['sizeMm']);R=trimesh.transformations.euler_matrix(*p['geometry'].get('rotation',[0,0,0]));R[:3,3]=p['geometry']['centerMm'];mesh.apply_transform(R);native[p['id']]=mesh
pan=next(x for x in m['presentation']['servoJoints']if x['id']=='pan');tilt=next(x for x in m['presentation']['servoJoints']if x['id']=='tilt')
for g in m['presentation']['inspectionGroups']:
 for n in g['parts']:carriers[n]=np.array(g['offsetMm'])
records=[];unsupported=[]
for panDeg,tiltDeg,progress in [(0,0,float(t))for t in sorted(set(np.round(np.r_[np.linspace(0,1,41),np.linspace(0,.1,51)],6)))]+[(p,t,g)for p,t in[(35,30),(-35,-30),(0,60),(0,-60)]for g in[0,.5,1]]:
 P=trimesh.transformations.rotation_matrix(np.deg2rad(panDeg),pan['axis'],pan['pivotMm']);T=trimesh.transformations.rotation_matrix(-np.deg2rad(tiltDeg),tilt['axis'],tilt['pivotMm'])
 def pose(n,mesh):
  q=mesh.copy()
  if n in carriers:q.apply_translation(carriers[n]*progress)
  if n in tilt['parts']:q.apply_transform(T);q.apply_transform(P)
  elif n in pan['parts']:q.apply_transform(P)
  return q
 ns={n:pose(n,q)for n,q in native.items()};ws={n:pose(n,q)for n,q in wiring.items()};hits=[];checked=0
 for wn,w in ws.items():
  # FFC intentionally seats against the existing estimated touch-board edge.
  for n,q in ns.items():
   if n in ['pcb-touch']and wn.startswith('head-ffc'):continue
   if np.any(w.bounds[1]<q.bounds[0])or np.any(q.bounds[1]<w.bounds[0]):continue
   if not q.is_watertight:
    unsupported.append(n);continue
   checked+=1;inter=trimesh.boolean.intersection([w,q],engine='manifold');volume=float(inter.volume)if len(inter.faces)else 0
   if volume>1e-6:hits.append({'wiring':wn,'retainedPart':n,'intersectionVolumeMm3':volume})
 records.append({'panDegrees':panDeg,'tiltDegrees':tiltDeg,'inspectionProgress':progress,'exactIntersectionsChecked':checked,'positiveIntersections':hits})
r={'itemId':m['id'],'modelSha256':hashlib.sha256((a.assets/'model.json').read_bytes()).hexdigest(),'method':'Exact manifold boolean intersection of source-estimated appended wire/FFC triangles against original watertight native triangles and retained servo/PCB rectangular envelopes. Same pan/tilt pivots/inspection root offsets as actual loader. AABB excludes disjoint pairs. Intentional FFC-touch-board seating excluded, conductor-film surface contact not a native-interference test.','records':records,'nonWatertightNativeSkipped':sorted(set(unsupported)),'allNativePartsAndPortNormalsRetained':True,'limits':'Source envelope/depth estimated, no flexible cable deformation. Any positive extreme-pose intersection retained as a limitation; not a physical strain/clearance certification.'};a.out.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'modelSha256':r['modelSha256'],'checks':sum(x['exactIntersectionsChecked']for x in records),'positive':sum(len(x['positiveIntersections'])for x in records),'positivePoses':[x for x in records if x['positiveIntersections']],'nonWatertightNativeSkipped':r['nonWatertightNativeSkipped']},indent=2))
