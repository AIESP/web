#!/usr/bin/env python3
"""Diagnostic one-scale source-photo/CPU edge overlays, not a calibrated fit.
No independent XY stretch, silhouette optimization or geometry mutation.
"""
import argparse,json,hashlib
from pathlib import Path
import numpy as np,cv2
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
CASES=[('m5stack-unit-8servos2-i2c-u222',2,'detail-original',[[647,1105],[949,1105]],16,-16,68,'front'),('m5stack-unit-scales-u108',7,'detail-original',[[246,174],[551,174]],32,24,74,'front'),('m5stack-addon-display-in-poe-p4-u220',5,'detail-original',[[600.5,180],[600.5,1007]],60,0,78,'front-vertical-board'),('m5stack-atomic-dtu-lorawan-eu868-a152',8,'detail-back',[[326,463],[472,463]],16,-6,85,'back'),('m5stack-atomic-dtu-nbiot2-v11-a106-v21',7,'detail-back',[[493,711],[712,711]],16,-6,85,'back')]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--renders',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);rows=[]
 for id,n,v,points,mm,y,viewMm,view in CASES:
  d=ROOT/'web/platform/assets'/id;photo=next(d.glob('reference-photo-'+str(n)+'.*'));render=a.renders/(id+'-'+v+'.png');src=np.asarray(Image.open(photo).convert('RGB'));cpu=np.asarray(Image.open(render).convert('RGB'));h,w=cpu.shape[:2];srcPPM=np.linalg.norm(np.array(points[1])-points[0])/mm;cpuPPM=h/viewMm;scale=cpuPPM/srcPPM;anchor=np.mean(points,axis=0);dst=np.array([w/2,h/2-y*cpuPPM]);M=np.array([[scale,0,dst[0]-scale*anchor[0]],[0,scale,dst[1]-scale*anchor[1]]]);edge=cv2.Canny(src,50,160);sourceWarp=cv2.warpAffine(edge,M,(w,h),flags=cv2.INTER_LINEAR);cpuEdge=cv2.Canny(cpu,50,160);out=np.full((h,w,3),238,dtype=np.uint8);out[cpuEdge>50]=[190,45,75];out[sourceWarp>50]=[20,142,180];out[(cpuEdge>50)&(sourceWarp>50)]=[80,45,130];im=Image.fromarray(out);ImageDraw.Draw(im).text((8,8),'source cyan / CPU red; single-scale diagnostic',fill='black');name=id+'-source-overlay.png';im.save(a.output/name)
  m=json.load(open(d/'model.json'));rows.append(dict(id=id,modelSha256=sha(d/'model.json'),sourceFile=photo.name,sourceId='photo-'+str(n),sourceSha256=sha(photo),renderFile=render.name,renderSha256=sha(render),view=view,sourceLandmarksPixels=points,sourceLengthMm=mm,reference='60mm board span, distinct from63.14mm module extent'if'vertical'in view else'official/native mounting-hole center spacing',sourcePixelsPerMm=srcPPM,CPUPixelsPerMm=cpuPPM,singleScale=scale,sourceTransformRows=M.tolist(),sourceLandmarkUncertaintyPixels=5,independentXYStretch=False,silhouetteOptimization=False,scope='Original source perspective/lighting, raised surfaces, hole-wall depth and exact camera calibration differ. Native Scales glyph direction conflict remains visible. This edge overlay checks gross placement only, not manufacturing/1:1 acceptance.',method=__doc__,overlay=dict(file=name,sha256=sha(a.output/name))))
 (a.output/'overlay-receipt.json').write_text(json.dumps(dict(schemaVersion='1',results=rows),ensure_ascii=False,indent=2)+'\n');print('Five source overlays, one scale per SKU')
if __name__=='__main__':main()
