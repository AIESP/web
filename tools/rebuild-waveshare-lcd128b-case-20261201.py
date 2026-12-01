#!/usr/bin/env python3
"""Retain native board CAD and append a dimension/photo-constrained case draft.

Run with the dependency versions recorded in build-checks.json.
Hidden internal dimensions remain explicitly estimates.
"""
import argparse,array,gzip,hashlib,json,math,shutil,importlib.metadata
from pathlib import Path
import numpy as np
import trimesh as tm
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def cylinder(r,z0,z1):
 m=tm.creation.cylinder(radius=r,height=z1-z0,sections=192);m.apply_translation([0,0,(z0+z1)/2]);return m
def box(size,center):
 m=tm.creation.box(size);m.apply_translation(center);return m
def difference(first,*others):return tm.boolean.difference([first,*others],engine='manifold')
def union(*meshes):return tm.boolean.union(list(meshes),engine='manifold')
def capsule_y(width,height,depth,center):
 r=height/2;ends=[]
 for x in [-width/2+r,width/2-r]:
  m=tm.creation.cylinder(radius=r,height=depth,sections=64);m.apply_transform(tm.transformations.rotation_matrix(math.pi/2,[1,0,0]));m.apply_translation(np.array(center)+[x,0,0]);ends.append(m)
 return union(box([width-height,depth,height],center),*ends)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();id='waveshare-esp32-s3-lcd-1-28-b';base=a.source_root/'web/platform/assets'/id;out=a.evidence/'payload/web/platform/assets'/id;sources=a.evidence/'lcd128b';out.mkdir(parents=True,exist_ok=True);old=json.loads((base/'model.json').read_text());m=json.loads((base/'model.json').read_text());plan=json.loads((base/'model-plan.json').read_text())
 assert old['dimensions']['case']['sizeMm'] is None
 raw=gzip.decompress((base/old['binary']).read_bytes());native_bytes=len(raw);generated=[]
 # Official exterior diameters 48/46, full depth11.5, body shoulder9.5,
 # opening33. Front depth0.5 relative to retained optical rim is photo estimate.
 shell=union(cylinder(23,-11,-1.5),cylinder(24,-1.5,.5))
 flat=box([60,20,9.6],[0,-31.8,-6.3])
 cavity=cylinder(21.5,-11.2,.1)
 window=cylinder(16.5,.09,.7)
 usb= capsule_y(10.4,4.8,12,[-.011543,-22,-4.52])
 # The linked native PCB/LCD neck needs a local clearance pocket. Its hidden
 # shape is inferred from retained solid bounds, not a sourced case drawing.
 neck=box([13.9,2.0,3.75],[0,-20.35,-1.725])
 rear_seat=difference(cylinder(22.55,-11.1,-10.15),box([60,20,2],[0,-31.45,-10.6]))
 shell=difference(shell,flat,cavity,window,usb,neck,rear_seat)
 screws=[(0,20),(-14.14,-14.14),(14.14,-14.14)]
 cover=difference(cylinder(22.5,-11,-10.2),box([60,20,2],[0,-31.4,-10.6]))
 for x,y in screws:
  hole=cylinder(1,-11.1,-10.1);hole.apply_translation([x,y,0]);recess=cylinder(1.9,-11.05,-10.5);recess.apply_translation([x,y,0]);cover=difference(cover,hole,recess)
 def add(name,mesh,role,color,basis,source_ids):
  nonlocal raw
  assert mesh.is_watertight and np.isfinite(mesh.vertices).all()
  positions=mesh.triangles.reshape(-1,3);normals=np.repeat(mesh.face_normals,3,axis=0);values=np.column_stack([positions,normals]).astype('<f4');p={'name':name,'role':role,'color':color,'material':{'roughness':.72,'metalness':.3 if role=='shell' else .1},'byteOffset':len(raw),'vertexCount':len(values),'boundsMm':mesh.bounds.tolist(),'basis':basis,'sourceIds':source_ids};raw+=values.tobytes();m['parts'].append(p);generated.append({'name':name,'vertices':len(values),'watertight':bool(mesh.is_watertight),'boundsMm':mesh.bounds.tolist(),'volumeMm3':float(mesh.volume)})
 add('case-shell',shell,'shell','#202124','dimensioned-photo-reconstruction',['case-dimension-photo','case-photo-2','case-photo-3'])
 add('rear-cover',cover,'panel','#262729','photo-estimated-acrylic-rear-cover',['case-photo-4','case-photo-5'])
 for i,(x,y) in enumerate(screws,1):
  head=cylinder(1.65,-10.95,-10.55);head.apply_translation([x,y,0]);cross=union(box([1.9,.45,.2],[x,y,-10.93]),box([.45,1.9,.2],[x,y,-10.93]));head=difference(head,cross);add(f'rear-screw-{i}',head,'fastener','#2d2d2e','photo-estimated-visible-head-no-shaft',['case-photo-4','case-photo-5'])
 (out/old['binary']).write_bytes(gzip.compress(raw,mtime=0))
 fresh=json.loads((sources/'sources.json').read_text());new_sources=[]
 for s in fresh:
  assert s['status']==200;assert sha(sources/s['file'])==s['sha256'];p=dict(s);p['id']='case-'+p['id'];p['file']='case-'+p['file'];shutil.copyfile(sources/s['file'],out/p['file']);new_sources.append(p);m['artifacts'][p['file']]=p['sha256']
 m['provenance']['sources']+=new_sources;m['provenance']['postprocess']={'file':'tools/'+Path(__file__).name,'sha256':sha(Path(__file__)),'nativeGeometryUncompressedPrefixBytes':native_bytes,'nativeGeometryPrefixSha256':hashlib.sha256(raw[:native_bytes]).hexdigest(),'method':'Retained CAD plus source-dimensioned exterior; hidden enclosure cavity/pocket, screw locations, cover thickness and optical recess remain estimates.'}
 m['method']='official-cad-with-photo-reconstructed-enclosure';m['dimensions']['case']={'sizeMm':[48,48,11.5],'bodyDiameterMm':46,'bodyDepthMm':9.5,'windowDiameterMm':33,'sourceIds':['case-dimension-photo'],'status':'manufacturer-dimensioned-exterior-estimated-interior'}
 optical=next(p for p in m['parts'] if p['name']=='native-lcd-stack');optical['color']='#12161c';optical['material']={'roughness':.32};optical['appearanceBasis']={'method':'official-photo-color-override','sourceIds':['case-photo-2','case-photo-3'],'notes':'Retained CAD light-gray optical carrier is visibly dark in exactSKU photos. This changes material only; no mesh or active-area size is altered.'}
 m['presentation']['screen']['positionMm']=[0,0,-.042];m['presentation']['screen']['basis']='Official32.4mm active disk, retained optical CAD z=-.05, image .008mm above it. Manufacturer33mm case aperture; case front z=.5 is photo-estimated, yielding .542mm image recess.'
 m['presentation']['inspectionGroups']=[{'id':'outer-case','parts':['case-shell'],'offsetMm':[0,0,18],'sourceIds':['case-photo-3','case-photo-4'],'notes':'Case separates axially for inspection. Travel is a viewing offset, not a measured assembly spacing.'},{'id':'optical-stack','parts':['native-lcd-stack','live-display'],'offsetMm':[0,0,9],'sourceIds':['official-cad'],'notes':'Keep the native optical stack and its live image rigidly together above the stationary board assembly.'},{'id':'rear-cover','parts':['rear-cover','rear-screw-1','rear-screw-2','rear-screw-3'],'offsetMm':[0,0,-12],'sourceIds':['case-photo-4','case-photo-5'],'notes':'Rear acrylic cover and visible fastener-head approximations separate together for review; exact shaft, thread, boss and disassembly sequence unknown.'}]
 m['connectorAnchors']=[{'id':'usb-c','type':'USB-C','parentPart':'usb-shell','positionMm':[-.0115430355,-20.937921524,-4.519999981],'normal':[0,-1,0],'tangent':[1,0,0],'sourceIds':['official-cad','case-photo-3','case-photo-4'],'allowConnections':False,'basis':'manufacturer-cad-mouth-photo-confirmed-external-opening','notes':'Native linked base electronics USB shell; source CAD mouth retained. The cased exactSKU photos expose USB only. H1/H2/battery are under the closed rear cover and are not declared external. Plug fit/mating depth unverified.'}]
 m['limitations']=[x for x in m['limitations'] if not x.startswith('SKU26956')]+['Case exterior dimensions and only-external-USB observation are sourced to exactSKU26956 manufacturer photos fetched2026-12-01. No manufacturer enclosureCAD found in linked resources/archive/repository. This enclosure is a source-constrained reconstruction, not original CAD.','Front rim z=.5±.3mm relative to native optical rim, internal radius21.5±.7mm, local native-neck relief, rearplate thickness.8±.3mm and its seating step, USB opening10.4×4.8±.8mm, flattened panel position-21.8±.7mm and three visible screw-head positions±1.5mm are estimates. Hidden bosses/threads/shaft lengths unknown and not invented. No plug fit or production tolerance claim.']
 m['referencePhotos']+=( [{'sourceId':s['id'],'file':s['file'],'views':'ExactSKU26956 enclosure exterior/dimensions; reference only, never a framebuffer texture.'} for s in new_sources])
 plan['presentation']=m['presentation'];plan['dimensions']=m['dimensions'];plan['connectorAnchors']=m['connectorAnchors'];plan['enclosurePostprocess']={'builder':'tools/'+Path(__file__).name,'sourceIds':[s['id'] for s in new_sources],'preserveOriginalNativeCAD':True};write(out/'model-plan.json',plan)
 manifest=json.loads((base/'source-manifest.json').read_text());manifest['sources']+=new_sources;write(out/'source-manifest.json',manifest)
 rights=(base/'SOURCE-RIGHTS.txt').read_text()+'\nNew exactSKU26956 case photos and drawing: Waveshare copyright retained. Public download does not establish a permissive redistribution license. New enclosure reconstruction is derived from those references; hidden structure is estimated.\n';(out/'SOURCE-RIGHTS.txt').write_text(rights)
 for name in [old['binary'],'model-plan.json','source-manifest.json','SOURCE-RIGHTS.txt']:m['artifacts'][name]=sha(out/name)
 write(out/'model.json',m)
 products=json.loads((a.source_root/'web/platform/catalog/products.json').read_text())['items'];idx=next(i for i,p in enumerate(products) if p['id']==id);assert products[idx]['interfaces']==[]
 write(sources/'catalog-change-plan.json',{'catalogPath':'web/platform/catalog/products.json','operations':[{'op':'test','path':f'/items/{idx}/id','value':id},{'op':'test','path':f'/items/{idx}/interfaces','value':[]},{'op':'replace','path':f'/items/{idx}/interfaces','value':[{'id':'usb-c','type':'USB-C','name':'USB-C · 电源/下载','external':True,'pins':[],'modelAnchorId':'usb-c','modelAnchorType':'USB-C','sourceIds':['product'],'notes':'Exact casedSKU manufacturer photographs show the USB opening. GPIO H1/H2 and battery socket are enclosed under the rear cover; they require disassembly.'}]}]})
 write(sources/'build-checks.json',{'id':id,'status':'source-dimensioned-enclosure-draft-needs-browser-verification','dependencies':{n:importlib.metadata.version(n) for n in ['trimesh','manifold3d','numpy']},'inputModelSha256':sha(base/'model.json'),'outputModelSha256':sha(out/'model.json'),'geometrySha256':sha(out/old['binary']),'nativeGeometryBytesRetainedUnchanged':native_bytes,'nativeGeometryPrefixSha256':hashlib.sha256(raw[:native_bytes]).hexdigest(),'generatedParts':generated,'publishedTargetsMm':{'frontDiameter':48,'bodyDiameter':46,'totalDepth':11.5,'bodyDepth':9.5,'frontApertureDiameter':33},'photoEstimatedOpticalRecessMm':.542,'frontWindowRadialMarginToActiveMm':.3,'cavityRadiusMm':21.5,'estimatedInternalNeckPocketMm':{'size':[13.9,2.0,3.75],'center':[0,-20.35,-1.725]},'notVerified':['manufacturer interior cavity and screw geometry','actual plug and keyed insertion fit','physical hardware','guest firmware']})
 print(json.dumps({'modelSha256':sha(out/'model.json'),'nativePrefixBytes':native_bytes,'addedParts':len(generated),'newBinaryBytes':len(raw)},indent=2))
if __name__=='__main__':main()
