#!/usr/bin/env python3
"""Independent all-texel support audit from final float32 geometry.bin and PNG.
Checks all nonzero/effective-alpha pixel centers and clamped texel corners against
the specific outward planar support triangles. No threshold-based percentage pass.
"""
import argparse,json,hashlib,math,io
from pathlib import Path
import numpy as np,trimesh,shapely
from shapely.geometry import Polygon
from shapely.ops import unary_union
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-base26-proto-k026b','m5stack-module-rs232f-m130']
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def rotation(e):
 x,y,z=e;cx,sx,cy,sy,cz,sz=math.cos(x),math.sin(x),math.cos(y),math.sin(y),math.cos(z),math.sin(z)
 return np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]]) @ np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]) @ np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])
def inspect(folder,meta,label,baseline=None):
 name=label['id'];support='pcb-main'if name.startswith('pcb-unknown')else'case-open-frame'if name=='rs232f-original-side-paper'else name[:-len('-source-face')];part=next(p for p in meta['parts']if p['name']==support);buffer=np.frombuffer((folder/'geometry.bin').read_bytes(),dtype='<f4');v=buffer[part['byteOffset']//4:part['byteOffset']//4+part['vertexCount']*6].reshape(-1,6)[:,:3];v=(v-np.array(label['geometry']['centerMm'])) @ rotation(label['geometry']['rotation']);tri=v.reshape(-1,3,3);n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);n/=np.linalg.norm(n,axis=1)[:,None];selected=tri[(n[:,2]>.995)&(tri[:,:,2].max(1)<=.005)&(tri[:,:,2].min(1)>=-.08)&(np.ptp(tri[:,:,2],axis=1)<1e-6)];assert len(selected),name;poly=unary_union([Polygon(t[:,:2])for t in selected]);texturePath=baseline/(folder.name+'-'+label['texture'])if baseline and name.endswith('-source-face')else folder/label['texture'];alpha=np.array(Image.open(texturePath).convert('RGBA').getchannel('A'));h,w=alpha.shape;iy,ix=np.nonzero(alpha>0);sx,sy=label['geometry']['sizeMm'];px=(ix/(w-1)-.5)*sx;py=(.5-iy/(h-1))*sy;inside=shapely.intersects_xy(poly,px,py);bad=~inside;eff=alpha[iy,ix]>=192;dist=shapely.distance(poly,shapely.points(px[bad],py[bad]))if bad.any()else np.array([0.]);gap=float(abs(np.median(selected[:,:,2])));outsideCorner=0;maxCorner=0.
 for dx,dy in [(-.5,-.5),(-.5,.5),(.5,-.5),(.5,.5)]:
  xx=np.clip(px+dx*sx/(w-1),-sx/2,sx/2);yy=np.clip(py+dy*sy/(h-1),-sy/2,sy/2);ok=shapely.intersects_xy(poly,xx,yy);outsideCorner+=int((~ok).sum())
  if (~ok).any():maxCorner=max(maxCorner,float(shapely.distance(poly,shapely.points(xx[~ok],yy[~ok])).max()))
 return {'label':name,'support':support,'textureSha256':sha(texturePath),'textureInputScope':'retained negative-alpha baseline against same current geometry/UV'if baseline and name.endswith('-source-face')else'current final texture','nonzeroAlphaPixels':len(ix),'effectiveAlphaGte192Pixels':int(eff.sum()),'unsupportedNonzeroCenters':int(bad.sum()),'unsupportedEffectiveCenters':int((bad&eff).sum()),'maxAlphaOfUnsupportedPixel':int(alpha[iy[bad],ix[bad]].max())if bad.any()else 0,'maxPlanarOutsideMm':float(dist.max()),'specificPlaneGapMm':gap,'maxUnsupportedNearestFaceDistanceMm':float(math.hypot(dist.max(),gap))if bad.any()else 0,'unsupportedClampedTexelCorners':outsideCorner,'maxTexelCornerOutsideMm':maxCorner,'supportTriangles':len(selected)}
def main():
 p=argparse.ArgumentParser();p.add_argument('--write',type=Path);p.add_argument('--baseline-alpha-dir',type=Path);p.add_argument('--require-perfect',action='store_true');a=p.parse_args();rows=[]
 for id in IDS:
  folder=ROOT/'web/platform/assets'/id;meta=json.load(open(folder/'model.json'));labels=[inspect(folder,meta,l,a.baseline_alpha_dir)for l in meta['derivedParts']if l['kind']=='label'];record={'id':id,'modelSha256':sha(folder/'model.json'),'geometrySha256':sha(folder/'geometry.bin'),'planSha256':sha(folder/'model-plan.json'),'labels':labels};rows.append(record)
  if a.require_perfect:
   for l in labels:assert l['unsupportedNonzeroCenters']==0 and l['unsupportedClampedTexelCorners']==0,(id,l)
 report={'schemaVersion':'1','method':__doc__,'records':rows}
 if a.write:a.write.parent.mkdir(parents=True,exist_ok=True);a.write.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
