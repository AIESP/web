#!/usr/bin/env python3
"""Photo-visible Supreme rigid components; every missing hidden dimension remains an estimate."""
import argparse,hashlib,json,math
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import box,Point,Polygon,LineString
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;a.cache_dir.mkdir(parents=True,exist_ok=True);fp=json.loads((r/'source-core-footprint-outline.json').read_text());core=Polygon(fp['outlineAssemblyXYMm']).difference(Point(-13.295,-16.83).buffer(1.2,quad_segs=32));records=[];arrays={};photo=['lilygo-t-beam-supreme-official-photo-0','lilygo-t-beam-supreme-official-photo-2','supreme-stage24-rokland-case-assembly']
def meshbox(lo,hi):
 lo=np.array(lo);hi=np.array(hi);m=trimesh.creation.box(extents=hi-lo);m.apply_translation((lo+hi)/2);return m
def extrusion(p,lo,hi):
 if p.geom_type=='MultiPolygon':return trimesh.util.concatenate([extrusion(q,lo,hi)for q in p.geoms])
 m=trimesh.creation.extrude_polygon(p,height=hi-lo,engine='earcut');m.apply_translation([0,0,lo]);return m
def boolean(op,items):return getattr(trimesh.boolean,op)(items,engine='manifold')
def threaded_reference_tube(rmin,rmax,height,cy):
 z=np.linspace(-height/2,height/2,145);profile=np.vstack([[rmin,-height/2],np.c_[np.full(len(z),rmax),z],[rmin,height/2],[rmin,-height/2]]);m=trimesh.creation.revolve(profile,sections=64);v=m.vertices.copy();rad=np.linalg.norm(v[:,:2],axis=1);outer=rad>rmax-.0001;angle=np.arctan2(v[:,1],v[:,0]);world_y=v[:,2]+cy;phase=np.mod((world_y-54.1)/(25.4/36)-angle/(2*math.pi),1);triangle=1-2*np.abs(phase-.5);blend=np.clip((world_y-53.6)/.5,0,1)*np.clip((63.78-world_y)/.5,0,1);target=rmax-.30*blend*(1-triangle);v[outer,:2]*=(target[outer]/rad[outer])[:,None];m.vertices=v;m.fix_normals();return m
def add(name,m,color,sourceids=None,basis='',**kw):
 assert m.is_watertight and abs(m.volume)>1e-8 and np.isfinite(m.vertices).all();v=np.c_[m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,axis=0)].astype('<f4');arrays[name]=v;records.append({'name':name,'color':color,'role':'component','sourceIds':sourceids or photo,'basis':basis,'boundsMm':m.bounds.tolist(),'volumeMm3':abs(float(m.volume)),'allHiddenDimensionsOrProfilesEstimated':True,**kw})
# The source footprint's two reference housings and the maker drawing constrain the M2 body envelope.
for i,cy in enumerate([-4.58643,-28.78643]):
 body=meshbox([10.15,cy-10.925,1],[16.05,cy+10.925,9.5]);clear=extrusion(core.buffer(.08),7.30,8.40);body=boolean('difference',[body,clear]);add('m2-reference-occupied-housing-'+str(i),body,'#171a17',['supreme-stage24-document-linked-cad-0','supreme-stage24-lotes-m2-drawing']+photo,basis='ExactSKU custom footprint two socket positions; LOTES maker drawing21.85×5.90×8.50 envelope. Simplified occupied slot follows actual source core outline with .08clearance. CoreZ/source-post and maker nominal slot differ~.2mm within reference height tolerance; no real mating/pin ordinal certification. No invented134-contact census from104 authored footprint records.',dimensionUncertaintyMm={'housingRegistration':.3,'simplifiedSlot':.2})
