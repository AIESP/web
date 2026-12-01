#!/usr/bin/env python3
"""Measure selected closed polylines of the retained manufacturer case PDF."""
import argparse, hashlib, json, math, re, subprocess, tempfile
from pathlib import Path
import xml.etree.ElementTree as ET

PDF_SHA='398b0aeddcc6b1c7eb49885915cf657ff53038455c2b7fa641f89908896d697c'
NUM=r'[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?'

def measure(pdf,pdftocairo='pdftocairo'):
 assert hashlib.sha256(pdf.read_bytes()).hexdigest()==PDF_SHA
 with tempfile.TemporaryDirectory() as tmp:
  svg=Path(tmp)/'drawing.svg';subprocess.run([pdftocairo,'-svg',str(pdf),str(svg)],check=True,capture_output=True)
  elements=list(ET.parse(svg).getroot());segments={}
  for i,e in enumerate(elements[:4]):
   assert e.get('fill')=='none'
   t=list(map(float,re.findall(NUM,e.get('transform'))));assert len(t)==6 and t[1]==t[2]==0
   assert set(re.findall('[A-Za-z]',e.get('d',''))) <= {'M','L'}
   for j,s in enumerate(re.findall(r'M\s+([^M]+)',e.get('d',''))):
    n=list(map(float,re.findall(NUM,s)));assert len(n)%2==0
    segments[(i,j)]=[(n[k]*t[0]+t[4],n[k+1]*t[3]+t[5])for k in range(0,len(n),2)]
 def bounds(points):return [[min(p[k]for p in points)for k in [0,1]],[max(p[k]for p in points)for k in [0,1]]]
 def component(seed):
  current={seed}
  while True:
   endpoints=[v for k in current for v in [segments[k][0],segments[k][-1]]]
   nxt={k for k,p in segments.items()if k not in current and any(math.dist(e,q)<.001 for e in [p[0],p[-1]]for q in endpoints)}
   if not nxt:break
   current|=nxt
  # Each retained segment endpoint must have exactly one other touching end.
  for k in current:
   for e in [segments[k][0],segments[k][-1]]:
    assert sum(math.dist(e,q)<.001 for other in current if other!=k for q in [segments[other][0],segments[other][-1]])==1
  todo=current-{seed};points=list(segments[seed])
  while todo:
   matches=[(k,reverse)for k in todo for reverse in [False,True]if math.dist(points[-1],segments[k][-1 if reverse else 0])<.001]
   assert len(matches)==1
   k,reverse=matches[0];points.extend((segments[k][::-1]if reverse else segments[k])[1:]);todo.remove(k)
  assert math.dist(points[0],points[-1])<.001
  return {'segmentIds':[list(k)for k in sorted(current)],'boundsPt':bounds(points),'pointsPt':points[:-1]}
 front=component((1,596));usb=component((2,15));lo,hi=front['boundsPt'];scale=(hi[1]-lo[1])/48
 # PDF polylines include top/bottom cardinal points but miss a lateral
 # cardinal by one facet. Do not treat the smaller sampled X extent as OD.
 sampled_x_diameter=(hi[0]-lo[0])/scale
 assert 47.96<sampled_x_diameter<=48
 rear_x=segments[(0,127)][0][0];front_x=segments[(0,480)][0][0];glass_x=segments[(0,481)][0][0];center_y=(lo[1]+hi[1])/2
 body=(front_x-rear_x)/scale;total=(glass_x-rear_x)/scale
 assert abs(body-11.6)<.02 and abs(total-12.3)<.03
 profile=[[-(y-center_y)/scale,(x-rear_x)/scale-11.7]for x,y in usb['pointsPt']]
 plo,phi=bounds(profile);center=[(plo[k]+phi[k])/2 for k in [0,1]]
 return {'sourcePdfSha256':PDF_SHA,'method':'Poppler SVG affine page transform; connected closed polylines, not screenshot pixel scaling','sourceDimensionMm':{'caseDiameter':48,'metalBodyDepth':11.6,'glassIncludedDepth':12.3,'coverDiameter':46,'viewingDiameter':36.75},'frontCircle':front,'pagePointsPerMm':scale,'sideReferencePt':{'rearBeveledPlaneX':rear_x,'metalFrontBeveledPlaneX':front_x,'glassFrontX':glass_x,'nativeXZeroPageY':center_y},'sideMeasuredDepthMm':{'metalBody':body,'glassIncluded':total},'nativeReferenceZmm':{'rearOuter':-11.7,'metalFront':-.1,'glassFront':.6},'usbOpening':{'segmentIds':usb['segmentIds'],'boundsPt':usb['boundsPt'],'profileXZmm':profile,'boundsXZmm':[plo,phi],'centerXZmm':center,'sizeXZmm':[phi[k]-plo[k]for k in [0,1]],'openingContourUncertaintyMm':.15,'throughCutYmm':[-25,-21.5],'throughCutDepthIsReconstruction':True},'scope':'Dimensioned outer silhouette and drawn USB opening only. Interior wall/seat thicknesses, chamfer depth, physical plug fit and current electrical revision remain unverified. PDF original and author metadata are not copied.'}

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--pdf',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--pdftocairo',default='pdftocairo');a=ap.parse_args();d=measure(a.pdf,a.pdftocairo);a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(d,indent=2)+'\n');print(json.dumps({k:d[k]for k in ['pagePointsPerMm','sideMeasuredDepthMm','usbOpening']},indent=2))

if __name__=='__main__':main()
