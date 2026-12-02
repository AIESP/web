#!/usr/bin/env python3
"""Attach the source glyph colour field to actual native back faces, preserving lower geometry."""
import argparse,copy,json,hashlib
from pathlib import Path
import numpy as np,trimesh
def vertical_hits(m,xy):
 t=m.triangles;a=t[:,0,:2];b=t[:,1,:2]-a;c=t[:,2,:2]-a;den=b[:,0]*c[:,1]-b[:,1]*c[:,0];good=np.abs(den)>1e-10;tr=t[good];b=b[good];c=c[good];v=np.asarray(xy)-a[good];den=den[good];u=(v[:,0]*c[:,1]-v[:,1]*c[:,0])/den;w=(b[:,0]*v[:,1]-b[:,1]*v[:,0])/den;ok=(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7);return tr[ok,0,2]+u[ok]*(tr[ok,1,2]-tr[ok,0,2])+w[ok]*(tr[ok,2,2]-tr[ok,0,2])
def conform_paper(m,label):
 # Clip actual outward visible lower-shell faces. Retain XY photo UV across
 # flats/bevels; never manufacture a hidden backing or paint inside ceilings.
 x,y,z=label['geometry']['centerMm'];w,h=label['geometry']['sizeMm'];bounds=[x-w/2,y-h/2,x+w/2,y+h/2];verts=[];faces=[]
 for tri,n in zip(m.triangles,m.face_normals):
  if n[2]>=-.05 or tri[:,2].min()>2.5001 or tri[:,0].max()<bounds[0]or tri[:,0].min()>bounds[2]or tri[:,1].max()<bounds[1]or tri[:,1].min()>bounds[3]:continue
  poly=[p.copy()for p in tri]
  for axis,limit,sign in [(0,bounds[0],1),(0,bounds[2],-1),(1,bounds[1],1),(1,bounds[3],-1)]:
   clipped=[]
   for a,b in zip(poly,poly[1:]+poly[:1]):
    da=(a[axis]-limit)*sign;db=(b[axis]-limit)*sign
    if da>=-1e-9:clipped.append(a)
    if (da>0 and db<0)or(da<0 and db>0):clipped.append(a+(b-a)*(da/(da-db)))
   poly=clipped
   if len(poly)<3:break
  if len(poly)<3:continue
  center=np.mean(poly,axis=0);hits=vertical_hits(m,center[:2])
  if not len(hits)or abs(float(hits.min())-center[2])>.003:continue
  for i in range(1,len(poly)-1):
   t=np.array([poly[0],poly[i],poly[i+1]]);t[:,2]-=.001
   if np.linalg.norm(np.cross(t[1]-t[0],t[2]-t[0]))<1e-9:continue
   j=len(verts);verts.extend(t);faces.append([j,j+1,j+2])
 assert faces,'No visible paper support: '+label['id']
 return trimesh.Trimesh(vertices=np.array(verts),faces=np.array(faces),process=False),bounds

