#!/usr/bin/env python3
"""Fresh independent measurement from re-acquired sources; no historical proof reuse.
Run only after reacquiring exact sources and installing PyMuPDF/numpy/OpenCV.
This code does not synthesize source timestamps or use old hashes as new proofs.
"""
import argparse,json,hashlib
from pathlib import Path

def detect_photo_holes(image, spec):
 import cv2,numpy as np
 rgb=cv2.imread(str(image));assert rgb is not None
 gray=cv2.cvtColor(rgb,cv2.COLOR_BGR2GRAY)
 mask=gray>spec['threshold'] if spec['whiteForeground'] else gray<spec['threshold']
 _,_,stats,centers=cv2.connectedComponentsWithStats(mask.astype('uint8')*255)
 roi=spec['roi'];low,high=spec['areaRange'];found=[]
 for st,(x,y)in zip(stats[1:],centers[1:]):
  px,py,w,h,area=st
  if roi[0]<x<roi[2] and roi[1]<y<roi[3] and low<area<high and 2<w<30 and 2<h<30 and .7<w/h<1.4:found.append([float(x),float(y)])
 found.sort();assert len(found)==spec['count'],('Newsource count differs; inspect original instead widening bounds blindly',len(found))
 half=spec['referenceWorldHalfWidthMm']
 matrix=cv2.getPerspectiveTransform(np.float32(spec['referenceSourceHeadPixels']),np.float32([[-half,22],[half,22],[half,-22],[-half,-22]]))
 measured=[]
 for point in found:
  q=matrix @ np.array([*point,1]);measured.append(dict(sourcePixel=point,centerMm=(q[:2]/q[2]).tolist(),radiusMm=spec['radiusMm']))
 return dict(sourceSha256=hashlib.sha256(Path(image).read_bytes()).hexdigest(),holes=measured,sourcePixelToWorldHomography=matrix.tolist(),opencv=cv2.__version__,status='NEW reacquiredsource measurement, not restoredhistoricalreceipt')

PDF_SPECS={
 'M127':([249,76,403,137],19.7),
 'M148':([273,70,429,93],7.6),
 'A014-C-V13':([201,69,356,113],15),
 'M036':([229,60,384,124],19.7),
}
def pdf_projection(pdf_file,sku):
 import fitz,numpy as np
 doc=fitz.open(pdf_file);page=doc[0];roi,target=PDF_SPECS[sku];points=[]
 for drawing in page.get_drawings():
  for item in drawing['items']:
   for p in item[1:]:
    if isinstance(p,fitz.Point) and roi[0]<=p.x<=roi[2] and roi[1]<=p.y<=roi[3]:points.append([p.x,p.y])
 assert points;points=np.array(points);lo=points.min(0);hi=points.max(0);scale=(hi[0]-lo[0])/54;actual=(hi[1]-lo[1])/scale
 return dict(sourceSha256=hashlib.sha256(Path(pdf_file).read_bytes()).hexdigest(),roiPdfPt=roi,sourceControlPointBoundsPt=[lo.tolist(),hi.tolist()],measuredProjectionHeightMm=actual,historicalCalloutMm=target,differenceMm=actual-target,scope='M1487.6omitsactualmaleheader; otherssourcefullverticalspan',notManufacturingFit=True)

def canonical_cpu_input(scene):
 """Recover recursivepath-normalization algorithm, not old artifacts."""
 def canon(x):
  if isinstance(x,dict):return{k:Path(v).name if k=='sourceFile' and isinstance(v,str) else canon(v)for k,v in x.items()}
  if isinstance(x,list):return[canon(v)for v in x]
  return x
 fields=['geometry','variants','textures','expanded','boundsMm','cpuDecalSeparationMm','cpuDecalSurfaceCount']
 q=canon({k:scene[k]for k in fields})
 q['sourceTextureSha256']={Path(t['sourceFile']).name:hashlib.sha256(Path(t['sourceFile']).read_bytes()).hexdigest()for t in scene['textures']if'sourceFile'in t}
 return hashlib.sha256(json.dumps(q,sort_keys=True,separators=(',',':')).encode()).hexdigest()

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--image',type=Path);p.add_argument('--key');p.add_argument('--pdf',type=Path);p.add_argument('--sku');p.add_argument('--output',type=Path,required=True);a=p.parse_args()
 if a.image:
  spec=json.load(open(Path(__file__).resolve().parents[1]/'docs/platform/research/accessory-recovery-lane2-r42/historical-hole-blueprint.json'))[a.key];result=detect_photo_holes(a.image,spec)
 else:result=pdf_projection(a.pdf,a.sku)
 a.output.write_text(json.dumps(result,indent=2)+'\n')
