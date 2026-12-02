#!/usr/bin/env python3
"""U209 own cap: source front U-slot, solid rear, side latch windows; native lower untouched."""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();m=json.loads((a.before/'model.json').read_bytes());raw=(a.before/'geometry.bin').read_bytes()
def mesh(p):
 v=np.frombuffer(raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],'<f4').reshape(-1,6)[:,:3];return trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3))
cap=mesh(next(x for x in m['parts']if x['name']=='shell-upper'));lower=mesh(next(x for x in m['parts']if x['name']=='shell-lower'));assert cap.is_watertight and lower.is_watertight
# U209 old roof floor13.3, unlike taller sibling caps. Restore only actual old rear-cut region.
profile=Polygon([[-11.95,13.4],[-10.4,13.4],[-10.4,16],[-11.25,16],[-11.95,15.3]]);filler=trimesh.creation.extrude_polygon(profile,height=.8,engine='earcut');filler.apply_transform(np.array([[0,0,1,-.4],[1,0,0,0],[0,1,0,0],[0,0,0,1]]));restored=trimesh.boolean.union([cap,filler],engine='manifold')
# Replace the original sharp12x10 recess with ownphoto/drawing13x11 softened bowl.
def rounded(w,h,r,n=24):
 return np.array([[cx+r*math.cos(t),cy+r*math.sin(t)]for cx,cy,start in[(w/2-r,h/2-r,0),(-w/2+r,h/2-r,math.pi/2),(-w/2+r,-h/2+r,math.pi),(w/2-r,-h/2+r,3*math.pi/2)]for t in np.linspace(start,start+math.pi/2,n,endpoint=False)])
fill=trimesh.creation.extrude_polygon(Polygon(rounded(12.2,10.2,2)),height=1.84,engine='earcut');fill.apply_translation([0,0,14.18]);restored=trimesh.boolean.union([restored,fill],engine='manifold')
profiles=[(7.5+5.5*(1-math.cos(t)),5.5+5.5*(1-math.cos(t)),.85+2.15*(1-math.cos(t)),14.18+1.82*math.sin(t))for t in np.linspace(0,math.pi/2,25)]+[(13,11,3,16.25)];verts=[];faces=[];N=96
for w,h,r,z in profiles:verts.extend(np.column_stack([rounded(w,h,r),np.full(N,z)]))
verts.extend([[0,0,profiles[0][3]],[0,0,profiles[-1][3]]]);L=len(profiles)
for i in range(L-1):
 for j in range(N):k=(j+1)%N;x=i*N;y=x+N;faces.extend([[x+j,y+k,y+j],[x+j,x+k,y+k]])
for j in range(N):k=(j+1)%N;faces.extend([[L*N,k,j],[L*N+1,(L-1)*N+j,(L-1)*N+k]])
bowl=trimesh.Trimesh(vertices=verts,faces=faces);assert bowl.is_watertight and bowl.is_winding_consistent and bowl.volume>0;restored=trimesh.boolean.difference([restored,bowl],engine='manifold')
r=.45;bottom=13.;outline=[[-r,17.2]]+[[r*math.cos(t),bottom+r+r*math.sin(t)]for t in np.linspace(math.pi,2*math.pi,25)]+[[r,17.2]];front=trimesh.creation.extrude_polygon(Polygon(outline),height=3.2,engine='earcut');front.apply_transform(np.array([[1,0,0,0],[0,0,1,9.4],[0,1,0,0],[0,0,0,1]]));cuts=[front]
for sign in [-1,1]:q=trimesh.creation.box([2.6,8.2,1]);q.apply_translation([sign*11.6,0,12]);cuts.append(q)
after=trimesh.boolean.difference([restored,*cuts],engine='manifold');assert after.is_watertight and abs(after.bounds[1,2]-16)<1e-5
removed=trimesh.boolean.difference([cap,after],engine='manifold');added=trimesh.boolean.difference([after,cap],engine='manifold');# Addedmaterial nowincludes oldsharp-recess floor restoration aswell asrear slot.
arr=np.concatenate([after.triangles,np.repeat(after.face_normals[:,None,:],3,axis=1)],axis=2).astype('<f4').reshape(-1,6);a.out.mkdir(parents=True,exist_ok=True);(a.out/'upper-cap.bin').write_bytes(arr.tobytes());fit=[]
for name,q in [('before',cap),('after',after)]:
 x=trimesh.boolean.intersection([q,lower],engine='manifold');fit.append({'variant':name,'capLowerIntersectionVolumeMm3':float(x.volume)if len(x.faces)else 0})
receipt={'itemId':m['id'],'sourcePart':'shell-upper','nativeLowerModified':False,'originalGenerator':'new_cap cutbox .8×2.6×2.8 both±Y, no sidecap latch windows. U209roof floor13.3 retained; not siblingfloor14.8/17.3.','recessBowl':{'sourceTopBodyPx':[316,316,884,886],'sourceOuterBowlPx':[442,471,752,735],'measuredOuterSizeMm':[310*23.9/568,264*23.9/570],'chosenTopOpeningMm':[13,11],'profilesWHRZmm':[list(q)for q in profiles],'method':'Ownphoto andonepagedrawing outer13×11recess, inner6.8×4.8aperture; replace oldsharp12×10step with bounded smoothloft. Depth/cornerprofile estimated±0.6mm/±0.7mm, no nativeCAD claim.'},'frontNotch':{'side':'+Y','widthMm':.9,'depthMm':3,'bottomZmm':13,'radiusMm':.45,'ownTopPhotoBodyPx':[316,316,884,886],'ownTopPhotoNotchPx':[587,815,609,886],'measuredWidthMm':22*23.9/568,'measuredDepthMm':71*23.9/570,'uncertaintyMm':{'width':.2,'depth':.3}},'rearAbsenceSource':'Ownfulltopphoto3 and ownrearM5photo09 plus completeU209onepage top/rear dimensions, not familyassumption.','sideWindows':{'sides':['+X','-X'],'widthMm':8.2,'bottomZmm':11.5,'heightMm':1,'ownNormalSideImage08':{'bodyPx':[302,399,893,798],'windowPx':[497,484,701,510],'scaleMmPerPixel':23.9/591,'measuredWidthMm':204*23.9/591,'measuredHeightMm':26*16/399},'bothSidesProof':'Owncompleteonepage left/right projections independently show pairedopposite capedge relief. Gallery08 and10 are byteidentical, explicitly not twoindependentviews.','visibleInsertIdentity':'Existingnative lower snapfeatures can be exposed bythese cutouts; photo graystrip isnot assertednewPCB/metalpart.','uncertaintyMm':{'width':.4,'height':.3}},'addedRegionsBoundsMm':added.bounds.tolist(),'addedVolumeMm3':float(added.volume),'removedVolumeMm3':float(removed.volume),'capWatertight':True,'vertices':len(arr),'boundsMm':after.bounds.tolist(),'sha256':hashlib.sha256(arr.tobytes()).hexdigest(),'capLowerFit':fit,'limits':'Owncap remains photo/drawingapproximation, not targetnativeCAD. NativeU205relatedlower remainsunchanged. No hidden snapfit/manufacturingclearance claim.'};(a.out/'upper-cap-check.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))
