#!/usr/bin/env python3
"""Effective-alpha label support on actual final binary/native surfaces.
No generic backing or unobserved plastic generated. Includes A180 negative flat
placement and final original-UV union checks on the unchanged manufacturer mesh.
"""
import argparse,hashlib,json,math
from pathlib import Path
import numpy as np,trimesh
from PIL import Image
import importlib.util
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('rebuild46',ROOT/'tools/rebuild-accessory-batch46.py');b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def support_for(label,id):
 n=label['id']
 if n.startswith('pcb-unknown'):return 'pcb-touch'if'touch'in n else'pcb-main'
 if n=='power-pcb-original-front'or n=='power-board-original-paper':return 'pcb-main'
 if n=='red-panel-original-face':return 'red-bottom-panel'
 if n.startswith('grove-')or n in ['switch-original-paper','expansion-original-guide','base-original-paper']:return 'case-battery-tray'
 if n in ['gps-side-original-paper','pps-side-original-paper']:return 'case-open-frame'
 if n in ['pcb-known-white-coating','m5go-original-ink']:return 'pcb-main'
 if n=='battery-original-foil':return 'functional-500mah-pack'
 if n.startswith('side-original-stackchan-paper-'):return 'native-mainbody'
 for suffix in ['-source-face','-original-face','-actual-top']:
  if n.endswith(suffix):return n[:-len(suffix)]
 raise ValueError('Unmapped specific support '+n)
