#!/usr/bin/env python3
"""Independent numeric review of the four retained models and final payloads."""
import argparse,gzip,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
p=argparse.ArgumentParser();p.add_argument('--baseline',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);a=p.parse_args()
s=importlib.util.spec_from_file_location('repair',Path(__file__).with_name('repair-cloudzao-followup-20261202.py'));r=importlib.util.module_from_spec(s);s.loader.exec_module(r)
ids=['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154','cloudzao-claw4'];reports=[]
for pid in ids:
 olddir=a.baseline/pid;newdir=a.evidence/'payload/web/platform/assets'/pid;old=json.load(open(olddir/'model.json'));path=newdir/'model.json';path=path if path.exists() else olddir/'model.json';m=json.load(open(path));binary=newdir/m['binary'];binary=binary if binary.exists() else olddir/m['binary'];raw=binary.read_bytes();raw=gzip.decompress(raw) if m.get('binaryCompression')=='gzip' else raw
 oldraw,oldmeshes=r.meshes(olddir,old);known={};parts=[];preserved=[]
 for part in m['parts']:
  data=raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24];v=np.frombuffer(data,dtype='<f4').reshape(-1,6);assert np.isfinite(v).all();error=float(np.abs(np.array([v[:,:3].min(0),v[:,:3].max(0)])-part['boundsMm']).max());assert error<1e-5
  prior=next((q for q in old['parts'] if q['name']==part['name']),None)
  same=prior is not None and data==oldraw[prior['byteOffset']:prior['byteOffset']+prior['vertexCount']*24]
  if same:preserved.append(part['name'])
  mesh=r.trimesh.Trimesh(v[:,:3],np.arange(len(v)).reshape(-1,3),process=True);known[part['name']]=mesh
  parts.append({'name':part['name'],'finite':True,'boundsResidualMm':error,'trianglesUnchanged':same,'closedSolid':bool(mesh.is_watertight),'connectedComponents':len(mesh.split(only_watertight=False))})
 if pid.startswith('metalio'):assert len(preserved)==len(old['parts'])
 pcb=next(q for q in m['derivedParts'] if q['id']=='pcb-main');collisions=r.collision_records(r.pcb_mesh(pcb['geometry']),known);assert not collisions
 screen=m['presentation']['screen'];sx,sy=screen['sizeMm'];x,y,z=screen['positionMm'];front=known['front-glass-frame' if pid.endswith('154') else 'front-cover'];frontmin,frontmax=front.bounds[:,2];samples=[]
 for dx,dy in [(0,0),(-sx/2+.02,0),(sx/2-.02,0),(0,-sy/2+.02),(0,sy/2-.02)]:
  loc,idx,tri=front.ray.intersects_location([[x+dx,y+dy,50]],[[0,0,-1]])
  top=max(loc[:,2]) if len(loc) else None;samples.append({'xyMm':[x+dx,y+dy],'localCoverFrontMm':float(top) if top is not None else None,'displayOffsetMm':float(z-top) if top is not None else None})
 optical={'displaySizeMm':screen['sizeMm'],'displayPositionMm':screen['positionMm'],'frontBoundsZMm':[float(frontmin),float(frontmax)],'centerAndFourInsideEdges':samples,'physicalStackVerified':False}
 if not pid.startswith('metalio'):
  mid=(frontmin+frontmax)/2;edges=[]
  for direction in [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]]:
   loc,idx,tri=front.ray.intersects_location([[x,y,mid]],[direction]);valid=[q for q in loc if np.dot(q-[x,y,mid],direction)>0];edges.append(min(valid,key=lambda q:np.linalg.norm(q-[x,y,mid])).tolist())
  back=next(q['geometry'] for q in m['derivedParts'] if q['id']=='display-backing');underlaps=[float(back['centerMm'][0]+back['sizeMm'][0]/2-edges[0][0]),float(edges[1][0]-(back['centerMm'][0]-back['sizeMm'][0]/2)),float(back['centerMm'][1]+back['sizeMm'][1]/2-edges[2][1]),float(edges[3][1]-(back['centerMm'][1]-back['sizeMm'][1]/2))];assert min(underlaps)>.1999
  optical.update(apertureAxisEdgesMm=edges,backingUnderlapMm=underlaps,displayBehindCoverFrontMm=float(frontmax-z),backingTopBelowDisplayMm=float(z-(back['centerMm'][2]+back['sizeMm'][2]/2)))
 else:optical['representation']='continuous source glass/cover solid, display optical viewport rendered in front; no measured EPD layer or separate aperture claim'
 if 'sourceTransform' in m:
  mat=np.array(m['sourceTransform']['matrixRows']);assert np.allclose(mat[:3,:3].T@mat[:3,:3],np.eye(3));assert np.isclose(np.linalg.det(mat[:3,:3]),1)
 report={'productId':pid,'baseModelSha256':r.sha(olddir/'model.json'),'finalModelSha256':r.sha(path),'geometrySha256':r.sha(binary),'parts':parts,'preservedTriangleParts':preserved,'unknownBoardIntersections':collisions,'optics':optical,'assemblyEvidence':'INK CAD parts occupy a common shell-sized envelope with opposed front/rear closures and side/tray parts at shell cutouts; consistent with assembled exterior, no individual CAD component repositioned' if pid.startswith('metalio') else 'photo-derived exterior only; internal assembly/supports unknown','fullPhysicalAssemblyVerified':False}
 reports.append(report)
r.write(a.evidence/'numeric-checks.json',{'items':reports,'allCoordinatesFinite':True,'unknownBoardKnownClosedSolidIntersections':0,'brandComplete':False})
print(json.dumps({'products':len(reports),'numericPass':True,'fullPhysicalAssemblyVerified':False}))
