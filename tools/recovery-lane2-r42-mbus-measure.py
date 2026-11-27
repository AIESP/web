#!/usr/bin/env python3
"""Measure each target's own Mbus X position independently of the model builder.

PDF line-envelope and PNG column measurements use independent54mm drawing
scales. M148's older drawing omits its header: use own frontphoto44mm mounting
holes and the PCB-level solder feet, not elevated pin tips. No manufacturer CAD
precision, actual connector fit or cross-SKU inherited center is asserted.
"""
import hashlib,json,math
from pathlib import Path
import cv2,fitz,numpy as np
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/platform/evidence/accessory-recovery-lane2-r42/mbus-coordinate-correction'
IDS={'M127':'m5stack-module-dual-kmeter-m127','M148':'m5stack-module-lorawan-eu868-m148','A014-C-V13':'m5stack-base-m5go-bottom2-v13-a014-c-v13','M036':'m5stack-module-bldc-driver-m036','M031-B':'m5stack-module-comx-nbiot-m031-b'}
PDF={
 'M127':dict(case=[249.26821899414062,402.3390808105469],roi=[369,225,391,335]),
 'M036':dict(case=[230.13970947265625,383.2105712890625],roi=[349,225,372,340]),
 'A014-C-V13':dict(case=[202.00778198242188,355.0786437988281],roi=[324,244,341,357])}
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 OUT.mkdir(parents=True,exist_ok=True);rows=[]
 for sku,spec in PDF.items():
  source=ROOT/'web/platform/assets'/IDS[sku]/'dimensions-pdf.pdf';page=fitz.open(source)[0];lo,top,hi,bottom=spec['roi'];segments=[]
  for draw in page.get_drawings():
   r=draw['rect']
   if lo<=r.x0<=r.x1<=hi and top<=r.y0<=r.y1<=bottom and .5<r.width<3 and .4<r.height<3:segments.append([float(x)for x in r])
  assert len(segments)>40,'Inspect changed independent source, not widen region to fit model'
  xmin=min(r[0]for r in segments);xmax=max(r[2]for r in segments);x0,x1=spec['case'];scale=54/(x1-x0);center=((xmin+xmax)/2-(x0+x1)/2)*scale
  rows.append(dict(sku=sku,id=IDS[sku],sourceId='dimensions-pdf',sourceSha256=sha(source),method='Own complete visible repeated Mbus pin-block projection envelope in vector product drawing; independent54mm case span, not model-derived image.',caseSpanPdfPt=spec['case'],caseSizeMm=54,headerRoiPdfPt=spec['roi'],selectedSourceSegments=segments,headerEnvelopeXPdfPt=[xmin,xmax],measuredCenterXMm=center,acceptedCenterXMm=19.05,toleranceMm=.2,scope='Drawing projection/model geometry is not manufacturing metrology; keep official2.54 pitch separately from fine simplified drawn bevels.'))
 # M031-B own5847px drawing: exactly two columns of fifteen solid pin marks.
 source=ROOT/'web/platform/assets'/IDS['M031-B']/'dimensions.png';gray=np.array(Image.open(source).convert('L'));assert gray.shape==(4134,5847);n,l,stats,centers=cv2.connectedComponentsWithStats(np.uint8(gray<128)*255);points=[]
 for(x,y,w,h,area),(cx,cy)in zip(stats[1:],centers[1:]):
  if 2450<cx<2670 and 1600<cy<2410 and 20<=w<=24 and 20<=h<=24 and 300<area<450:points.append([float(cx),float(cy)])
 assert len(points)==30,'Changed pin marks: inspect source before changing detector'
 boundaries=[]
 for y in[1950,2020,2080]:
  ix=np.flatnonzero(gray[y,1600:2760]<128)+1600;runs=[r for r in np.split(ix,np.flatnonzero(np.diff(ix)>1)+1)if len(r)];boundaries.append([float((runs[0][0]+runs[0][-1])/2),float((runs[-1][0]+runs[-1][-1])/2)])
 bounds=np.median(boundaries,axis=0);center=(np.mean(np.array(points)[:,0])-np.mean(bounds))*54/(bounds[1]-bounds[0]);rows.append(dict(sku='M031-B',id=IDS['M031-B'],sourceId='dimensions',sourceSha256=sha(source),method='Own drawing30 isolated solid pin marks and three independent scanlines across54mm case.',sourcePinCentersPixels=points,caseBoundaryScanlinesY=[1950,2020,2080],caseBoundaryPixels=boundaries,caseSizeMm=54,measuredCenterXMm=float(center),acceptedCenterXMm=19.05,toleranceMm=.2,scope='Original PNG line width and simplified mark shape bound measurement, not a fabricated boardCAD. Oblique photo4 tips excluded as noncoplanar.'))
 # M148 source7: mounting holes and solderfeet are on the PCB plane.
 source=ROOT/'web/platform/assets'/IDS['M148']/'reference-photo-7.webp';rgb=np.array(Image.open(source).convert('RGB'));gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY);n,l,stats,centers=cv2.connectedComponentsWithStats(np.uint8(gray>220)*255);holes=[]
 for(x,y,w,h,area),(cx,cy)in zip(stats[1:],centers[1:]):
  if(300<cx<370 or 835<cx<900)and(310<cy<380 or 820<cy<890)and 20<w<60 and 20<h<60 and area>500:holes.append([float(cx),float(cy)])
 assert len(holes)==4;tl=min(holes,key=lambda q:q[0]+q[1]);tr=min(holes,key=lambda q:-q[0]+q[1]);br=max(holes,key=lambda q:q[0]+q[1]);bl=min(holes,key=lambda q:q[0]-q[1]);ordered=np.float32([tl,tr,br,bl]);world=np.float32([[-22,22],[22,22],[22,-22],[-22,-22]]);matrix=cv2.getPerspectiveTransform(ordered,world)
 feet=np.float32([[782,390],[852,390],[782,480],[852,480],[781.5,600],[852,600],[781.5,719],[852,719],[781.5,809],[852,809]]);q=cv2.perspectiveTransform(feet[None,:,:],matrix)[0];center=float(q[:,0].mean());rows.append(dict(sku='M148',id=IDS['M148'],sourceId='photo-7',sourceSha256=sha(source),method='Own actual44x44mm outer mount bores, manually inspected PCB-level solder-foot centers in five paired rows. Elevated silver pin tips808/837px are excluded from base datum because of height parallax.',sourceMountHoleCentersPixels=ordered.tolist(),worldMountCentersMm=world.tolist(),sourcePixelToWorldHomography=matrix.tolist(),manualSolderFootCentersPixels=feet.tolist(),solderFootWorldCentersMm=q.tolist(),measuredCenterXMm=center,acceptedCenterXMm=19.05,toleranceMm=.35,scope='Photo-bounded center interval includes19.05; pick±2px, solderfoot asymmetry, lens and head/PCB depth differences remain. Own older M148 drawing lacks Mbus and is not used to prove header position. No borrowedSKU position/mating claim.'))
  # Side-by-side source overlay of original measured feet and current/selected axes.
 canvas=Image.fromarray(rgb);d=ImageDraw.Draw(canvas)
 for x,y in feet:d.ellipse((x-5,y-5,x+5,y+5),outline='#00b888',width=2)
 inv=np.linalg.inv(matrix)
 for x,color in[(19.05,'#00b888'),(20.9,'#e33a55')]:
  a=inv @ np.array([x,20,1]);b=inv @ np.array([x,-20,1]);d.line((a[0]/a[2],a[1]/a[2],b[0]/b[2],b[1]/b[2]),fill=color,width=2)
 canvas.save(OUT/'m148-own-pcb-foot-datum.png')
 for r in rows:assert abs(r['acceptedCenterXMm']-r['measuredCenterXMm'])<=r['toleranceMm'],r
 receipt=json.loads((ROOT/'docs/platform/research/accessory-recovery-lane2-r42/mbus-guide-original-acquisition.json').read_bytes());report=dict(method=__doc__,originalWrongSharedCenterXMm=20.9,models=rows,nominalPitchSource=receipt,nominalPitchMm=2.54,claim='Only bounded visual connector location correction; localpin1/key/insertion/mating and real hardware remain unverified. Independent source intervals gate current actualThree meshes; no test tolerance was widened to pass old20.9 geometry.')
 (OUT/'source-measurements.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps([{k:r[k]for k in['sku','measuredCenterXMm','acceptedCenterXMm','toleranceMm']}for r in rows]))
if __name__=='__main__':main()
