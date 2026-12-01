#!/usr/bin/env python3
"""Extract exposed native case apertures by a clipped projection; no connector geometry inference."""
import argparse,gzip,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--model',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();m=json.loads(a.model.read_text());buf=(a.model.parent/m['binary']).read_bytes();v=np.frombuffer(gzip.decompress(buf)if m.get('binaryCompression')else buf,dtype='<f4').reshape(-1,6);p=next(p for p in m['parts']if p.get('sourceComponents')==[9]);tri=v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount'],:3].reshape(-1,3,3).astype(float)
 # This extractor consumes stage10's frozen canonical frame.
 step=.025;roi=[[-15.,-6.6],[7.,-2.]];w=int(round((roi[1][0]-roi[0][0])/step))+1;h=int(round((roi[1][1]-roi[0][1])/step))+1;im=Image.new('L',(w,h),0);draw=ImageDraw.Draw(im)
 for t in tri:
  poly=list(t);cut=[]
  for i,q in enumerate(poly):
   prev=poly[i-1];inside=q[0]>=28.5;was=prev[0]>=28.5
   if inside!=was:cut.append(prev+(q-prev)*(28.5-prev[0])/(q[0]-prev[0]))
   if inside:cut.append(q)
  if len(cut)<3:continue
  yz=np.array(cut)[:,1:]
  if (yz.max(0)<roi[0]).any()or(yz.min(0)>roi[1]).any():continue
  draw.polygon([((y-roi[0][0])/step,(z-roi[0][1])/step)for y,z in yz],fill=255)
 occupied=np.array(im)>0;seen=occupied.copy();groups=[]
 for row,col in np.argwhere(~occupied):
  if seen[row,col]:continue
  stack=[(int(row),int(col))];seen[row,col]=True;pts=[];boundary=False
  while stack:
   z,y=stack.pop();pts.append([y,z]);boundary|=y in[0,w-1]or z in[0,h-1]
   for nz,ny in[(z-1,y),(z+1,y),(z,y-1),(z,y+1)]:
    if 0<=nz<h and 0<=ny<w and not seen[nz,ny]:seen[nz,ny]=True;stack.append((nz,ny))
  if boundary or len(pts)<25:continue
  pts=np.array(pts);lo=pts.min(0)*step+roi[0];hi=pts.max(0)*step+roi[0];groups.append({'pixelCount':len(pts),'boundsYZMm':[lo.tolist(),hi.tolist()],'centerYZMm':((lo+hi)/2).tolist()})
 groups.sort(key=lambda g:(g['centerYZMm'][1],g['centerYZMm'][0]));a.evidence_root.mkdir(parents=True,exist_ok=True);im.save(a.evidence_root/'gpio-case-projection.png');(a.evidence_root/'gpio-case-apertures.json').write_text(json.dumps({'basis':'Frozen stage10 native case solid9 all triangles; clipped atX>=28.5, projectedYZ with no geometry change. White is obstructing case, enclosed black components are true case holes, not inferred contacts.','resolutionMm':step,'pixelBoundaryUncertaintyMm':step,'roiYZMm':roi,'clipPlaneXmm':28.5,'holes':groups},indent=2)+'\n');print(json.dumps(groups,indent=2))
if __name__=='__main__':main()
