#!/usr/bin/env python3
"""Check actual exported UV paper samples against their named support surfaces."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np,trimesh
from PIL import Image
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--scenes',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
def distances(surface,origins,direction):
 triangles=surface.vertices[surface.faces];v0=triangles[:,0];edge1=triangles[:,1]-v0;edge2=triangles[:,2]-v0;h=np.cross(direction,edge2);det=np.einsum('ij,ij->i',edge1,h);inv=np.divide(1.,det,out=np.zeros_like(det),where=np.abs(det)>1e-10);dist={}
 for i,origin in enumerate(origins):
  s=origin-v0;u=np.einsum('ij,ij->i',s,h)*inv;q=np.cross(s,edge1);v=q@direction*inv;t=np.einsum('ij,ij->i',edge2,q)*inv;good=(np.abs(det)>1e-10)&(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(t>=-1e-7)
  if good.any():dist[i]=float(t[good].min())
 return dist
results=[]
for path in sorted(a.scenes.glob('m5stack-*.json')):
 data=json.loads(path.read_text());geometries={g['id']:g for g in data['geometry']};parts={p['name']:p for p in data['variants']['original']}
 def mesh(part):
  g=geometries[part['id']];v=np.array(g['vertices']).reshape(-1,3);ix=np.array(g['index']).reshape(-1,3)if g['index']else np.arange(len(v)).reshape(-1,3);m=trimesh.Trimesh(v,ix,process=False);m.apply_transform(np.array(part['matrixWorld']).reshape(4,4).T);return m
 report=[]
 for name,p in parts.items():
  if not name.endswith('paper'):continue
  if name=='front-paper':support='cover-front'
  elif name=='hat-paper':support='hat-print-carrier'if'hat-print-carrier'in parts else'hat-bottom'
  elif name=='back-paper':support='housing-main'if'housing-main'in parts else'housing-back'
  elif name=='voice-paper':support='voice-print-carrier'if'voice-print-carrier'in parts else'housing-main'
  else:support='housing-main'
  geometry=geometries[p['id']];v=np.array(geometry['vertices']).reshape(-1,3);lo,hi=v.min(0),v.max(0);transform=np.array(p['matrixWorld']).reshape(4,4).T;normal=transform[:3,:3]@np.array([0.,0.,1.]);texture=p['material']['map'];prepared=a.scenes/'textures'/(texture['id']+'.png');image=Image.open(prepared if prepared.exists()else texture['sourceFile']).convert('RGBA');origins=[];sampleUV=[]
  # Select actual alpha, including edge-adjacent points; skipped cutouts stay skipped.
  for y in [.04,.16,.32,.5,.68,.84,.96]:
   for x in [.04,.16,.32,.5,.68,.84,.96]:
    if image.getpixel((min(image.width-1,int(x*image.width)),min(image.height-1,int((1-y)*image.height))))[3]<128:continue
    point=lo+(hi-lo)*[x,y,0];origins.append((transform@np.r_[point,1])[:3]);sampleUV.append([x,y])
  origins=np.array(origins);dist=distances(mesh(parts[support]),origins,-normal)
  bad=[dict(sample=i,uv=sampleUV[i],worldPointMm=origins[i].tolist(),inwardDistanceMm=dist.get(i))for i in range(len(origins))if i not in dist or dist[i]>.1]
  result=dict(paper=name,support=support,opaqueSamples=len(origins),alphaPixelsSha256=hashlib.sha256(image.tobytes()).hexdigest(),maxInwardDistanceMm=max(dist.values())if dist else None,unresolvedSamples=bad,status='passed'if not bad else'review-required')
  if support.endswith('print-carrier'):
   cad='hat-bottom'if name=='hat-paper'else'housing-main';backing=distances(mesh(parts[cad]),origins,-normal)
   result['carrierBacking']=dict(sourcePhoto='photo-2'if name=='hat-paper'else'photo-7',underlyingCad=cad,estimatedFilmThicknessMm=.10,castDistanceToCadMm={str(i):backing.get(i)for i in range(len(origins))},missingCadSamples=len(origins)-len(backing),interpretation='Photographed continuous print spans native CAD openings. Thin film is a display estimate; underlying real backing/attachment is unknown. This test certifies neither unsupported-film mechanics nor hidden plastic.')
  report.append(result)
 results.append(dict(id=data['id'],modelSha256=data['modelSha256'],papers=report))
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(dict(schemaVersion='1',method='Actual Three-exported plane transform/UV and source alpha;49 grid locations, cast inward to named CAD/derived support.0.1mm maximum gap. Numeric samples complement side-view review; unsampled pixels and optical fit remain unverified.',results=results),indent=2)+'\n')
for r in results:
 for p in r['papers']:print(r['id'],p['paper'],p['status'],len(p['unresolvedSamples']),p['maxInwardDistanceMm'])
