#!/usr/bin/env python3
"""Repair only demonstrable envelope conflicts; retain all source triangles.

Requires numpy, trimesh, manifold3d, networkx, shapely and rtree. Baseline is an
explicit read-only copy, never the mutable central material tree.
"""
import argparse, copy, gzip, hashlib, json, math
from pathlib import Path
import numpy as np
import trimesh
from shapely.geometry import box, Polygon

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):
 p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def meshes(folder,m):
 raw=(folder/m['binary']).read_bytes()
 if m.get('binaryCompression')=='gzip': raw=gzip.decompress(raw)
 result={}
 for p in m['parts']:
  a=np.frombuffer(raw,dtype='<f4',offset=p['byteOffset'],count=p['vertexCount']*6).reshape(-1,6)[:,:3]
  result[p['name']]=trimesh.Trimesh(a,np.arange(len(a)).reshape(-1,3),process=True)
 return raw,result
def pcb_mesh(g):
 if g.get('shape')=='polygon':
  # Extrude a deliberately conservative UNKNOWN envelope, not a claimed PCB.
  from shapely.ops import triangulate
  poly=Polygon(g['outlineMm'],g.get('holesMm',[]));verts=[];faces=[];half=g['sizeMm'][2]/2
  for tri in triangulate(poly):
   if not poly.covers(tri): continue
   pts=list(tri.exterior.coords)[:3];at=len(verts)
   verts.extend([[x,y,z] for z in [-half,half] for x,y in pts])
   faces.extend([[at,at+2,at+1],[at+3,at+4,at+5]])
  for ring in [poly.exterior,*poly.interiors]:
   coords=list(ring.coords)
   for a,b in zip(coords,coords[1:]):
    at=len(verts);verts.extend([[*a,-half],[*b,-half],[*a,half],[*b,half]])
    faces.extend([[at,at+1,at+3],[at,at+3,at+2]])
  out=trimesh.Trimesh(verts,faces,process=True);out.fix_normals()
 else:out=trimesh.creation.box(g['sizeMm'])
 out.apply_translation(g['centerMm']);return out
def collision_records(pcb,known):
 records=[]
 for name,mesh in known.items():
  # Preserve nonmanifold factory geometry as such; don't silently repair it.
  if not mesh.is_watertight: continue
  common=trimesh.boolean.intersection([pcb,mesh],engine='manifold')
  if common is not None and common.volume>1e-6:
   records.extend({'part':name,'volumeMm3':float(c.volume),'boundsMm':c.bounds.tolist()} for c in common.split() if c.volume>1e-6)
 return records
