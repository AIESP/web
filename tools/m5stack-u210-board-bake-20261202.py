#!/usr/bin/env python3
"""Bake the source-visible U210 prototyping patch; occupied connector pads stay closed."""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon,box,Point
from shapely.ops import unary_union
p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
# Own photo3 has a six-by-four central array and twenty visible free perimeter positions.
# The eight soldered connector-pad positions are not drilled as empty sockets.
central=[[x,y]for x in [-6.35,-3.81,-1.27,1.27,3.81,6.35]for y in [-3.87,-1.33,1.21,3.75]]
perimeter=[[x,y]for x in [-8.89,8.89]for y in [-8.95,-6.41,-3.87,-1.33,1.21,3.75,6.29,8.83]]+[[x,y]for x in [-6.35,6.35]for y in [-8.95,8.83]]
centers=central+perimeter;assert len(centers)==44
outline=box(-9,-9,9,9);bores=unary_union([Point(x,y).buffer(.45,quad_segs=8)for x,y in centers]);full=outline.difference(bores);band=box(-7,-5.8,7,-4.9);assert full.contains(band);main=full.difference(band);assert main.is_valid
assert main.union(band).symmetric_difference(full).area<1e-10 and main.intersection(band).area<1e-10
mesh=trimesh.creation.extrude_polygon(main,height=1,engine='earcut');mesh.apply_translation([0,0,13.5]);assert mesh.is_watertight
arr=np.c_[mesh.triangles.reshape(-1,3),np.repeat(mesh.face_normals,3,axis=0)].astype('<f4');(a.out/'board.bin').write_bytes(arr.tobytes())
vs,fs=trimesh.creation.triangulate_polygon(full,engine='earcut');xyz=np.c_[vs,np.full(len(vs),14.505)][fs].reshape(-1,3);photo=np.c_[xyz,np.tile([0,0,1],(len(xyz),1))].astype('<f4');(a.out/'photo.bin').write_bytes(photo.tobytes())
result={'itemId':'m5stack-chain-blank-u210','centerPositionsMm':centers,'centralCount':24,'additionalSourceVisiblePerimeterCount':20,'occupiedConnectorPadPositionsNotDrilled':[[x,y]for x in [-3.81,-1.27,1.27,3.81]for y in [-8.95,8.83]],'board':{'vertices':len(arr),'boundsMm':mesh.bounds.tolist(),'sha256':hashlib.sha256(arr.tobytes()).hexdigest()},'photo':{'vertices':len(photo),'boundsMm':[photo[:,:3].min(axis=0).tolist(),photo[:,:3].max(axis=0).tolist()],'sha256':hashlib.sha256(photo.tobytes()).hexdigest()},'annotationBandMm':[-7,-5.8,7,-4.9],'fit':{'unionMissingAreaMm2':main.union(band).symmetric_difference(full).area,'overlapAreaMm2':main.intersection(band).area,'sameThicknessMm':1,'patchAreaMm2':full.area,'partitionVolumeMm3':abs(mesh.volume)+band.area,'seamIsSharedBoundary':True,'watertightBakedPartition':mesh.is_watertight},'method':'Own normal top photo3 and complete dimension drawing identify 24 central open holes and 20 free perimeter positions; 2.54mm pitch from own official docs. Radius0.45mm and local registration retained as estimates. The eight connector solder-pad positions remain source-photo appearance, not fabricated open contacts. Edge bores clipped to the same 18x18mm visible patch; this boundary is not asserted as full hidden PCB outline.','uncertainty':'Project-authored registration estimate XY ±0.25mm, bore diameter ±0.2mm, board thickness/depth ±0.5mm. No manufacturer tolerance or hidden board-layout proof.'};(a.out/'board-check.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result['fit']))
