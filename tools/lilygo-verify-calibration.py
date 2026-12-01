#!/usr/bin/env python3
"""Compare delivered mouth frames to independently extracted native CAD surfaces."""
import argparse,hashlib,json,math,struct
from pathlib import Path

def norm(v):return math.sqrt(sum(x*x for x in v))
def midpoint(a,b):return [(x+y)/2 for x,y in zip(a,b)]
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);args=ap.parse_args();e=args.evidence_root;results=[]
 for id,file in [('lilygo-t-qt-pro','source-frames-t-qt-pro.json'),('lilygo-t-display-s3','source-frames-t-display-s3.json'),('lilygo-t-display-s3-amoled','source-frames-amoled191.json'),('lilygo-t-display-s3-amoled-1-64','source-frames-amoled164-assembly.json')]:
  source=json.loads((e/file).read_text());faces={(f['solid'],f['face']):f for f in source['faces']};mfile=e/'payload/web/platform/assets'/id/'model.json';m=json.loads(mfile.read_text());targets={}
  if id=='lilygo-t-qt-pro':
   f=faces[0,18];targets['usb-c']=midpoint(*f['boundsMm']);f=faces[0,96];targets['antenna']=midpoint(*f['boundsMm']);f=faces[0,275];a,b=f['boundsMm'];targets['qwiic']=[(a[0]+b[0])/2,faces[0,272]['boundsMm'][0][1],-1.9]
   for a in m['connectorAnchors']:
    if a['id'].startswith(('pad-','battery-pad-')):
     candidates=[f['axisPointMm']for f in source['faces']if f['solid']==0 and 'radiusMm'in f and abs(f['axisDirection'][2])>.999 and .749<f['radiusMm']<.751] if a['id'].startswith('pad-') else [f['axisPointMm']for f in source['faces']if f['solid']==0 and 'radiusMm'in f and abs(f['radiusMm']-.785)<1e-6]
     p=min(candidates,key=lambda p:sum((p[i]-a['positionMm'][i])**2 for i in [0,1]));targets[a['id']]=[p[0],p[1],-.4]
  elif id=='lilygo-t-display-s3':
   targets['usb-c']=midpoint(*faces[0,21]['boundsMm']);targets['antenna']=midpoint(*faces[0,344]['boundsMm']);bottom=faces[0,191]['boundsMm'][0][2];top=faces[0,193]['boundsMm'][0][2];a,b=faces[0,193]['boundsMm'];targets['battery']=[faces[0,181]['boundsMm'][0][0],(a[1]+b[1])/2,(top+bottom)/2]
  elif id=='lilygo-t-display-s3-amoled':targets['usb-c']=midpoint(*faces[0,20]['boundsMm'])
  else:
   p=midpoint(*faces[2,191]['boundsMm']);targets['usb-c']=[p[0],-p[1]-.575,-p[2]]
  ports=[]
  for anchor in m['connectorAnchors']:
   target=targets[anchor['id']];residual=norm([a-b for a,b in zip(anchor['positionMm'],target)]);n=anchor['normal'];t=anchor['tangent'];orthogonal=abs(sum(a*b for a,b in zip(n,t)))<=1e-6 and abs(norm(n)-1)<=1e-6 and abs(norm(t)-1)<=1e-6;ports.append({'id':anchor['id'],'sourceTargetMm':target,'finalPositionMm':anchor['positionMm'],'residualMm':residual,'toleranceMm':1e-5,'positionPass':residual<=1e-5,'orthonormalPass':orthogonal,'sourceFileSha256':source['sourceFileSha256']})
  result={'id':id,'modelSha256':hashlib.sha256(mfile.read_bytes()).hexdigest(),'ports':ports,'sourceNumericChecksPass':all(x['positionPass'] and x['orthonormalPass']for x in ports),'calibrationStatus':'draft; native source comparison is not photo/physical mating/pin-order certification'};results.append(result)
 output={'results':results,'allSourceNumericChecksPass':all(r['sourceNumericChecksPass']for r in results)};(e/'independent-source-checks.json').write_text(json.dumps(output,indent=2)+'\n');print(json.dumps({'allSourceNumericChecksPass':output['allSourceNumericChecksPass'],'ports':sum(len(r['ports'])for r in results)}));raise SystemExit(0 if output['allSourceNumericChecksPass']else 1)
if __name__=='__main__':main()