def repair_claw4(folder,out):
 m=json.load(open(folder/'model.json'));old=copy.deepcopy(m);raw,known=meshes(folder,m);changed={};holes=[]
 source=['claw4-manual-01-20261201'];tray=[-25.7,-40,3.1]
 def cyl(x,z,r=.42):
  cut=trimesh.creation.cylinder(radius=r,height=4,sections=40)
  cut.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]));cut.apply_translation([x,-39.25,z]);return cut
 for row in [-1,1]:
  for col in range(7):holes.append({'id':f'speaker-hole-{row}-{col}','centerMm':[14.8+col*2.4,-40,row*.72],'radiusMm':.42,'purpose':'speaker grille from official illustration; size and pitch estimated'})
 for x in [-10.3,10.3]:holes.append({'id':f'unlabeled-bottom-hole-{x}','centerMm':[x,-40,0],'radiusMm':.4,'purpose':'unlabeled aperture visible in official illustration; not identified as BOOT/microphone/screw'})
 traycut=trimesh.creation.box([15.7,4,2.6]);traycut.apply_translation(tray)
 caps=[cyl(tray[0]+dx,tray[2],1.3) for dx in [-7.85,7.85]]
 traycut=trimesh.boolean.union([traycut,*caps],engine='manifold')
 for name in ['shell-bottom-left','shell-bottom-right']:
  cutters=[cyl(h['centerMm'][0],h['centerMm'][2],h['radiusMm']) for h in holes if (h['centerMm'][0]<0)==(name=='shell-bottom-left')]
  if name=='shell-bottom-left':cutters.append(traycut)
  mesh=trimesh.boolean.difference([known[name],*cutters],engine='manifold');assert mesh.is_watertight and mesh.volume>0;changed[name]=mesh
 # Delete the old single dark speaker rectangle, whose solid shape falsely
 # replaced fourteen separate openings in the exact-SKU official illustration.
 blobs=[];parts=[]
 for p in m['parts']:
  if p['name']=='speaker-grille-recess':continue
  q=copy.deepcopy(p)
  if p['name'] in changed:
   mesh=changed[p['name']];a=np.concatenate([mesh.vertices[mesh.faces],np.repeat(mesh.face_normals[:,None,:],3,axis=1)],axis=2).reshape(-1,6).astype('<f4');data=a.tobytes();q.update(vertexCount=len(a),boundsMm=[a[:,:3].min(0).tolist(),a[:,:3].max(0).tolist()],sourceIds=source,basis='official exact-SKU illustration; 14 speaker openings, 2 unlabeled apertures and tray clearance reconstructed at estimated dimensions')
  else:data=raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24]
  q['byteOffset']=sum(map(len,blobs));parts.append(q);blobs.append(data)
 m['parts']=parts;binary=gzip.compress(b''.join(blobs),mtime=0);targetdir=out/'payload/web/platform/assets/cloudzao-claw4';targetdir.mkdir(parents=True,exist_ok=True);(targetdir/m['binary']).write_bytes(binary);m['artifacts'][m['binary']]=hashlib.sha256(binary).hexdigest()
 def capsule(w,h):
  r=h/2;s=w/2-r
  return [[float(x+r*math.cos(a)),float(r*math.sin(a))] for x,angles in [(s,np.linspace(-math.pi/2,math.pi/2,21)),(-s,np.linspace(math.pi/2,3*math.pi/2,21))] for a in angles]
 face=next(p for p in m['derivedParts'] if p['id']=='sim-tf-tray-face');seam=next(p for p in m['derivedParts'] if p['id']=='sim-tf-tray-seam')
 for p,w,h,t in [(face,17.65,2,.10),(seam,18,2.35,.08)]:
  p['kind']='plate';p['geometry']={'outlineMm':capsule(w,h),'holesMm':[capsule(17.65,2)] if p is seam else [[[7.7+.43*math.cos(a),.43*math.sin(a)] for a in np.linspace(0,math.tau,40,endpoint=False)]],'depthMm':t,'centerMm':[-25.7,-40.035 if p is face else -40.015,3.1],'rotation':[math.pi/2,0,0]};p['notes']='Exact-SKU manual shows rounded tray outline and eject hole. Reconstructed sizes, clearance and concealed depth are estimates; not actual card-contact CAD.'
 # Explicitly preserve the previously global axes for graph anchors after the
 # carrier changes from an XZ box to an XY plate rotated onto the bottom edge.
 for a in m['connectorAnchors']:
  if a['id'] in ['micro-sd','external-sim']:a.update(positionMm=[0,0,.05],normal=[0,0,1],tangent=[1,0,0])
 m['derivedParts'].extend([{'id':'speaker-hole-backing','kind':'box','color':'#111719','basis':'observed dark recess; concealed depth estimated','sourceIds':source,'geometry':{'sizeMm':[17,.1,3],'centerMm':[22,-38.3,0]}},{'id':'unlabeled-hole-backing-left','kind':'box','color':'#111719','basis':'observed dark recess; purpose/depth unknown','sourceIds':source,'geometry':{'sizeMm':[1.2,.1,1.2],'centerMm':[-10.3,-38.3,0]}},{'id':'unlabeled-hole-backing-right','kind':'box','color':'#111719','basis':'observed dark recess; purpose/depth unknown','sourceIds':source,'geometry':{'sizeMm':[1.2,.1,1.2],'centerMm':[10.3,-38.3,0]}}])
 m['provenance']['followup']={'generator':'tools/repair-cloudzao-followup-20261202.py','baseModelSha256':sha(folder/'model.json'),'basis':'official exact-SKU illustration; cut actual apertures where previous geometry used a dark block or closed shell'}
 m['limitations'].append('底边按本SKU官网布局图补14个扬声孔、2个用途未知孔、SIM+TF托盘壳体避让与退卡孔；孔径、节距、深度和隐藏结构仍为图像估算，未知孔未冒称BOOT。')
 target=targetdir/'model.json';write(target,m)
 checks=[]
 for hole in holes:
  name='shell-bottom-left' if hole['centerMm'][0]<0 else 'shell-bottom-right';x,_,z=hole['centerMm'];loc,idx,tri=changed[name].ray.intersects_location([[x,-45,z]],[[0,1,0]]);assert len(loc)==0,(hole,loc)
  checks.append({**hole,'throughShell':True})
 loc,idx,tri=changed['shell-bottom-left'].ray.intersects_location([[-25.7,-45,3.1]],[[0,1,0]]);assert len(loc)==0
 preserved=[p['name'] for p in old['parts'] if p['name'] not in [*changed,'speaker-grille-recess']]
 report={'productId':'cloudzao-claw4','baseModelSha256':sha(folder/'model.json'),'finalModelSha256':sha(target),'beforeGeometrySha256':sha(folder/old['binary']),'afterGeometrySha256':sha(targetdir/m['binary']),'preservedSourceTriangleParts':preserved,'changedParts':list(changed),'removedFalseSolid':'speaker-grille-recess','holes':checks,'trayClearanceThroughShell':True,'illustrationSourceIds':source,'estimatedDimensions':True,'screenUnchanged':True,'fullAssemblyVerified':False,'remaining':['Actual PCB, mounting and screen stack unknown','Unlabeled bottom holes not identified','Expansion contacts and hidden card receptacles not measured']}
 write(out/'products/cloudzao-claw4/repair-report.json',report)
 plan={'productId':'cloudzao-claw4','baseModelSha256':sha(folder/'model.json'),'files':[{'destination':'web/platform/assets/cloudzao-claw4/'+f.name,'payload':str(f.relative_to(out)),'beforeSha256':sha(folder/f.name),'afterSha256':sha(f)} for f in [target,targetdir/m['binary']]],'exactChanges':[{'path':k,'before':old.get(k),'after':m.get(k)} for k in ['parts','derivedParts','connectorAnchors','artifacts','limitations','provenance']],'status':'bottom shell apertures and tray clearance repaired from official illustration; dimensions estimated'}
 write(out/'products/cloudzao-claw4/integration-plan.json',plan);print(json.dumps({'productId':'cloudzao-claw4','holes':len(holes),'trayClearance':True,'finalModelSha256':sha(target)}))
