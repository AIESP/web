#!/usr/bin/env python3
"""Independent source-photo front-edge overlays with one physical scale.

Two photographed LEGO holes set one scale (16mm native/documented spacing) and
translation; no independent X/Y stretch or silhouette fitting. View perspective
and elevated features differ from CPU orthographic front, so this is diagnostic,
not a calibrated-camera pixel-accuracy or physical-fit acceptance.
"""
import argparse,json,hashlib
from pathlib import Path
import numpy as np,cv2
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
DATA=[('m5stack-unit-dmx-u183',[(315,536),(489,536)],-13.8,[265,90,536,659],2),('m5stack-unit-mini-bps-v11-u090-b',[(255,366),(550,366)],0,[182,183,617,617],3),('m5stack-unit-hbridge-v11-u160-v11',[(320,563),(480,563)],-16,[274,110,523,690],7),('m5stack-unit-dds-u105',[(185,568),(307,568)],-23.7,[158,130,336,661],3),('m5stack-unit-mqtt-poe-u129-b',[(168,590),(295,590)],-24,[130,113,334,685],5)]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--export',type=Path,required=True);p.add_argument('--renders',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);rows=[]
 for id,holes,y,roi,sourceIndex in DATA:
  d=ROOT/'web/platform/assets'/id;m=json.load(open(d/'model.json'));source=next(d.glob('reference-photo-'+str(sourceIndex)+'.*'));render=a.renders/str(id+'-original-front.png');e=json.load(open(a.export/str(id+'.json')));photo=np.asarray(Image.open(source).convert('RGB'));cpu=np.asarray(Image.open(render).convert('RGB'));height,width=cpu.shape[:2];assert width==height;box=np.array([e['boundsMm']['min'],e['boundsMm']['max']]);center=box.mean(0);scale=width/(max(box[1]-box[0])*1.4);sourceScale=(holes[1][0]-holes[0][0])/16;cx=(holes[1][0]+holes[0][0])/2;cy=(holes[0][1]+holes[1][1])/2+y*sourceScale;ratio=scale/sourceScale;M=np.array([[ratio,0,width/2-center[0]*scale-cx*ratio],[0,ratio,height/2+center[1]*scale-cy*ratio]],dtype=float)
  gray=cv2.cvtColor(photo,cv2.COLOR_RGB2GRAY);edges=cv2.Canny(cv2.GaussianBlur(gray,(5,5),1),45,130);mask=np.zeros_like(gray);x0,y0,x1,y1=roi;mask[y0:y1,x0:x1]=255;edges=cv2.bitwise_and(edges,mask);sourceEdges=cv2.warpAffine(edges,M,(width,height),flags=cv2.INTER_LINEAR);modelEdges=cv2.Canny(cv2.GaussianBlur(cv2.cvtColor(cpu,cv2.COLOR_RGB2GRAY),(5,5),1),45,130);out=(cpu.astype(float)*.5+np.full_like(cpu,235)*.5).astype('uint8');out[modelEdges>100]=[50,100,220];out[sourceEdges>100]=[220,65,70];dest=a.output/str(id+'-source-front-overlay.png');Image.fromarray(out).save(dest);rows.append(dict(id=id,modelSha256=e['modelSha256'],sourceFile=source.name,sourceSha256=sha(source),renderSha256=sha(render),sourceHoleCentersPixels=holes,sourceHoleCenterYmm=y,sourceHoleSpacingMm=16,sourcePixelsPerMm=sourceScale,renderPixelsPerMm=scale,sourceTransformRows=M.tolist(),sourceRoiXYXY=roi,sourceLandmarkUncertaintyPixels=1.5,sourceCaveat='DMX barrel/PUSH and HBridge header have elevated surfaces in sourceperspective. MQTT mountbores are3.2mm, not LEGO4.85; only known16mm spacing sets this single scale. No calibratedcamera/physicalfit acceptance.',method=__doc__,colors=dict(sourceEdges='red',modelEdges='blue'),independentXYStretch=False,silhouetteOptimization=False,overlay=dict(file=dest.name,sha256=sha(dest))))
 (a.output/'overlay-receipt.json').write_text(json.dumps(dict(method=__doc__,results=rows),indent=2)+'\n')
if __name__=='__main__':main()
