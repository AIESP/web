#!/usr/bin/env python3
"""Separate the PDF's connected TF inner/outer loops and bevel spokes."""
import hashlib,importlib.util,json,math,re,subprocess,tempfile
from pathlib import Path
import xml.etree.ElementTree as ET

def measure(pdf,pdftocairo='pdftocairo'):
 p=Path(__file__).with_name('measure-waveshare-c6amoled143-case-drawing-20261201.py');s=importlib.util.spec_from_file_location('case_drawing',p);prior=importlib.util.module_from_spec(s);s.loader.exec_module(prior);datum=prior.measure(pdf,pdftocairo)
 assert hashlib.sha256(pdf.read_bytes()).hexdigest()==prior.PDF_SHA
 with tempfile.TemporaryDirectory()as tmp:
  svg=Path(tmp)/'drawing.svg';subprocess.run([pdftocairo,'-svg',str(pdf),str(svg)],capture_output=True,check=True);segments={}
  for i,e in enumerate(list(ET.parse(svg).getroot())[:4]):
   t=list(map(float,re.findall(prior.NUM,e.get('transform'))))
   for j,sub in enumerate(re.findall(r'M\s+([^M]+)',e.get('d',''))):
    n=list(map(float,re.findall(prior.NUM,sub)));segments[i,j]=[(n[k]*t[0]+t[4],n[k+1]*t[3]+t[5])for k in range(0,len(n),2)]
 def contour(keys):
  todo=set(keys);key=keys[0];todo.remove(key);points=list(segments[key])
  while todo:
   matches=[(k,reverse)for k in todo for reverse in [False,True]if math.dist(points[-1],segments[k][-1 if reverse else 0])<.001];assert len(matches)==1;k,reverse=matches[0];points.extend((segments[k][::-1]if reverse else segments[k])[1:]);todo.remove(k)
  assert math.dist(points[0],points[-1])<.001
  scale=datum['pagePointsPerMm'];ref=datum['sideReferencePt'];profile=[[-(y-ref['nativeXZeroPageY'])/scale,(x-ref['rearBeveledPlaneX'])/scale-11.7]for x,y in points[:-1]];lo=[min(p[k]for p in profile)for k in [0,1]];hi=[max(p[k]for p in profile)for k in [0,1]]
  return {'segmentIds':[list(k)for k in keys],'profileXZmm':profile,'boundsXZmm':[lo,hi],'sizeXZmm':[hi[k]-lo[k]for k in [0,1]],'centerXZmm':[(lo[k]+hi[k])/2 for k in [0,1]]}
 return {'sourcePdfSha256':prior.PDF_SHA,'sourceDatumHelperSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'pagePointsPerMm':datum['pagePointsPerMm'],'sideReferencePt':datum['sideReferencePt'],'innerThroughOpening':contour([(0,390),(0,456),(2,45),(2,77)]),'outerBevelOutline':contour([(0,389),(0,457),(3,98),(3,99)]),'bevelSpokeSegmentIds':[[0,123],[0,193],[0,471],[0,482]],'negativeResult':'Whole connected-component traversal cannot define this aperture: four bevel spokes connect inner and outer loops into a degree-three graph. Only individually closed source loops are used.','bevelDepthMm':None,'bevelModeled':False,'openingContourUncertaintyMm':.15,'scope':'Retained dimensioned case drawing inner TF aperture; outer bevel projection retained numerically, axial bevel depth/guide/plug swept fit unverified.'}

if __name__=='__main__':
 import argparse
 ap=argparse.ArgumentParser();ap.add_argument('--pdf',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--pdftocairo',default='pdftocairo');a=ap.parse_args();d=measure(a.pdf,a.pdftocairo);a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(d,indent=2)+'\n');print(json.dumps({k:{kk:vv for kk,vv in d[k].items()if kk!='profileXZmm'}for k in ['innerThroughOpening','outerBevelOutline']},indent=2))