def fraction(mesh,label,alpha,grid=19):
 rotation=b.three_xyz_rotation(label['geometry']['rotation']);center=np.array(label['geometry']['centerMm']);m=mesh.copy();m.vertices=(m.vertices-center)@rotation;w,h=label['geometry']['sizeMm'];pixels=np.asarray(alpha);tested=supported=0;gaps=[]
 for x in np.linspace(-.49*w,.49*w,grid):
  for y in np.linspace(-.49*h,.49*h,grid):
   px=round((x/w+.5)*(alpha.width-1));py=round((.5-y/h)*(alpha.height-1))
   if pixels[py,px]<192:continue
   tested+=1;hits=b.vertical_hits(m,[x,y]);hits=hits[hits<=.005]
   if len(hits):
    gap=-float(hits.max());gaps.append(gap)
    if gap<=.08:supported+=1
 return {'tested':tested,'supported':supported,'fraction':supported/tested if tested else 0,'maxGapMm':max(gaps)if gaps else None}
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--write',action='store_true');a=ap.parse_args();allrows=[]
 for id in b.IDS:
  folder=ROOT/'web/platform/assets'/id;meta=json.load(open(folder/'model.json'));plan=json.load(open(folder/'model-plan.json'));binary=np.frombuffer((folder/'geometry.bin').read_bytes(),dtype='<f4');meshes={}
  for part in meta['parts']:
   values=binary[part['byteOffset']//4:part['byteOffset']//4+part['vertexCount']*6].reshape(-1,6);verts=values[:,:3];meshes[part['name']]=trimesh.Trimesh(vertices=verts,faces=np.arange(len(verts)).reshape(-1,3),process=False)
  tubeRows=[]
  for recipe in plan['geometryRecipes']:
   if recipe['geometry']['type']!='tube-path':continue
   mesh=meshes[recipe['id']];points=np.asarray(recipe['geometry']['pointsMm']);start=points[:-1];direction=np.diff(points,axis=0);length2=(direction*direction).sum(1);centers=mesh.triangles_center;normals=mesh.face_normals;dots=[]
   for first in range(0,len(centers),128):
    c=centers[first:first+128];delta=c[:,None,:]-start[None,:,:];t=np.clip((delta*direction[None,:,:]).sum(2)/length2[None,:],0,1);closest=start[None,:,:]+t[:,:,None]*direction[None,:,:];dist=((c[:,None,:]-closest)**2).sum(2);idx=dist.argmin(1);radial=c-closest[np.arange(len(c)),idx];radial/=np.linalg.norm(radial,axis=1)[:,None];dots.extend((radial*normals[first:first+len(c)]).sum(1).tolist())
   assert min(dots)>0 and np.median(dots)>.9,(id,recipe['id'],min(dots),float(np.median(dots)))
   tubeRows.append({'id':recipe['id'],'triangleCount':len(dots),'minimumOutwardRadialNormalDot':min(dots),'medianOutwardRadialNormalDot':float(np.median(dots)),'status':'outward original path/radius preserved; derived wire triangles only'})
  rows=[]
  for label in meta['derivedParts']:
   if label['kind']!='label':continue
   support=support_for(label,id);alpha=Image.open(folder/label['texture']).convert('RGBA').getchannel('A');record=fraction(meshes[support],label,alpha);assert record['tested']>0 and record['fraction']>=.975,(id,label['id'],support,record);rows.append({'label':label['id'],'specificSupport':support,'textureSha256':digest(folder/label['texture']),**record})
  patches=[]
  for patch in plan['surfacePatches']:
   carrier=meshes[patch['id']].copy();support=meshes[patch['supportPart']].copy()
   if patch.get('projection')=='xz':
    transform=trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0]);carrier.apply_transform(transform);support.apply_transform(transform)
   sign=1 if patch['side']=='front'else-1;errors=[]
   for center in carrier.triangles_center:
    hits=b.vertical_hits(support,center[:2]);assert len(hits),(id,patch['id'],'projected carrier outside actual support')
    source=hits.max()if sign==1 else hits.min();errors.append(abs(float(sign*(center[2]-source))-.015))
   assert errors and max(errors)<.001,(id,patch['id'],max(errors))
   patches.append({'id':patch['id'],'specificSupport':patch['supportPart'],'projection':patch.get('projection','xy'),'triangleCentersChecked':len(errors),'maxOffsetErrorMm':max(errors),'actualSurfaceOffsetMm':.015,'status':'actual outer source triangles only; unchanged full original photoUV, no generic supporting solid'})
  negative=[];unions=[]
  if id.endswith('a180'):
   native=meshes['native-mainbody'];base=Image.open(folder/'side-paper-uv-reference.webp').convert('RGBA').getchannel('A')
   for sgn in [-1,1]:
    label={'id':'rejected-flat-'+str(sgn),'geometry':{'sizeMm':[6,43],'centerMm':[sgn*27.015,-28,41.9],'rotation':[0,sgn*math.pi/2,sgn*math.pi/2]}};r=fraction(native,label,base);assert r['fraction']<.3;negative.append({'placement':label,**r,'status':'rejected; no guessed backing added'})
    files=[folder/('side-original-stackchan-paper-'+str(sgn)+suffix+'.webp')for suffix in['','-recess']];union=np.maximum.reduce([np.asarray(Image.open(f).convert('RGBA').getchannel('A'))for f in files]);expected=np.asarray(base);mask=expected>=192;ratio=float((union[mask]>=192).mean());assert ratio>=.9999;unions.append({'side':sgn,'files':[f.name for f in files],'coveredEffectiveOriginalUvFraction':ratio,'method':'Union of separately native-triangle-clipped alpha fragments versus complete unchanged sourceUV reference; no original source print cropped/repositioned.'})
  record={'schemaVersion':'1','id':id,'modelSha256':digest(folder/'model.json'),'geometrySha256':digest(folder/'geometry.bin'),'planSha256':digest(folder/'model-plan.json'),'method':'19x19 effectivealpha>=192 at exact labelEuler XYZ; rays against only specific actual final binary/native support. Gap<=0.08mm,>=97.5percent. No added unknown backing.','labels':rows,'projectedSurfacePatches':patches,'derivedTubeNormals':tubeRows,'tubeNormalCriterion':'Positive outward radial dot and median>0.9. Nearest-polyline radial at bent/spiral endpoints is not an angular-accuracy requirement; straight-axis fixture distinguishes inward winding independently.','negativeA180FlatPlacement':negative,'a180OriginalUvUnion':unions,'status':'passed'}
  if a.write:
   dest=ROOT/'docs/platform/evidence'/id/'surface-support.json';dest.parent.mkdir(parents=True,exist_ok=True);dest.write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
  allrows.append(record);print(json.dumps({'id':id,'labelCount':len(rows),'actualSurfacePatches':len(patches),'minimumSupportedFraction':min(r['fraction']for r in rows),'negativeCases':len(negative),'status':'passed'}),flush=True)
if __name__=='__main__':main()
