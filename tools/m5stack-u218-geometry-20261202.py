#!/usr/bin/env python3
"""U218 source-constrained vent axis and own dark RGB carrier/PCB/front stack, no hidden seal."""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon,MultiPoint,box
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);m=json.loads((a.before/'model.json').read_bytes());raw=(a.before/'geometry.bin').read_bytes()
def oldMesh(name):
 q=next(x for x in m['parts']if x['name']==name);v=np.frombuffer(raw[q['byteOffset']:q['byteOffset']+q['vertexCount']*24],'<f4').reshape(-1,6)[:,:3];return trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3))
def rounded(w,h,r):
 return Polygon([[cx+r*math.cos(t),cy+r*math.sin(t)]for cx,cy,start in[(w/2-r,h/2-r,0),(-w/2+r,h/2-r,math.pi/2),(-w/2+r,-h/2+r,math.pi),(w/2-r,-h/2+r,3*math.pi/2)]for t in np.linspace(start,start+math.pi/2,25,endpoint=True)])
def extrude(poly,z0,z1):
 if hasattr(poly,'geoms'):return trimesh.util.concatenate([extrude(piece,z0,z1)for piece in poly.geoms])
 q=trimesh.creation.extrude_polygon(poly,height=z1-z0,engine='earcut');q.apply_translation([0,0,z0]);return q
def volume(q):return abs(float(q.volume))if len(q.faces)else 0.
native=trimesh.load(a.captures/'u218-source.stl',force='mesh').split(only_watertight=False)[0];native.apply_translation(m['sourceTransform']['translationMm']);assert native.is_watertight
old=oldMesh('shell-lower');correctCuts=[];wrongCuts=[]
for sign in [-1,1]:
 for x in [-8,-4,4,8]:
  # Own dimension drawing has four vertical rounded slots in each Y side wall.
  shape=rounded(.8,5.2,.4);cut=trimesh.creation.extrude_polygon(shape,height=4,engine='earcut');cut.apply_transform(np.array([[1,0,0,x],[0,0,1,sign*11.5-2],[0,1,0,6.8],[0,0,0,1]]));correctCuts.append(cut)
  q=trimesh.creation.box([4,.8,5.2]);q.apply_translation([sign*11.5,x,6.8]);wrongCuts.append(q)
# Own target side views have continuous Y walls except four narrow slots.
sourceOuter=rounded(24,24,.75);skins2d=sourceOuter.intersection(box(-12,11.15,12,12).union(box(-12,-12,12,-11.15)));skins=extrude(skins2d,0,11.5);sourceBase=trimesh.boolean.union([native,skins],engine='manifold')
newLower=trimesh.boolean.difference([sourceBase,*correctCuts],engine='manifold');correctDomain=trimesh.boolean.union(correctCuts,engine='manifold');wrongDomain=trimesh.boolean.union(wrongCuts,engine='manifold');unionDomain=trimesh.boolean.union([correctDomain,wrongDomain],engine='manifold')
added=trimesh.boolean.difference([newLower,old],engine='manifold');removed=trimesh.boolean.difference([old,newLower],engine='manifold');restorationDomain=trimesh.boolean.union([wrongDomain,skins],engine='manifold');addedOutside=trimesh.boolean.difference([added,restorationDomain],engine='manifold');removedOutside=trimesh.boolean.difference([removed,correctDomain],engine='manifold');assert volume(addedOutside)<1e-4 and volume(removedOutside)<1e-4
# Target drawing nominal24x24x16. Related native remains23.9x23.9, unscaled.
outer=rounded(24,24,.75);inner=rounded(21.5,21.5,.5);lip=extrude(outer.difference(inner),11.5,12);windows=[]
for sign in [-1,1]:
 q=trimesh.creation.box([3,10.2,1.1]);q.apply_translation([sign*11.65,0,11.65]);windows.append(q)
lip=trimesh.boolean.difference([lip,*windows],engine='manifold')
body=extrude(outer,13.1,15.6);diffuser=extrude(outer,15.6,16)
cells=[]
for x in np.linspace(-10.5,10.5,8):
 for y in np.linspace(-10.5,10.5,8):
  q=trimesh.creation.box([2.55,2.55,.35]);q.apply_translation([x,y,15.25]);cells.append(q)
siteMesh=trimesh.util.concatenate(cells)
meshes=[('shell-lower',newLower),('shell-upper',lip),('matrix-optical-carrier',body),('matrix-diffuser',diffuser),('unlit-led-cell-envelope',siteMesh)]
legSpecs=[]
for sign in [-1,1]:
 for index,y in enumerate([-3,-1,1,3]):
  # Four visible silver glints in own normal end photo5; bend/depth is an authored estimate.
  # Both are the same 4P socket type, but end-specific bend/mating and pin1 remain unverified.
  profile=Polygon([[sign*11.50,12],[sign*11.78,11.84],[sign*11.53,11.5],[sign*11.34,11.62],[sign*11.49,11.85],[sign*11.32,12]])
  q=trimesh.creation.extrude_polygon(profile,height=.28,engine='earcut');q.apply_transform(np.array([[1,0,0,0],[0,0,1,y-.14],[0,1,0,0],[0,0,0,1]]));name=f'grove-{"in"if sign>0 else"out"}-visible-solder-leg-{index+1}';meshes.append((name,q));legSpecs.append({'name':name,'rootYmm':y,'sourceCount':'Own normal end photo5 shows4; both J1/J2 are documented4P, opposite-end bend mirrored as explicit visual estimate, not independently measured contact geometry.','topZmm':12,'visibleBottomZmm':11.5})