# Visible metal covers and black QFN body on selected SX1262 core face; actual chip routing/die not modeled.
for name,lo,hi,color in [('core-photo-radio-module-base',[-6.0,-39.0,8.25],[10.0,-23.0,8.5],'#9c8b51'),('core-photo-radio-cover',[-5.75,-38.75,8.5],[9.75,-23.25,9.75],'#bfc2b8'),('core-photo-black-qfn',[-1.9,-22.0,8.25],[5.6,-14.5,9.15],'#171a18')]:add(name,meshbox(lo,hi),color,basis='Independent source photo component outline registered via actual four mount holes and full custom core outline; metal cover/QFN dimensions inXY~±.4mm, height allocation±.4mm. Printed label/BOM identity not proof of hidden die/PCB routing; not manufacturer solid CAD.')
# Replace initial radio referenceXY with independently selected actual source face corners.
radio=json.loads((r/'radio-photo-face-measurements.json').read_text())['parts']
for q in records:
 if q['name']in['core-photo-radio-module-base','core-photo-radio-cover']:
  b=radio['base'if q['name'].endswith('base')else'cover']['assemblyBoundsMm'];lo=b[:2]+[q['boundsMm'][0][2]];hi=b[2:]+[q['boundsMm'][1][2]];m=meshbox(lo,hi);arrays[q['name']]=np.c_[m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,axis=0)].astype('<f4');q['boundsMm']=m.bounds.tolist();q['volumeMm3']=abs(float(m.volume));q['actualPhotoPixelCorners']=radio['base'if q['name'].endswith('base')else'cover']['photoCornersPx'];q['basis']+=' RadioXY refined to actual registered pixelcorners; first misregistered cover/croppedSX1262 is retainednegative.'
# Empty 18650 holder: cylindrical open channel, source-observed endwalls and four clips, no stock cell invented.
outer=box(-11.2,-17.6,11.2,-.6);cavity=Point(0,-10.6).buffer(9.4,quad_segs=48).union(box(-9.4,-30,9.4,-10.6));profile=outer.difference(cavity);holder=extrusion(profile,-34.8,34.8)
# Extrusion local XY are X,Z; its local Z becomes product Y. This is a proper 3D rotation, not a mirror.
T=np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1]]);holder.apply_transform(T)
items=[holder,meshbox([-11.2,-38.,-17.6],[11.2,-34.8,-.6]),meshbox([-11.2,34.8,-17.6],[11.2,38.,-.6])]
for x in[-12.1,12.1]:
 for y in[-22,22]:items.append(meshbox([x-1.1,y-3,-16.0],[x+1.1,y+3,-10.8]))
holder=boolean('union',items);holder=boolean('difference',[holder,meshbox([-8.7,-30.5,-20],[8.7,30.5,.1])]);leaves=[]
for side in[-1,1]:
 yz=np.array([[34.8,-1.0],[34.8,-7.5],[34.0,-9.0],[31.9,-10.7],[31.8,-12.0]]);yz[:,0]*=side;prof=LineString(yz).buffer(.125,cap_style=2,join_style=2);leaf=extrusion(prof,-3.1,3.1);L=np.array([[0,0,1,0],[1,0,0,0],[0,1,0,0],[0,0,0,1]]);leaf.apply_transform(L);leaves.append(leaf)
 # Exact receiving relief in this explicitly estimated plastic keeps original metal surface and no new solid interpenetration.
 holder=boolean('difference',[holder,leaf])
