#!/usr/bin/env python3
"""Own U211 mount cap: close unsupported Y slots, expose observed end latch windows."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();m=json.loads((a.before/'model.json').read_bytes());raw=(a.before/'geometry.bin').read_bytes()
def mesh(part):
 v=np.frombuffer(raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],'<f4').reshape(-1,6)[:,:3];return trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3))
cap=mesh(next(x for x in m['parts']if x['name']=='shell-upper'));lower=mesh(next(x for x in m['parts']if x['name']=='shell-lower'));assert cap.is_watertight and lower.is_watertight
fills=[]
for sign in [-1,1]:
 # Match the old bevel section, filling only the old unsupported .8 mm center slot.
 # Symmetric construction avoids any inferred target-native geometry.
 poly=Polygon([[-11.95,13.4],[-10.4,13.4],[-10.4,16],[-11.25,16],[-11.95,15.3]])
 f=trimesh.creation.extrude_polygon(poly,height=.8,engine='earcut');f.apply_transform(np.array([[0,0,1,-.4],[sign,0,0,0],[0,1,0,0],[0,0,0,1]]));fills.append(f)
# Restoring the Y-edge slot must preserve the adjacent mounting bore/counterbore void.
protected=[]
for y in [-8,8]:
 for radius,z,height in [(2.425,8,30),(3,16.6,2)]:
  hole=trimesh.creation.cylinder(radius=radius,height=height,sections=128);hole.apply_translation([0,y,z]);protected.append(hole)
fillBefore=trimesh.boolean.union(fills,engine='manifold');intrusion=trimesh.boolean.intersection([fillBefore,trimesh.boolean.union(protected,engine='manifold')],engine='manifold');fills=[trimesh.boolean.difference([f,*protected],engine='manifold')for f in fills]
restored=trimesh.boolean.union([cap,*fills],engine='manifold');cuts=[]
for sign in [-1,1]:
 c=trimesh.creation.box([2.6,8.2,1]);c.apply_translation([sign*11.6,0,12]);cuts.append(c)
after=trimesh.boolean.difference([restored,*cuts],engine='manifold');assert after.is_watertight and after.is_winding_consistent
arr=np.concatenate([after.triangles,np.repeat(after.face_normals[:,None,:],3,axis=1)],axis=2).astype('<f4').reshape(-1,6);a.out.mkdir(parents=True,exist_ok=True);(a.out/'upper-cap.bin').write_bytes(arr.tobytes())
fit=[]
for name,q in [('before',cap),('after',after)]:
 x=trimesh.boolean.intersection([q,lower],engine='manifold');fit.append({'variant':name,'nominalCapLowerIntersectionVolumeMm3':float(x.volume)if len(x.faces)else 0})
r={'itemId':m['id'],'vertices':len(arr),'boundsMm':after.bounds.tolist(),'sha256':hashlib.sha256(arr.tobytes()).hexdigest(),'nativeLowerModified':False,'nominal485mmBoresPreserved':True,'slotFillBoreIntrusionPreventedMm3':float(intrusion.volume),'protectedBoreProfile':{'centersXYmm':[[0,-8],[0,8]],'throughDiameterMm':4.85,'counterboreDiameterMm':6,'counterboreStepZmm':15.6,'basis':'Existing estimated cap profile retained as nominal, source drawing confirms4.85/16mm. Counterbore6mm/depth are existing photo estimates, not certified dimensions.'},'frontRearNotches':'Both Y center notches were generator assumptions. Own top photo3 and front6 plus complete dimension drawing show uninterrupted blank-cap edges; filled at original bevel only. No sibling U-slot copied.','sideLatchWindows':{'sides':['+X','-X'],'sizeMm':[8.2,1],'bottomZmm':11.5,'ownPhoto8BodyPx':[302,399,905,801],'ownPhoto8CentralWindowPx':[497,484,707,510],'photoWidthMm':210*23.9/603,'photoHeightMm':26*16/402,'bothSidesProof':'Own complete one-page drawing has the central relief in both opposite connector end views.','uncertaintyMm':{'width':.4,'height':.3,'depth':.6}},'capLowerFit':fit,'limits':'Photo/drawing-constrained cap approximation, not target-native CAD or snap-fit certification. Related U205 native lower triangles untouched. Nominal inner cap/board contact and original overlap retained; hidden fasteners unknown.'};(a.out/'upper-cap-check.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'vertices':len(arr),'fit':fit}))