parts=[]
for name,q in meshes:
 assert q.is_watertight and q.is_winding_consistent and q.volume>0,name
 values=np.c_[q.triangles.reshape(-1,3),np.repeat(q.face_normals,3,axis=0)].astype('<f4');f=a.out/(name+'.bin');f.write_bytes(values.tobytes());parts.append({'name':name,'file':f.name,'vertexCount':len(values),'boundsMm':q.bounds.tolist(),'sha256':hashlib.sha256(f.read_bytes()).hexdigest()})
pc=extrude(outer,12,13.1);overlap=[]
for name,q in [('new-source-bounded-PCB-envelope',pc),('matrix-optical-carrier',body),('case-upper-lip',lip)]:
 inter=trimesh.boolean.intersection([newLower,q],engine='manifold');overlap.append({'part':name,'nominalRelatedNativeIntersectionMm3':volume(inter),'scope':'Hidden target support/mount geometry unknown. Related native part is not target manufacturing CAD; this is retained nominal uncertainty, not a zero-collision certification.'})
result={'itemId':m['id'],'parts':parts,'ventReview':{'oldCutNormalAxis':'±X (wrong: connector ends)','correctedNormalAxis':'±Y (own dimension side view and bottom-arrow registration)','positionsAlongXmm':[-8,-4,4,8],'openingWidthHeightMm':[.8,5.2],'centerZmm':6.8,'sourceBaseNativeTransformUnscaled':True,'restoredOldWrongXCutVolumeMm3':volume(trimesh.boolean.intersection([added,wrongDomain],engine='manifold')),'targetYWallAddedVolumeMm3':volume(trimesh.boolean.intersection([added,skins],engine='manifold')),'targetYWallBand':{'outsideProfileMm':[24,24],'wallInnerYmm':11.15,'zRangeMm':[0,11.5],'authoredThicknessMm':.85,'source':'Ownphoto4/6/9 and complete opposite side projections show continuous walls with four narrow slots; related U205 original has broader openings, not target geometry. Thickness estimate±0.3mm, not manufacturer tolerance.'},'removedNewYSlotVolumeMm3':volume(removed),'addedOutsideSourceRestorationDomainsMm3':volume(addedOutside),'removedOutsideNewCutDomainMm3':volume(removedOutside),'oldWrongCutDomainSizeMm':[4,.8,5.2],'newRoundedCutDomainSizeMm':[.8,4,5.2],'uncertainty':'Project-authored slot position/height±0.6mm,width±0.2mm; source drawing determines side/axis/count, not native target wall thickness.'},'displayStack':{'footprintMm':[24,24],'cornerRadiusMm':.75,'caseLipTopZmm':12,'pcbBottomTopZmm':[12,13.1],'matrixBodyBottomTopZmm':[13.1,15.6],'diffuserBottomTopZmm':[15.6,16],'sourceNominalDrawingMm':[24,24,16],'relatedNativeXYmm':[23.9,23.9],'sourcePhysicalMeaning':'Own RGB end photo5 shows a dark optical carrier band over a rough gray PCB edge, frosted front film and four silver solder glints. It is not Mono white matrix package. End-photo vertical bands y820 bottom/478 case lip/447 PCB top/390 dark carrier top/378 optical front in source1200px, registered against own24mm width and16mm overall; perspective and authored12mm case reference differ about0.4mm. Rebuild PCB12..13.1/dark carrier13.1..15.6/film15.6..16 with conservative±0.6mm registration. The dark visible band is a source-observed optical enclosure/carrier, hidden lens grid/resin/package boundary unknown, not a fabricated seal or certified WS2812 package shell.','sourceNominalActualDifference':'Unscaled related lower23.9mm versus target drawing24mm: target rebuilt outer pieces24mm, nominal0.05mm side difference explicitly estimated, not manufacturer tolerance.','contactsNominalGapMm':{'caseLipToPcb':0,'pcbToMatrixBody':0,'matrixBodyToDiffuser':0},'footprintDifferenceAreaMm2':float(MultiPoint(body.vertices[:,:2]).convex_hull.symmetric_difference(MultiPoint(diffuser.vertices[:,:2]).convex_hull).area),'photoSurfaceZmm':16,'oldFloatingPhotoPlaneZmm':16.015,'uncertainty':'Project-authored depths±0.6mm, PCBthickness1.1±0.3mm, diffuserthickness0.4±0.2mm, cornerR±0.3mm; no hidden substrate/mount/teardown proof.'},'opticalSiteEnvelopes':{'count':64,'latticePitchMm':3,'siteWidthMm':2.55,'zRangeMm':[15.075,15.425],'meaning':'Observation envelopes for source-visible8x8 sites under frosted cover, not reconstructed discrete LED package solids/PCB placement or electrical pixel mapping.','uncertainty':'Pitch±0.25mm/site width±0.35mm/depth unknown. Frosted photo peak detector intervals noisy; no exact package-pitch claim.'},'visibleSolderLegs':legSpecs,'nominalInternalIntersections':overlap,'limits':['Target full PCB outline/holes/components unknown; envelope follows source-visible exterior edge only.','No source part hidden to obtain mouth-camera clear. Original wrong-axis adapted lower retained as old binary prefix/record; source native rebuilt then source target Y-wall band restored and only correct target-side slots cut.','Optical observation envelopes can overlap resin/package envelope by definition; not a full mechanical collision certificate.']};(a.out/'geometry-check.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'parts':len(parts),'ventScope':result['ventReview'],'internalNominal':overlap},indent=2))