add('battery-holder-photo-empty',holder,'#151815',basis='SameSKU rear photo/independent disassemblyP3 confirms empty18650 holder. Width22.4±.8,length76±1,open-channelR9.4±.3 and depth17±.8mm estimated; four actual visible clip-lugs. Centre17.4±.8×61±3mm open region exposes observed flatPCB printing; no solid fake curved floor. Metal receiving relief is an explicit simplified holder feature, not OEM internalCAD. No 18650 cell or battery capacity inferred.')
for i,leaf in enumerate(leaves):add('battery-contact-photo-leaf-'+str(i),leaf,'#b7a45a',basis='Two physically observed bent brass leaves, sameSKU rear photo and disassemblyP3. Visible contactwidth6.2±.7,sheetthickness.25±.1,bendpath±1mm estimates. Terminal polarity/pin route not granted by this geometry.',material={'opacity':1,'metalness':.65,'roughness':.35})
# Independent assembly photoP3 proves square GPS patch is upright on holder end, not painted flat on PCB.
add('gps-photo-patch-pcb',meshbox([-9.,38.,-18.6],[9.,38.8,-.6]),'#245837',basis='Independent sourceP3 shows upright GPS patch substrate adhered to holder endwall. Square18±1mm and PCB.8±.2mm estimated; hidden ceramic feed/ground/adhesive not certified.')
add('gps-photo-ceramic-upright',meshbox([-8.5,38.8,-18.1],[8.5,42.2,-1.1]),'#c0a16c',basis='Observed upright tan square ceramic on GPS substrate;17±1mm square/3.4±.5mm thickness visual estimate, normal+Y; exact antenna vendor/dielectric/feed/RF gain unverified.')
# Threaded bulkhead RF shaft at the native bracket's open underside/nut channel. Photo independently fixes +Y axis.
for name,rmin,rmax,ylo,yhi,color in [('rf-photo-threaded-outer',2.1,3.175,50.1,63.78,'#b9a25d'),('rf-photo-tip-insulator',.7,2.1,63.23,63.73,'#dedbc3'),('rf-photo-centre-socket',.3,.7,63.03,63.73,'#ac9758')]:
 m=threaded_reference_tube(rmin,rmax,yhi-ylo,(ylo+yhi)/2)if'outer'in name else trimesh.creation.annulus(r_min=rmin,r_max=rmax,height=yhi-ylo,sections=64);m.apply_transform(trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0]));m.apply_translation([9.785,(ylo+yhi)/2,2.5]);add(name,m,color,basis='ExactSKU photo actual threadedRF outward+Y, independently registered photoSMA tip length114.36mm matches annotated114.6mm overall. Reference6.35mm threaddiameter, datumZ2.5±.8 from native open underside/nut channel and obliquephoto; hollow reference tip and visible helical relief at1/4-36 reference pitch/0.30radialdepth; exact vendor threadform/tolerance/contact gender/polarity/mating remain unverified.',material={'opacity':1,'metalness':.65 if'outer'in name or'socket'in name else 0,'roughness':.35})
hexpoints=np.c_[4.60*np.cos(np.arange(6)*math.pi/3+math.pi/6),4.60*np.sin(np.arange(6)*math.pi/3+math.pi/6)];hexpoly=Polygon(hexpoints).difference(Point(0,0).buffer(3.175,quad_segs=48));nut=extrusion(hexpoly,50.1,51.9);nut.apply_transform(trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0]));# rotation maps localZ→Y, localY→−Z
nut.apply_translation([9.785,0,2.5]);add('rf-photo-retainer-hex-nut',nut,'#b6a05c',basis='Source observed actual hex nut in bracket groove; simplified8mm across flats/1.8±.3mm thickness, inferred clamp not a threaded mating CAD certificate.',material={'opacity':1,'metalness':.65,'roughness':.4})
path=a.cache_dir/'supreme-photo-visible-parts.npz';np.savez_compressed(path,**arrays);record={'cacheFile':path.name,'cacheSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'parts':records,'allNewPartInternalGeometryGeneratedNotManufacturerSolids':True,'sourceBracketOrCoreOutlineNotChangedByProducer':True,'pairChecksAndPhotoDepthQualificationRequired':True,'nominalProductDepthIsNotIndependentStackMeasurement':True};(r/'photo-visible-part-reconstruction.json').write_text(json.dumps(record,indent=2)+'\n');print('Supreme visible new parts',len(records),'triangles',sum(len(v)//3 for v in arrays.values()),flush=True)