def build(pid,baseline,out):
 folder=baseline/pid;m=json.load(open(folder/'model.json'));old=copy.deepcopy(m);raw,known=meshes(folder,m)
 if pid=='cloudzao-claw4':return repair_claw4(folder,out)
 pcb=next(p for p in m['derivedParts'] if p['id']=='pcb-main');g=pcb['geometry'];before=collision_records(pcb_mesh(g),known)
 if not before: raise ValueError('No demonstrated collision for '+pid)
 sx,sy,_=g['sizeMm'];cx,cy,_=g['centerMm'];poly=box(-sx/2,-sy/2,sx/2,sy/2);clearance=.2;cuts=[]
 for item in before:
  lo,hi=item['boundsMm'];cut=[lo[0]-cx-clearance,lo[1]-cy-clearance,hi[0]-cx+clearance,hi[1]-cy+clearance]
  poly=poly.difference(box(*cut));cuts.append({**item,'excludedRectangleMm':cut,'clearanceMm':clearance})
 assert poly.geom_type=='Polygon' and poly.is_valid
 def coords(ring):return [[float(x),float(y)] for x,y in list(ring.coords)[:-1]]
 g.update(shape='polygon',outlineMm=coords(poly.exterior),holesMm=[coords(r) for r in poly.interiors],labelSizeMm=[30,7],labelOffsetMm=[0,0],labelSide='both')
 pcb['basis']='conservative UNKNOWN envelope excludes measured occupied manufacturer CAD at this layer; not an actual PCB outline'
 pcb['notes']='Preserves UNKNOWN on both sides. Cutouts exclude the measured intersections plus 0.2 mm chosen visualization clearance. This is a fitted placeholder, not evidence for real board edge, mounting, traces or thickness.'
 after=collision_records(pcb_mesh(g),known);assert not after,after
 m['provenance']['followup']={'generator':'tools/repair-cloudzao-followup-20261202.py','baseModelSha256':sha(folder/'model.json'),'sourceGeometryUnchanged':True,'basis':'quantified intersection of UNKNOWN placeholder with preserved manufacturer solids'}
 target=out/'payload/web/platform/assets'/pid/'model.json';write(target,m)
 report={'productId':pid,'baseModelSha256':sha(folder/'model.json'),'finalModelSha256':sha(target),'sourceGeometrySha256':sha(folder/m['binary']),'sourceGeometryUnchanged':True,'occupiedSourceIntersectionsBefore':before,'exclusions':cuts,'occupiedSourceIntersectionsAfter':after,'unknownPcbBefore':old['derivedParts'][0],'unknownPcbAfter':pcb,'fullAssemblyVerified':False,'remaining':['Actual PCB outline, supports, thickness and mounting unknown','Screen optical/mechanical layer stack remains unverified','USB exact SKU and hidden TF contacts remain unmeasured']}
 write(out/'products'/pid/'repair-report.json',report)
 plan={'productId':pid,'baseModelSha256':sha(folder/'model.json'),'files':[{'destination':'web/platform/assets/'+pid+'/model.json','payload':str(target.relative_to(out)),'beforeSha256':sha(folder/'model.json'),'afterSha256':sha(target)}],'exactChanges':[{'path':'derivedParts[id=pcb-main]','before':next(p for p in old['derivedParts'] if p['id']=='pcb-main'),'after':pcb},{'path':'provenance.followup','before':None,'after':m['provenance']['followup']}],'status':'UNKNOWN envelope collision repaired; full assembly remains unverified'}
 write(out/'products'/pid/'integration-plan.json',plan)
 print(json.dumps({'productId':pid,'beforeVolumeMm3':sum(x['volumeMm3'] for x in before),'afterVolumeMm3':0,'finalModelSha256':sha(target)}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--product',required=True);p.add_argument('--baseline',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();build(a.product,a.baseline,a.output)
