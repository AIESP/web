#!/usr/bin/env python3
"""Source-bound INK4 rear aperture and print; preserve original CAD/binary bytes."""
import argparse,copy,hashlib,json,math
from pathlib import Path
import numpy as np
import trimesh
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--baseline',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
sha=lambda b:hashlib.sha256(b).hexdigest()
def write(path,obj):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
base=a.baseline;out=a.output;assert not out.exists(),'Use a new output directory; existing proposals are immutable.'
oldBytes=(base/'model.json').read_bytes();assert sha(oldBytes)=='02c13ded8e10e351d861eb9e002d848f3d2327bfd79bbf4c46b7718a3947fbe1';original=json.loads(oldBytes);model=copy.deepcopy(original);raw=(base/model['binary']).read_bytes();assert sha(raw)=='5cf0143016ab987794ac29fcf582860b7288f61f3569fc4cd1233ed25213a626'
photoBytes=(base/'reference-front-back.png').read_bytes();assert sha(photoBytes)=='b9f39effc7ad46533e4faadac754dbbea77b4e4afc7ba8f516003c9f94f63e08'
photo=np.asarray(Image.open(base/'reference-front-back.png').convert('RGBA'));assert photo.shape[:2]==(599,664)
# Independent manufacturer orthographic illustration, rear cover inner grey boundary.
panel=[386,7,655,471];cover=next(t for t in model['parts'] if t['name']=='back-cover');b=np.asarray(cover['boundsMm']);width,height=b[1,0]-b[0,0],b[1,1]-b[0,1]
def mm(px,py):return [float(b[1,0]-(px-panel[0])*width/(panel[2]-panel[0])),float(b[1,1]-(py-panel[1])*height/(panel[3]-panel[1]))]
crop=photo[45:75,420:450,:3];ys,xs=np.where(crop.max(2)<80);centerPx=[float(xs.mean()+420),float(ys.mean()+45)];center=mm(*centerPx);diameterPx=math.sqrt(4*len(xs)/math.pi);diameterMm=diameterPx*(width/(panel[2]-panel[0])+height/(panel[3]-panel[1]))/2
# Round to the evidence precision; no mechanical fit or electrical identity inferred.
radius=round(diameterMm/2,2)
originalCover=copy.deepcopy(cover);data=np.frombuffer(raw,dtype='<f4',offset=cover['byteOffset'],count=cover['vertexCount']*6).reshape(-1,6);mesh=trimesh.Trimesh(data[:,:3],np.arange(len(data)).reshape(-1,3),process=True);assert mesh.is_watertight
cutter=trimesh.creation.cylinder(radius=radius,height=4,sections=64);cutter.apply_translation([*center,float(b[:,2].mean())]);repaired=trimesh.boolean.difference([mesh,cutter],engine='manifold');assert repaired.is_watertight and mesh.volume>repaired.volume>0
vertices=repaired.vertices[repaired.faces].reshape(-1,3);normals=np.repeat(repaired.face_normals,3,axis=0);added=np.concatenate([vertices,normals],axis=1).astype('<f4').tobytes();newRaw=raw+added;assert newRaw[:len(raw)]==raw
cover.update(byteOffset=len(raw),vertexCount=len(vertices),boundsMm=[vertices.min(0).tolist(),vertices.max(0).tolist()],basis='photo-measurement',sourceIds=['manufacturer-cad','front-back'],notes='Manufacturer CAD body retained; photo-derived unlabeled rear opening is a local Boolean export variant. Original full native triangle bytes remain in the unchanged binary prefix/source.stl. Aperture purpose/depth/inner hardware and revision-specific fit unknown; no RESET/BOOT/control/graph mapping.')
# Isolate only the bright source ink, never project its grey background or entire rear photo.
rect=[464,200,579,279];image=photo[rect[1]:rect[3],rect[0]:rect[2],:3].astype(float);strength=np.clip((image.min(2)-214)/(233-214),0,1);ink=np.empty((*image.shape[:2],4),np.uint8);ink[:,:,:3]=[238,238,242];ink[:,:,3]=np.round(strength*255).astype(np.uint8)
assert (ink[:,:,3]>127).sum()>300 and (ink[:,:,3]>0).sum()<ink.shape[0]*ink.shape[1]*.7
payload=out/'payload/web/platform/assets/metalio-ink4';payload.mkdir(parents=True);Image.fromarray(ink).save(payload/'rear-source-print.png')
centerPrint=mm((rect[0]+rect[2])/2,(rect[1]+rect[3])/2);size=[(rect[2]-rect[0])*width/(panel[2]-panel[0]),(rect[3]-rect[1])*height/(panel[3]-panel[1])]
model['derivedParts'].append({'id':'rear-source-print','kind':'label','basis':'photo-measurement','sourceIds':['front-back'],'texture':'rear-source-print.png','geometry':{'sizeMm':size,'centerMm':[*centerPrint,float(b[0,2]-.005)],'rotation':[0,math.pi,0]},'notes':'White manufacturer print extracted from fixed exact-SKU rear illustration, with transparent background; dimensions/position are image estimates, not a separate paper label. Rendering offset 0.005mm; no static screen content.'})
rearGroup=next(g for g in model['presentation']['inspectionGroups'] if g['id']=='rear-cover');rearGroup['parts'].append('rear-source-print')
model['provenance']['rearVisibleRepair']={'generator':'tools/repair-cloudzao-ink4-rear-visible-20261202.py','beforeModelSha256':sha(oldBytes),'originalGeometryPrefixSha256':sha(raw),'originalGeometryPrefixBytes':len(raw),'originalBackCoverPart':originalCover,'method':'Local source-photo aperture variant appended after unchanged binary prefix; all other native parts retain exact offsets/counts/bytes. White source print isolated independently.','physicalAssemblyVerified':False}
model['limitations'][0]='厂家原始STL及所有原始三角形字节仍完整保留；当前背盖渲染使用另行追加的照片小孔裁切变体，其余CAD组件与原装配坐标不变。STL无显式单位，按屏幕与产品图的毫米解释。'
model['limitations'].append('背面未标用途小孔及白色印刷按固定官方正背示意图估计，孔位约±0.6mm、孔径约±0.35mm；不证明实物深度、内部器件、GPIO0/RESET/BOOT或制造插合。原始照片/CAD无隐藏层叠依据。')
model['artifacts']['geometry.bin']=sha(newRaw);model['artifacts']['rear-source-print.png']=sha((payload/'rear-source-print.png').read_bytes());(payload/'geometry.bin').write_bytes(newRaw);write(payload/'model.json',model)
plan=json.loads((base/'model-plan.json').read_text());plan['parts']=copy.deepcopy(model['parts']);plan['presentation']=copy.deepcopy(model['presentation']);plan['derivedParts']=copy.deepcopy(model['derivedParts']);plan['limitations']=copy.deepcopy(model['limitations']);plan['rearVisibleRepair']=copy.deepcopy(model['provenance']['rearVisibleRepair']);write(payload/'model-plan.json',plan)
measurement={'sourceId':'front-back','sourceSha256':sha(photoBytes),'panelPixels':panel,'panelModelBoundsMm':b.tolist(),'holeDarkThresholdRgbMax':80,'holePixelCenter':centerPx,'holeDarkPixelArea':len(xs),'holeEquivalentDiameterPixels':diameterPx,'holeCenterMm':center,'holeRadiusMm':radius,'positionUncertaintyMm':.6,'diameterUncertaintyMm':.35,'function':'unknown; no graph/control/electrical mapping','logoCropPixels':rect,'logoAlphaExtraction':'clip((minRGB-214)/19,0,1); RGB [238,238,242], source-only bright ink','logoSizeMm':size,'logoCenterMm':centerPrint,'csg':{'beforeVolumeMm3':mesh.volume,'afterVolumeMm3':repaired.volume,'removedVolumeMm3':mesh.volume-repaired.volume,'unchangedBinaryPrefixBytes':len(raw),'appendedBytes':len(added),'boundsDeltaMm':float(np.abs(np.asarray(cover['boundsMm'])-b).max())},'physicalAssemblyVerified':False}
write(out/'source-measurements.json',measurement);files=[]
for f in sorted(payload.iterdir()):
 old=base/f.name;files.append({'path':'web/platform/assets/metalio-ink4/'+f.name,'payload':str(f.relative_to(out)),'beforeSha256':sha(old.read_bytes()) if old.exists() else None,'afterSha256':sha(f.read_bytes()),'bytes':f.stat().st_size})
write(out/'change-plan.json',{'id':'metalio-ink4','scope':'Rear visible missing source print and one unlabeled rear aperture; original full CAD and binary prefix retained. No electrical/control changes.','files':files,'remaining':['Actual screen module/glass/AA stack, fastening, complete PCB mounting and inner aperture hardware remain unknown.','Exact hole size/position/revision only photo-estimated. No RESET/BOOT identity assigned.','Full physical assembly/calibration remains false.']});print(json.dumps({'id':'metalio-ink4','modelSha256':sha((payload/'model.json').read_bytes()),'holeCenterMm':center,'holeRadiusMm':radius,'appendedBytes':len(added),'removedVolumeMm3':mesh.volume-repaired.volume}))