p=argparse.ArgumentParser();p.add_argument('--evidence',type=Path,required=True);a=p.parse_args();E=a.evidence;O=E/'payload-u235/platform/assets/m5stack-chain-imu-u235';read=lambda p:json.loads(p.read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();write=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');m=read(O/'model.json');plan=read(O/'model-plan.json');d=read(E/'u235-change-plan-draft.json');old=next(x for x in m['derivedParts']if x['id']=='observed-back-m5-relief');raw=(O/'geometry.bin').read_bytes();lower=next(x for x in m['parts']if x['name']=='case-body-native');v=np.frombuffer(raw[lower['byteOffset']:lower['byteOffset']+lower['vertexCount']*24],'<f4').reshape(-1,6);mesh=trimesh.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=True)
# Rotate +Y into the -Z support axis expected by the source-face clipper.
T=np.array([[1,0,0,0],[0,0,1,0],[0,-1,0,0],[0,0,0,1]],float);mesh.apply_transform(T);g=old['geometry'];spec={'id':old['id'],'geometry':{'sizeMm':g['sizeMm'],'centerMm':[g['centerMm'][0],g['centerMm'][2],0]}};surface,bounds=conform_paper(mesh,spec);surface.apply_transform(np.linalg.inv(T));assert len(surface.faces)>0
arr=np.c_[surface.triangles.reshape(-1,3),np.repeat(surface.face_normals,3,axis=0)].astype('<f4');sourceIds=['u235-photo-11-recheck-20261202','u235-manufacturer-cad-recheck-20261202','u235-dimensions-pdf-recheck-20261202']
m['parts'].append({'name':old['id'],'role':'surface','color':lower['color'],'byteOffset':len(raw),'vertexCount':len(arr),'boundsMm':surface.bounds.tolist(),'basis':'image-measurement','sourceIds':sourceIds,'allowConnections':False,'texture':{'file':old['texture'],'projection':'xz','side':'back','boundsMm':bounds,'mode':'decal','normalRangeMm':[10,12.1],'minNormal':.05},'notes':'Material colour field copied onto actual visible +Y related lower faces with .001mm outward rendering registration. It follows the native11.75mm recessed back panel, not the outer11.95 bounding box. No lower CAD cut or new plate/relief depth/BOM is inferred.'});m['derivedParts']=[x for x in m['derivedParts']if x['id']!=old['id']];(O/'geometry.bin').write_bytes(raw+arr.tobytes());m['artifacts']['geometry.bin']=sha(O/'geometry.bin')
current=next(x for x in m['textures']if x.get('file')==old['texture']);previous=copy.deepcopy(current)
for k in ['sizeMm','centerRootMm','rotation','normal']:current.pop(k,None)
current.update(projectedPhysicalBoundsXzMm=bounds,sourceSurfaceOf='case-body-native',outwardRegistrationMm=.001,geometryMethod='Clip actual outward +Y visible native faces in XZ, copy all source flat/bevel coordinates, offset outward by .001mm. No guessed free-floating observer plane.',depthClaim='Source colour observation attached to actual own native case face; real target M5 relief depth/sign remains unverified.')
review={'sourceSurfaceOf':'case-body-native','oldPlanarYmm':g['centerMm'][1],'nativeBackPanelYmm':11.75,'oldNominalSeparationMm':g['centerMm'][1]-11.75,'newOutwardRegistrationMm':.001,'copiedNativeFaceBoundsMm':surface.bounds.tolist(),'vertices':len(arr),'unchangedOriginalLowerBytes':True,'currentTextureRegistration':current,'supersededTextureRegistration':previous,'scope':'Case colour/material observation only; no new physical case plate or guessed M5 machining.'}
plan['ownM5ConformalColourReview']=review;plan['ownCurrentDerivedParts']=m['derivedParts'];plan['ownCurrentTextures']=m['textures'];plan['ownM5ConformalReproducer']='tools/m5stack-u235-conform-m5-20261202.py';write(O/'model-plan.json',plan);m['artifacts']['model-plan.json']=sha(O/'model-plan.json');write(O/'model.json',m)
d['sourceCheck']['ownM5ConformalColourReview']=review
for r in d['sourceCheck']['sourceFaces']['faces']:
 if r['file']==old['texture']:
  for k in ['sizeMm','centerRootMm','rotation','normal']:r.pop(k,None)
  r.update(depthClaim=current['depthClaim'],currentGeometryMethod=current['geometryMethod'],projectedPhysicalBoundsXzMm=bounds,outwardRegistrationMm=.001)
paths=[Path(x['path']).name for x in d['finalAssets']];d['finalAssets']=[{'path':'web/platform/assets/'+m['id']+'/'+n,'source':'payload-u235/platform/assets/'+m['id']+'/'+n,'sha256':sha(O/n),'bytes':(O/n).stat().st_size}for n in paths];write(E/'u235-change-plan-draft.json',d);write(E/'u235-m5-conformal-source-check-draft.json',review);print(json.dumps({'vertices':len(arr),'boundsMm':surface.bounds.tolist(),'oldSeparationMm':review['oldNominalSeparationMm'],'newRegistrationMm':.001}))
