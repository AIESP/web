#!/usr/bin/env python3
"""Sweep a perforated 2D strip over the estimated bottom/corner wall."""
import argparse,hashlib,json,math,struct,subprocess
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--three-module',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
R=5.8;T=1.2;START=17.2;END=START+R*math.pi/2
def rounded(w,h,r,x,y):
 out=[]
 for cx,cy,ang in[(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
  for i in range(9):q=math.radians(ang+11.25*i);out.append([x+cx+r*math.cos(q),y+cy+r*math.sin(q)])
 clean=[]
 for v in out:
  if not clean or math.dist(v,clean[-1])>1e-10:clean.append(v)
 if len(clean)>1 and math.dist(clean[0],clean[-1])<1e-10:clean.pop()
 return clean
outer=[[-17.2,-21.3],[END+34.4,-21.3],[END+34.4,-1.2],[-17.2,-1.2]];holes=[rounded(9.6,3.8,1.7,.4,-10.1),rounded(2.1,2.1,1.05,17.58,-19.75),rounded(1.6,1.6,.8,END+17.2+12.96,-9.32),rounded(2.1,2.1,1.05,END+17.2-16.43,-19.81)]+[rounded(1.3,h,.55,END+17.2+y,-16.1)for h,y in zip([2.2,5.1,7.6,3.6,5.6,2.2],[5,3,1,-1,-3,-5])]
script="""import {pathToFileURL} from 'node:url';const T=await import(pathToFileURL(process.argv[1]));let b='';for await(const c of process.stdin)b+=c;const x=JSON.parse(b),v=p=>new T.Vector2(...p);process.stdout.write(JSON.stringify(T.ShapeUtils.triangulateShape(x.outer.map(v),x.holes.map(h=>h.map(v)))));"""
r=subprocess.run(['node','--input-type=module','-e',script,str(a.three_module.resolve())],input=json.dumps({'outer':outer,'holes':holes}),text=True,capture_output=True,check=True);indices=json.loads(r.stdout);points=outer+sum(holes,[])
def point(p,inside=False):
 s,z=p
 if s<=START:return [s,-23+(T if inside else 0),z]
 if s>=END:return [23-(T if inside else 0),-START+s-END,z]
 q=(s-START)/R;r=R-T if inside else R;return [START+r*math.sin(q),-START-r*math.cos(q),z]
def norm(p,inside=False):
 q=min(math.pi/2,max(0,(p[0]-START)/R));n=[math.sin(q),-math.cos(q),0];return[-v for v in n]if inside else n
def clip(poly,bound,keepGreater):
 result=[]
 for u,v in zip(poly,poly[1:]+poly[:1]):
  iu=(u[0]>=bound-1e-10)if keepGreater else(u[0]<=bound+1e-10);iv=(v[0]>=bound-1e-10)if keepGreater else(v[0]<=bound+1e-10)
  if iu:result.append(u)
  if iu!=iv:
   t=(bound-u[0])/(v[0]-u[0]);result.append([bound,u[1]+t*(v[1]-u[1])])
 return result
data=[]
stripBounds=sorted(set([-17.2,START,END,END+34.4]+[START+i*.5 for i in range(1,math.ceil((END-START)/.5))]))
def emit(v,n):
 for p,q in zip(v,n):data.extend(p+q)
for tri in indices:
 poly=[points[i]for i in tri];signed=(poly[1][0]-poly[0][0])*(poly[2][1]-poly[0][1])-(poly[1][1]-poly[0][1])*(poly[2][0]-poly[0][0])
 if signed<0:poly.reverse()
 lo=min(p[0]for p in poly);hi=max(p[0]for p in poly);bounds=stripBounds
 for left,right in zip(bounds,bounds[1:]):
  if right<lo or left>hi:continue
  p=clip(poly,left,True);p=clip(p,right,False)if p else[]
  for j in range(1,len(p)-1):
   t=[p[0],p[j],p[j+1]];cross=(t[1][0]-t[0][0])*(t[2][1]-t[0][1])-(t[1][1]-t[0][1])*(t[2][0]-t[0][0])
   if abs(cross)<1e-12:continue
   emit([point(v)for v in t],[norm(v)for v in t]);t.reverse();emit([point(v,True)for v in t],[norm(v,True)for v in t])
def quad(u,v,want):
 for tri in[[u[0],v[0],v[1]],[u[0],v[1],u[1]]]:
  x=[tri[1][i]-tri[0][i]for i in range(3)];y=[tri[2][i]-tri[0][i]for i in range(3)];n=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];length=math.sqrt(sum(t*t for t in n))
  if length<1e-10:continue
  n=[t/length for t in n]
  if sum(x*y for x,y in zip(n,want))<0:tri.reverse();n=[-x for x in n]
  emit(tri,[n]*3)
for boundary,isHole in[(outer,False)]+[(h,True)for h in holes]:
 center=[sum(p[i]for p in boundary)/len(boundary)for i in[0,1]]
 for u,v in zip(boundary,boundary[1:]+boundary[:1]):
  ts=sorted(set([0.,1.]+[(b-u[0])/(v[0]-u[0])for b in stripBounds if min(u[0],v[0])+1e-10<b<max(u[0],v[0])-1e-10]))if abs(v[0]-u[0])>1e-12 else[0.,1.]
  for ta,tb in zip(ts,ts[1:]):
   p=[u[i]+(v[i]-u[i])*ta for i in[0,1]];q=[u[i]+(v[i]-u[i])*tb for i in[0,1]];mid=[(p[i]+q[i])/2 for i in[0,1]];target=point(center);pos=point(mid);want=[target[i]-pos[i]for i in range(3)];want=want if isHole else[-x for x in want];quad([point(p),point(p,True)],[point(q),point(q,True)],want)
raw=struct.pack('<'+'f'*len(data),*data);a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_bytes(raw);positions=[data[i:i+3]for i in range(0,len(data),6)];receipt={'method':'2D earcut strip, clipped at0.5mm S intervals only over the curved region (flat regions remain planar), then swept over inherited bottom/right straight walls andR5.8mm quarter corner with1.2mm wall. Outer+inner skins and aperture/edge walls explicit. This is estimated photo-derived runtime geometry, not manufacturer CAD or manufacturing BRep.','threeModuleSha256':hashlib.sha256(a.three_module.read_bytes()).hexdigest(),'unfoldedOuterSZmm':outer,'unfoldedHolesSZmm':holes,'sourceCornerHoleNominal':{'sMm':17.58,'zMm':-19.75,'diameterMm':2.1,'function':'unknown','positionUncertaintyMm':1.5,'sizeUncertaintyMm':.7},'vertexCount':len(data)//6,'rawSha256':hashlib.sha256(raw).hexdigest(),'rawBytes':len(raw),'boundsMm':[[min(p[i]for p in positions)for i in range(3)],[max(p[i]for p in positions)for i in range(3)]],'apertureAndOuterRimCapsUseExactSameStripBoundaryCutsAsSkins':True,'oldOpticalBytesNotInputOrMutated':True};a.output.with_suffix('.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'vertices':receipt['vertexCount'],'bytes':len(raw)}))
