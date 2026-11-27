#!/usr/bin/env python3
"""Rebuild five exact-SKU measurement accessories from retained, hashed inputs.

No network; no shared catalog writes. Native shell components use rigid
translation only. Photo-estimated terminals and bounded UNKNOWN internals are
separate parts. Nothing here implements I2C or real measurement behavior.
"""
import argparse,hashlib,json,math,shutil
from pathlib import Path
import numpy as np
import trimesh
import cadquery as cq
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-ammeter-u086','m5stack-unit-voltmeter-u087','m5stack-unit-ina226-10a-u200','m5stack-unit-ina226-1a-u200-1a','m5stack-unit-ac-measure-u164']
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def mesh(q):
 v,f=q.val().tessellate(.035,.15);return trimesh.Trimesh(vertices=np.array([[p.x,p.y,p.z]for p in v]),faces=np.array(f),process=True)
def box(w,h,d,x=0,y=0,z=0,r=0):
 q=cq.Workplane('XY').box(w,h,d,centered=(True,True,False))
 if r:q=q.edges('|Z').fillet(r)
 return q.translate((x,y,z))
def cyl(r,d,x=0,y=0,z=0):return cq.Workplane('XY').circle(r).extrude(d).translate((x,y,z))
def build(id,out):
 src=ROOT/'web/platform/assets'/id;plan=json.load(open(src/'model-plan.json'));sku=plan['sku'];out=Path(out);out.mkdir(parents=True,exist_ok=True)
 for r in plan['retainedSources']:
  assert sha(src/r['file'])==r['sha256'],'Retained input changed: '+r['file']
  if out.resolve()!=src.resolve():shutil.copyfile(src/r['file'],out/r['file'])
 if out.resolve()!=src.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 parts=[];buffers=[];derived=[];textures=[];checks=[];offset=0
 def add(name,q,role,color,sourceIds,basis='image-measurement',**extra):
  nonlocal offset
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);values=np.concatenate([m.vertices[m.faces],m.vertex_normals[m.faces]],axis=2).reshape(-1,6).astype('<f4');buffers.append(values.tobytes());parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=offset,vertexCount=len(values),boundsMm=m.bounds.tolist(),**extra));offset+=values.nbytes;return m,values
 chunks=trimesh.load(src/'source.stl').split(only_watertight=False);assert len(chunks)==4
 selected=[(0,'shell-back'),(2,'shell-front')]if sku in ['U086','U087']else[(2,'shell-back'),(0,'shell-front')]if sku in ['U200','U200-1A']else[(3,'shell-back'),(0,'shell-front')]
 for idx,name in selected:
  m=chunks[idx].copy();m.apply_translation([0,-28,8]);_,v=add(name,m,'shell','#e5e5d9',['manufacturer-cad'],'manufacturer-cad',sourceComponent=idx);error=float(abs(v[:,:3]-m.vertices[m.faces].reshape(-1,3)).max());checks.append(dict(part=name,sourceComponent=idx,errorMm=error,toleranceMm=.05,**{'pass':error<=.05}))
 def label(name,photo,crop,size,center,rotation=(0,0,0),radius=8):
  raw=next(src.glob('reference-photo-'+str(photo)+'.*'));im=Image.open(raw).convert('RGBA').crop(crop);a=Image.new('L',im.size,0);ImageDraw.Draw(a).rounded_rectangle([0,0,im.width-1,im.height-1],radius=radius,fill=255);im.putalpha(a);im.save(out/(name+'.webp'),lossless=True);derived.append(dict(id=name,kind='label',texture=name+'.webp',geometry=dict(sizeMm=size,centerMm=center,rotation=list(rotation)),basis='image-measurement',sourceIds=['photo-'+str(photo),'manufacturer-cad'],notes='Target SKU paper-only photo crop. Native paper pocket constrains location/size; the exact target photo shows continuous front paper over the isolation window and back paper over the side contact-tab channels. Hidden support/deformation unknown. No complete PCB or generated circuit print.'))
  textures.append(dict(file=name+'.webp',sourceId='photo-'+str(photo),cropXYXY=crop,physicalSizeMm=size,centerMm=center,rotation=list(rotation),alpha='Rounded paper edge; excludes case background, mounting holes, screws and connectors',method='Deterministic independent target-SKU paper crop; no full-product photo or generated labels'))
 label('front-paper',plan['front'],plan['frontCrop'],[15.9,26.9],[0,2.3,7.815],radius=round((plan['frontCrop'][2]-plan['frontCrop'][0])*1.25/15.9))
 label('back-paper',plan['back'],plan['backCrop'],[16.0,36.0],[0,7,.185],(0,math.pi,0),radius=1)
 # Visible contact tabs flank the back label. Their hidden continuation is unknown.
 for n,x in enumerate([-9.2,9.2]):
  add('back-contact-tab-'+str(n),box(1.05,4.0,.10,x,21.0,-.015),'contact','#a07830',['photo-'+str(plan['back'])],material=dict(metalness=.65,roughness=.4),notes='Two visible tab faces only; length/depth approximate, no hidden copper route or net identity inferred.')
 # Exactly one visible screw, with target-photo drive style; no invented threads.
 head=cyl(1.7,.40,y=-16,z=.05)
 if sku in ['U086','U087']:
  head=head.cut(box(2.1,.45,.25,y=-16,z=.04)).cut(box(.45,2.1,.25,y=-16,z=.04));drive='cross'
 else:head=head.cut(cq.Workplane('XY').polygon(6,1.5).extrude(.25).translate((0,-16,.04)));drive='hex'
 add('rear-screw-head',head,'fastener','#afb3ad',['photo-'+str(plan['back'])],material=dict(metalness=.75,roughness=.3),notes='One '+drive+' drive head visible in this SKU photo; exact screw standard, shaft and hidden support remain unknown.')
 # 3.96mm-pitch 4P male header: actual open mouth, separate pins, roof slots and floor.
 # Its envelope is constrained by each target photo/spec; internal depth estimated.
 top=10.3 if sku=='U164'else 10.2;rearY=19.5;frontY=28.0;h=top-2.2
 terminal=box(17.2,frontY-rearY,h,y=(frontY+rearY)/2,z=2.2,r=.20)
 terminal=terminal.cut(box(15.6,frontY-rearY+.3,h-1.6,y=(frontY+rearY)/2+.4,z=3.0))
 for x in [-5.94,-1.98,1.98,5.94]:
  # Rounded floor reliefs stop short of the fixed rear wall.
  groove=cq.Workplane('XZ').center(x,3.05).circle(1.45).extrude(-7.9).translate((0,rearY+.7,0));terminal=terminal.cut(groove)
  terminal=terminal.cut(box(2.7,1.35,1.4,x,21.0,top-1.1))
 add('vh396-header',terminal,'connector','#f18a31',['photo-'+str(plan['front']),'photo-2','official-docs'],notes='Orange fixed male 3.96mm-pitch 4P open header reconstructed from this SKU photos. Four 3.96mm pitch contacts and roof windows; hidden cavity and wall sizes estimated, not manufacturer connector CAD.')
 for n,x in enumerate([-5.94,-1.98,1.98,5.94]):add('measurement-contact-'+str(n),box(.65,6.7,.65,x,24.2,4.7),'contact','#c4b77b',['photo-2'],material=dict(metalness=.8,roughness=.3),notes='Four separate visible male contacts. Exact plating/contact section and hidden board joints unknown.')
 # A single red Grove socket; exact local pin1 orientation is not established.
 rimY=-30.0 if sku in ['U200','U200-1A']else -28.0
 derived.append(dict(id='grove-host',kind='connector-visual',connectorType='HY2.0-4P',housingColor='#a51f2d',allowConnections=False,geometry=dict(centerMm=[0,rimY,4.9],rotation=[math.pi/2,0,0]),basis='image-measurement',sourceIds=['photo-0','photo-'+str(plan['front']),'official-docs'],notes='Open red host socket, 2mm contact pitch. Mating lip position and hidden mounting are estimates. Signal table is known independently; 3D pin/color mapping and connected cabling are not enabled.'))
 derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#677a6a',geometry=dict(sizeMm=[18,21,.8],centerMm=[0,2.5,4.3],labelSide='both',labelSizeMm=[14,3.5]),basis='image-measurement',sourceIds=['official-docs','photo-0'],notes='Bounded partial UNKNOWN carrier within the central cavity. Not the full board outline, silkscreen, chips, isolation slot or layout. Printed back circuit is a case sticker, not a photographed PCB.'))
 pcbParts=['pcb-main','vh396-header','grove-host']+['measurement-contact-'+str(n)for n in range(4)]
 (out/'geometry.bin').write_bytes(b''.join(buffers))
 visualDimensions=[24,56,10.2]if sku=='U086'else plan['dimensions']
 model=dict(schemaVersion='1',id=id,unit='mm',binary='geometry.bin',strideFloats=6,parts=parts,derivedParts=derived,dimensions=dict(zip(['width','height','depth'],visualDimensions),unit='mm',sourceId='photo-2'if sku=='U086'else'official-docs',basis='image-measurement'if sku=='U086'else'official'),nominalManufacturerDimensions=dict(zip(['width','height','depth'],plan['dimensions']),unit='mm',sourceId='official-docs'),sourceTransform=dict(matrixRows=[[1,0,0,0],[0,1,0,-28],[0,0,1,8],[0,0,0,1]],scale=1,selectedComponents=[dict(index=i,name=n)for i,n in selected],omittedComponents=[dict(index=i,reason='Independent print-layout duplicate, not part of this installed assembly')for i in range(4)if i not in [q[0]for q in selected]],nativeComponentBounds=[dict(index=i,boundsMm=m.bounds.tolist(),triangles=len(m.faces))for i,m in enumerate(chunks)]),presentation=dict(bodySizeMm=visualDimensions,inspectionGroups=[dict(id='front-cover',parts=['shell-front','front-paper'],offsetMm=[0,0,22],sourceIds=['manufacturer-cad','photo-0'],notes='Inspection separation only; printed paper remains rigid with its native cover.'),dict(id='back-cover',parts=['shell-back','back-paper','rear-screw-head','back-contact-tab-0','back-contact-tab-1'],offsetMm=[0,0,-20],sourceIds=['manufacturer-cad','photo-'+str(plan['back'])],notes='Back case, printed circuit sticker, visible tabs and screw stay together; hidden mechanical attachment remains unknown.'),dict(id='pcb-assembly',parts=pcbParts,offsetMm=[0,0,8],sourceIds=['photo-0','official-docs'],notes='Partial unknown board and terminals move rigidly for inspection; no claim of exact hidden mounting, routed PCB or assembly procedure.')]),connectorAnchors=[dict(id='grove-host',type='HY2.0-4P',centerMm=[0,rimY,4.9],outwardNormal=[0,-1,0],allowConnections=False,pinOrderStatus='unknown local pin1/color insertion mapping',sourceIds=['photo-0','official-docs']),dict(id='measurement-header',type='3.96mm-4P',centerMm=[0,28,6.2],outwardNormal=[0,1,0],allowConnections=False,pinOrderStatus='unknown per-contact 3D routing; no connected cables',sourceIds=['photo-'+str(plan['front'])])],textures=textures,referencePhotos=[dict(sourceId='photo-'+str(n),file=next(src.glob('reference-photo-'+str(n)+'.*')).name,view=v)for v,n in [('front',plan['front']),('back',plan['back']),('oblique',0)]],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=plan['officialHardwareCommit'],cadStatus='exact-SKU native shells; photo-estimated terminals and partial unknown board',sources=plan['sources'],sourceLicense='MIT source hardware CAD; exact photographs have no independently verified open redistribution license and are not relicensed as project MIT.'),limitations=plan['limitations'])
 model['artifacts']={p.name:sha(p)for p in sorted(out.iterdir())if p.is_file()and p.name not in ['model.json','verification.json']};write(out/'model.json',model)
 return dict(id=id,modelSha256=sha(out/'model.json'),geometrySha256=sha(out/'geometry.bin'),cadFidelity=checks,dimensionsScope='Actual Three.js complete-assembly bounds must include paper, pins and sockets. U086 official 8mm is an unresolved source conflict with the pictured protruding terminal; never report raw shell-only acceptance as complete size.',status='source-backed partial visual-only; no guest/browser/real-hardware verification',limitations=plan['limitations'])
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('id',choices=IDS+['all']);p.add_argument('--output',type=Path,required=True);p.add_argument('--write-evidence',action='store_true');a=p.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  e=build(id,a.output/id)
  if a.write_evidence:write(ROOT/'docs/platform/evidence'/id/'verification.json',e)
  print(id,e['geometrySha256'])
if __name__=='__main__':main()
