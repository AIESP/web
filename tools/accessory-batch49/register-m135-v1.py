#!/usr/bin/env python3
"""Fresh M135 original-photo registration; source pixels never taken from a render."""
import cv2,numpy as np,json,hashlib,argparse
from pathlib import Path
cv2.setNumThreads(1)
ROOT=Path(__file__).resolve().parents[2];BASE=ROOT/'web/platform/assets/m5stack-module-gnss-m135'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def put(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
packet=json.loads((BASE/'source-inputs.json').read_text());derivations=packet.get('publicImageDerivations',{});sources={s['id']:s for s in packet['sources']}
def imagefile(n):return BASE/derivations.get('photo-'+str(n),{}).get('file',f'photo-{n}.webp')
reg={'schemaVersion':'1','sku':'M135','method':'Own original four outer mountinghole white-centroids; 44mm reference from own ModelSize. Not inner installed screw centers. Source-plane estimate; no calibrated camera, depth, physical pin1 or mating.','sourceIds':['photo-7','photo-8','reference-1'],'visiblePoseUncertaintyMm':.8,'hiddenHeightUncertaintyMm':.8}
for side,n,seeds in [('front',7,[[201,220],[603,216],[605,623],[201,623]]),('back',8,[[215,231],[597,231],[598,615],[215,616]])]:
 im=cv2.imread(str(imagefile(n)));gray=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY);yy,xx=np.indices(gray.shape);points=[]
 for x,y in seeds:
  mask=((gray>210)&((xx-x)**2+(yy-y)**2<19**2)).astype('uint8');k,l,stats,centers=cv2.connectedComponentsWithStats(mask);c=[c.tolist()for s,c in zip(stats[1:],centers[1:])if 120<s[4]<1100 and np.linalg.norm(c-[x,y])<9];assert len(c)==1,(side,c);points+=c
 H=cv2.getPerspectiveTransform(np.float32(points),np.float32([[-22,22],[22,22],[22,-22],[-22,-22]]));quad=cv2.perspectiveTransform(np.float32([[[-25,25],[25,25],[25,-25],[-25,-25]]]),np.linalg.inv(H))[0].tolist();rectH=cv2.getPerspectiveTransform(np.float32(quad),np.float32([[0,0],[999,0],[999,999],[0,999]]));rect=cv2.warpPerspective(im,rectH,(1000,1000));g=cv2.cvtColor(rect,cv2.COLOR_BGR2GRAY)
 if side=='front':mask=((g>110)&(rect.max(2)-rect.min(2)<55)).astype('uint8');roi=[835,90,925,900];amin,amax=60,300
 else:
  mask=((rect[:,:,1].astype(int)-rect[:,:,0]>18)&(rect[:,:,2].astype(int)-rect[:,:,0]>25)&(rect[:,:,1]>65)).astype('uint8');roi=[80,85,155,910];amin,amax=25,420
 x0,y0,x1,y1=roi;mask[:y0]=0;mask[y1:]=0;mask[:,:x0]=0;mask[:,x1:]=0;k,l,stats,centers=cv2.connectedComponentsWithStats(mask);features=[]
 for s,c in zip(stats[1:],centers[1:]):
  if not(amin<=s[4]<=amax and 2<s[2]<30 and 2<s[3]<30):continue
  px=cv2.perspectiveTransform(np.float32([[c]]),np.linalg.inv(rectH))[0,0];mm=cv2.perspectiveTransform(np.float32([[px]]),H)[0,0];features.append({'sourcePixel':px.tolist(),'sourcePlaneMm':[float(mm[0])*(1 if side=='front'else-1),float(mm[1])],'rectifiedPixel':c.tolist(),'areaPx':int(s[4])})
 if side=='back':
  # One gold mark can be split by black contact relief. Group only within
  # 0.95mm on the same visible column; neighbouring pads2.54mm stay separate.
  grouped=[]
  for column in [[p for p in features if p['sourcePlaneMm'][0]<19.5],[p for p in features if p['sourcePlaneMm'][0]>=19.5]]:
   column.sort(key=lambda p:p['sourcePlaneMm'][1]);clusters=[]
   for point in column:
    if clusters and point['sourcePlaneMm'][1]-clusters[-1][-1]['sourcePlaneMm'][1]<.95:clusters[-1].append(point)
    else:clusters.append([point])
   for cluster in clusters:
    weights=[p['areaPx']for p in cluster];pixel=np.average([p['sourcePixel']for p in cluster],axis=0,weights=weights);mm=cv2.perspectiveTransform(np.float32([[pixel]]),H)[0,0];grouped.append({'sourcePixel':pixel.tolist(),'sourcePlaneMm':[-float(mm[0]),float(mm[1])],'areaPx':sum(weights),'originalComponents':cluster})
  features=grouped
 assert len(features)==30 if side=='front' else 28<=len(features)<=30,(side,len(features))
 features.sort(key=lambda q:q['sourcePlaneMm'][0]);xs=[p['sourcePlaneMm'][0]for p in features];split=1+int(np.argmax(np.diff(xs))) if len(xs)>1 else 0
 columns=[features[:split],features[split:]];assert all(columns),(side,len(features));means=[float(np.mean([p['sourcePlaneMm'][0]for p in c]))for c in columns];print(side,len(features),'columnMeans',means,'center',sum(means)/2)
 reg[side]={'photo':n,'sourceSha256':sha(imagefile(n)),'originalSourceSha256':sources['photo-'+str(n)]['sha256'],'sourceFile':imagefile(n).name,'privacyDerived':('photo-'+str(n))in derivations,'mountCentroidsPx':points,'sourceToImagePlaneMm':H.tolist(),'quadPx':quad,'boundsMm':[-25,-25,25,25],'contactObservation':{'sampleCount':len(features),'roiRectifiedPx':roi,'features':features,'projectedColumnMeansXmm':means,'projectedCenterXmm':sum(means)/2,'limitation':'Visible contact appearance on an elevated source plane, not calibrated mechanical body/stack-fit datum. Lower uses visible gold contact marks, not invisible socket-wall centers.'}}
reg['mbusPose']={'topCenterX':19.05,'topSourceIds':['photo-7','reference-1'],'bottomCenterX':19.5,'bottomBodyHeightMm':5.4,'bottomFaceZmm':1.2,'bottomSourceIds':['photo-8','photo-5','reference-1'],'notes':'Own source-observed top30/lower visible gold contact columns, +/-0.8mm visual estimate. Lower body height source side/back space, not a manufacturer socket model or certified physical mating. No generic21.6 fallback.'}
reg['pcbOutline']={'estimatedBoundsMm':[-25,-25,25,25],'physicalStampOpeningMm':[-15.6,5.7,2.9,26],'basis':'Own photo7/8 board edge and sourcehole44mm plane; +/-0.8mm edge, nominal thickness1mm from own7.6/6.6 drawing. Generic50x50 native references not production geometry.'}
put(ROOT/'tools/accessory-batch49/m135-registration.json',reg)
