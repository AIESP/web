#!/usr/bin/env python3
"""Every actually mapped opaque photo texel via exact exported UV triangles and carrier faces."""
import argparse,json,pathlib,numpy as np,shapely
from PIL import Image
from shapely.geometry import Polygon
P=argparse.ArgumentParser();P.add_argument('--scene',type=pathlib.Path,required=True);P.add_argument('--receipt',type=pathlib.Path,required=True);a=P.parse_args();scene=json.loads(a.scene.read_text());g={x['name']:x for x in scene['geometry']};states={x['name']:x for x in scene['variants']['original']};records=[]
def geometry(name):
 q=g[name];v=np.array(q['vertices']).reshape(-1,3);M=np.array(states[name]['matrixWorld']).reshape(4,4).T;w=(np.c_[v,np.ones(len(v))]@M.T)[:,:3];idx=np.array(q['index']if q['index']is not None else range(len(v))).reshape(-1,3);return q,w,idx
bindings=[('own-black-main-source-face','pcb-main',2,1,1.6),('own-white-main-source-face','pcb-main',2,-1,0),('own-main-electrolytic-source-print','own-main-electrolytic-aluminium-lid',2,1,7.92),('own-drf-actual-shield-print','own-drf-source-stepped-rf-shield',2,1,9.6),('own-green-adapter-source-face','pcb-green-adapter',2,1,6.4),('own-side-com-zigbee-paper','own-comx-black-open-frame',0,-1,-27)]
for n,z in [('source-main-inductor',4.1),('source-main-regulator-package',2.75),('source-main-diode-a',2.85),('source-main-diode-b',2.85)]:bindings.append((n+'-source-top',n,2,1,z))
for n,z in [('linear-regulator',8),('small-inductor',8.3),('small-regulator',7.3),('status-driver',7.2)]:bindings.append(('own-adapter-'+n+'-actual-top','own-adapter-'+n,2,1,z))
for name in list(g):
 if name.startswith('own-black-main-source-face-island-'):bindings.append((name,'pcb-main',2,1,1.6))

for name,carrier,axis,normal,plane in bindings:
 q,v,idx=geometry(carrier);tri=v[idx];n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);n/=np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-30);chosen=tri[(normal*n[:,axis]>.999)&(np.max(abs(tri[:,:,axis]-plane),axis=1)<1e-5)];projection=[i for i in range(3)if i!=axis];region=shapely.union_all([Polygon(t[:,projection])for t in chosen]);assert region.is_valid and not region.is_empty
 q,pos,idx=geometry(name);uv=np.array(q['uv']).reshape(-1,2);texture=states[name]['material']['map'];assert texture['uvMatrix']==[1,0,0,0,1,0,0,0,1]and texture['flipY'];im=Image.open(a.scene.parent/'textures'/f"{texture['id']}.png").convert('RGBA');alpha=np.array(im)[:,:,3];alphaThreshold=states[name]['material']['alphaTest'];effectiveAlpha=alpha if(states[name]['material']['transparent']or alphaThreshold>0)else np.full_like(alpha,255);threshold=max(1,int(np.ceil(alphaThreshold*255)))if alphaThreshold>0 else 128;ys,xs=np.where(effectiveAlpha>=threshold);samples=np.c_[(xs+.5)/im.width,1-(ys+.5)/im.height];uvRegion=shapely.union_all([Polygon(t)for t in uv[idx]]);used=shapely.covers(uvRegion,shapely.points(samples));expected=set((ys[used]*im.width+xs[used]).tolist());mapped={}
 for i in idx:
  u=uv[i];den=np.linalg.det(np.c_[u,np.ones(3)]);assert den!=0
  # Evaluate actual finite triangle UV, retaining exact f32 correspondence; no global fit.
  x0=max(0,int(np.ceil(u[:,0].min()*im.width-.5)));x1=min(im.width-1,int(np.floor(u[:,0].max()*im.width-.5)));y0=max(0,int(np.ceil((1-u[:,1].max())*im.height-.5)));y1=min(im.height-1,int(np.floor((1-u[:,1].min())*im.height-.5)))
  if x1<x0 or y1<y0:continue
  yy,xx=np.mgrid[y0:y1+1,x0:x1+1];mask=effectiveAlpha[yy,xx]>=threshold;xx=xx[mask];yy=yy[mask]
  px=np.c_[(xx+.5)/im.width,1-(yy+.5)/im.height,np.ones(len(xx))];bary=px @ np.linalg.inv(np.c_[u,np.ones(3)]);inside=(bary>=0).all(axis=1)&(bary<=1).all(axis=1)
  for pixel,point in zip((yy[inside]*im.width+xx[inside]).tolist(),bary[inside] @ pos[i]):
   if pixel in mapped:assert np.max(abs(mapped[pixel]-point))<1e-9
   mapped[pixel]=point
 missing=expected-set(mapped);assert not missing,(name,'opaque mapped centers missed',len(missing))
 # A zero-area source triangle boundary can share texels; no support buffer or dilation is used.
 points=np.array(list(mapped.values()));covered=shapely.covers(region,shapely.points(points[:,projection]));bad=int((~covered).sum());assert bad==0,(name,bad)
 records.append(dict(surface=name,carrier=carrier,textureSize=[im.width,im.height],materialOpaqueIgnoresSourceAlpha=not(states[name]['material']['transparent']or alphaThreshold>0),actuallyMappedOpaqueTexelCenters=len(mapped),unsupported=bad,carrierFacingAxis=axis,carrierFacingPlaneMm=[float(chosen[:,:,axis].min()),float(chosen[:,:,axis].max())],actualCarrierTriangleCount=len(chosen),actualSurfaceTriangleCount=len(idx),method='Every opaque texel center inside actual finite UVtriangles mapped by that exact actual barycentric UV/world correspondence; exact carrier triangle union containment, no supportbuffer/tolerance dilation.'))
a.receipt.parent.mkdir(parents=True,exist_ok=True);a.receipt.write_text(json.dumps(dict(modelSha256=scene['modelSha256'],method='Actual full source photo textures clipped by exact exported UV geometry, not all unused full-image pixels. Halftexel centers, no skippedmappedcenter, no fit or shrink.',surfaces=records,totalOpaqueTexels=sum(r['actuallyMappedOpaqueTexelCenters']for r in records),unsupported=0),indent=2)+'\n');print(sum(r['actuallyMappedOpaqueTexelCenters']for r in records))
