#!/usr/bin/env python3
"""Six source-demonstrated screw heads and four front metal witnesses; hidden lengths are estimates."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;reg=json.loads((r/'source-photo-native-registration.json').read_text());mounts=-np.array(reg['fourNativeHoleXYMm']);arrays={};records=[]
def box(lo,hi):
 lo=np.array(lo);hi=np.array(hi);m=trimesh.creation.box(extents=hi-lo);m.apply_translation((lo+hi)/2);return m
def cylinder(x,y,rad,zlo,zhi):
 m=trimesh.creation.cylinder(radius=rad,height=zhi-zlo,sections=48);m.apply_translation([x,y,(zlo+zhi)/2]);return m
def screw(x,y,head_lo,head_hi,shaft_lo,shaft_hi,front):
 head=cylinder(x,y,1.8,head_lo,head_hi);lo,hi=(head_hi-.25,head_hi+.1)if front else(head_lo-.1,head_lo+.25);cut=trimesh.boolean.union([box([x-1.2,y-.22,lo],[x+1.2,y+.22,hi]),box([x-.22,y-1.2,lo],[x+.22,y+1.2,hi])],engine='manifold');head=trimesh.boolean.difference([head,cut],engine='manifold');shaft=cylinder(x,y,.92,shaft_lo,shaft_hi);return trimesh.boolean.union([head,shaft],engine='manifold')
def add(name,m,basis):
 assert m.is_watertight and abs(m.volume)>1e-8;arrays[name]=np.c_[m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,axis=0)].astype('<f4');records.append({'name':name,'role':'metal','color':'#b3b8b0','material':{'opacity':1,'metalness':.7,'roughness':.38},'sourceIds':['supreme-stage24-bracket-native','lilygo-t-beam-supreme-official-photo-0','supreme-stage24-rokland-case-assembly'],'basis':basis,'boundsMm':m.bounds.tolist(),'sourceObservedVisibleHardwareNotGuessedFromHoleCount':True,'hiddenShaftLengthAndThreadProfileUnverified':True,'assemblyGroup':'main-pcb'})
for i,(x,y)in enumerate(mounts):
 plate=9.5 if y>0 else 7.65;body=screw(x,y,-1.35,-.6,-.6,plate+.5,False);add('corner-rear-photo-phillips-'+str(i),body,'Independent disassemblyP4 explicitly shows four rear corner Phillips screws; original native4bore axes fixXY. Source raw brackettop9.5/7.65 and estimated PCBback−.6 set visual span; source does not publish stock shaft/thread or procurement length. Do not reuse later case-kitM2x16 as stock hardware. Pan headR1.8×.75 and shaftR.92 are visual estimates~±.2mm.')
 ring=trimesh.creation.annulus(r_min=1.05,r_max=1.8,height=.5,sections=48);ring.apply_translation([x,y,plate+.25]);add('corner-front-metal-witness-'+str(i),ring,'ExactSKU front4matching metal annular witnesses at native plate surfaces. Low ring profile.5±.25/R1.8±.2mm estimated; front metal hardware identity/nut vs headed sleeve/thread unconfirmed, no invented hex detail.')
x,y=-13.295,-16.83
add('middle-core-front-photo-phillips',screw(x,y,8.25,9.0,4.7,8.25,True),'Source disassemblyP4 frontCore one screw; native middle bore and actual reference coretop8.25 locate head. Estimated blind shaft depth4.7..8.25 does not certify OEM length/thread or torque. Actual reference coreC-notch clearance retained.')
add('middle-base-rear-photo-phillips',screw(x,y,-1.35,-.6,-.6,3.5,False),'Source disassemblyP4 rear fifth screw shares registered longitudinal/native middle support axis; independent rear photo confirms opposed head. Estimated blind shaft to3.5 leaves unproven internal threaded support gap; original source bore not moved or filled. Six total actual Phillips heads, not one screw per arbitrary hole.')
p=a.cache_dir/'supreme-photo-fasteners.npz';np.savez_compressed(p,**arrays);(r/'photo-fastener-reconstruction.json').write_text(json.dumps({'cacheFile':p.name,'cacheSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'parts':records,'actualDocumentedPhillipsHeadCount':6,'rearHeads':5,'frontCoreHeads':1,'fourAdditionalFrontMetalWitnessesNotExtraScrewsClaim':True,'laterCaseKitM2x16NotAssumedStockLength':True,'allPairCheckStillRequired':True},indent=2)+'\n');print('Supreme sourcefasteners',len(records),'physicalparts,6actualPhillipsheads',flush=True)
