#!/usr/bin/env python3
"""Reproduce manually annotated Claw4 diagram projections; not metrology.
The body width is the official ~80 mm statement. The 10 mm depth is the existing
exterior estimate, explicitly NOT a manufacturer dimension. Pixel selections and
2.5 mm spatial uncertainty are fixed here before comparing model mouth positions.
"""
import argparse,hashlib,json,math,pathlib
p=argparse.ArgumentParser();p.add_argument('--evidence-root',type=pathlib.Path,required=True);a=p.parse_args();root=a.evidence_root
record=next(r for r in json.load(open(root/'sources/receipts.json')) if r['id']=='claw4-manual-01');image=root/'sources/claw4-manual-01.png';assert hashlib.sha256(image.read_bytes()).hexdigest()==record['sha256']
def solve(matrix,vector):
 rows=[list(x)+[y] for x,y in zip(matrix,vector)];n=len(rows)
 for i in range(n):
  pivot=max(range(i,n),key=lambda k:abs(rows[k][i]));rows[i],rows[pivot]=rows[pivot],rows[i];factor=rows[i][i];assert abs(factor)>1e-12;rows[i]=[v/factor for v in rows[i]]
  for j in range(n):
   if j==i:continue
   factor=rows[j][i];rows[j]=[v-factor*w for v,w in zip(rows[j],rows[i])]
 return [row[-1] for row in rows]
def homography(pixels,coords):
 matrix=[];values=[]
 for (x,y),(u,v) in zip(pixels,coords):matrix.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);values.extend([u,v])
 return solve(matrix,values)+[1]
def project(h,p):
 x,y=p;z=h[6]*x+h[7]*y+h[8];return [(h[0]*x+h[1]*y+h[2])/z,(h[3]*x+h[4]*y+h[5])/z]
bottom=[[242,690],[489,752],[492,804],[245,731]];side=[[489,752],[671,680],[672,724],[492,804]];h_bottom=homography(bottom,[[40,-5],[-40,-5],[-40,5],[40,5]]);h_side=homography(side,[[-40,-5],[40,-5],[40,5],[-40,5]])
checks=[]
for name,pixel,plane,model in [('usb-c',[354,734],'bottom',[0,-40.1,0]),('SIM+TF tray entrance',[438,779],'bottom',[-25.7,-40.085,3.1]),('expansion',[602,732],'side',[-40.01,5.8,0])]:
 target2=project(h_bottom if plane=='bottom' else h_side,pixel);target=[target2[0],-40,target2[1]] if plane=='bottom' else [-40,*target2];residual=math.dist(target,model);checks.append({'physicalAccess':name,'sourcePixel':pixel,'sourceEstimatedMm':target,'finalMouthMm':model,'residualMm':residual,'spatialUncertaintyMm':2.5,'withinImageEstimate':residual<=2.5,'mechanicalCalibrationPassed':False})
report={'sourceId':'claw4-manual-01-20261201','sourceSha256':record['sha256'],'method':'manually picked planar corners; perspective homography; approximate body scale; no camera distortion correction','bottomFacePixels':bottom,'leftFacePixels':side,'bottomHomography':h_bottom,'leftHomography':h_side,'widthMm':{'value':80,'basis':'official README approximately 8 x 8 cm'},'depthMm':{'value':10,'basis':'existing model estimate; not a manufacturer specification'},'pinOrderAndMatingVerified':False,'checks':checks,'limits':['Promotional/manual illustration is not an independently calibrated physical photograph','Hardware revision unspecified; hidden card contacts, expansion pitch and pin count remain unknown','Image-based estimate agreement does not establish manufacturing tolerance']};(root/'photo-measurements.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'sourceImageHashMatched':True,'spatialResidualsMm':[r['residualMm'] for r in checks],'physicalCalibrationPassed':False}))
