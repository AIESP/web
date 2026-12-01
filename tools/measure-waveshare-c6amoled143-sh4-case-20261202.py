#!/usr/bin/env python3
"""Recover the two distinct SH1.0 inner/outer side-view case contours."""
import argparse,hashlib,importlib.util,json,math,re,subprocess,tempfile
from pathlib import Path
import xml.etree.ElementTree as ET

def measure(pdf,pdftocairo='pdftocairo'):
 p=Path(__file__).with_name('measure-waveshare-c6amoled143-case-drawing-20261201.py');s=importlib.util.spec_from_file_location('case',p);h=importlib.util.module_from_spec(s);s.loader.exec_module(h);datum=h.measure(pdf,pdftocairo);segments={}
 with tempfile.TemporaryDirectory()as tmp:
  svg=Path(tmp)/'drawing.svg';subprocess.run([pdftocairo,'-svg',str(pdf),str(svg)],capture_output=True,check=True)
  for i,e in enumerate(list(ET.parse(svg).getroot())[:4]):
   t=list(map(float,re.findall(h.NUM,e.get('transform'))))
   for j,sub in enumerate(re.findall(r'M\s+([^M]+)',e.get('d',''))):
    n=list(map(float,re.findall(h.NUM,sub)));segments[i,j]=[(n[k]*t[0]+t[4],n[k+1]*t[3]+t[5])for k in range(0,len(n),2)]
 def contour(keys):
  todo=set(keys);key=keys[0];todo.remove(key);points=list(segments[key])
  while todo:
   matches=[(k,reverse)for k in todo for reverse in [False,True]if math.dist(points[-1],segments[k][-1 if reverse else 0])<.001];assert len(matches)==1;k,reverse=matches[0];points.extend((segments[k][::-1]if reverse else segments[k])[1:]);todo.remove(k)
  assert math.dist(points[0],points[-1])<.001
  ref=datum['sideReferencePt'];scale=datum['pagePointsPerMm'];profile=[[-(y-ref['nativeXZeroPageY'])/scale,(x-ref['rearBeveledPlaneX'])/scale-11.7]for x,y in points[:-1]];lo=[min(p[k]for p in profile)for k in [0,1]];hi=[max(p[k]for p in profile)for k in [0,1]]
  return {'segmentIds':[list(k)for k in keys],'profileNativeXZmm':profile,'boundsNativeXZmm':[lo,hi],'projectedSizeXZmm':[hi[k]-lo[k]for k in [0,1]],'projectedCenterXZmm':[(hi[k]+lo[k])/2 for k in [0,1]]}
 specs={'i2c':{'inner':[(0,159),(0,347),(0,80),(0,106),(3,88),(3,89),(3,96),(3,97)],'outer':[(0,79),(0,157),(0,349),(0,107),(3,105),(3,106),(3,108),(3,109)]},'uart':{'inner':[(0,158),(0,348),(0,486),(0,514),(3,83),(3,87),(3,111),(3,113)],'outer':[(0,156),(0,350),(0,485),(0,515),(3,95),(3,110),(3,112),(3,114)]}}
 return {'sourcePdfSha256':datum['sourcePdfSha256'],'datumHelperSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'pagePointsPerMm':datum['pagePointsPerMm'],'sideReferencePt':datum['sideReferencePt'],'ports':{id:{'innerThroughContour':contour(rows['inner']),'outerBevelContour':contour(rows['outer'])}for id,rows in specs.items()},'openingContourUncertaintyMm':.15,'caseDepthGeometryScope':'Two-dimensional projected inner/outer outlines only. They do not determine a three-dimensional machining axis or bevel depth. Any through-wall reconstruction must retain that limit and independently check real native approach rays.'}

if __name__=='__main__':
 ap=argparse.ArgumentParser();ap.add_argument('--pdf',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--pdftocairo',default='pdftocairo');a=ap.parse_args();d=measure(a.pdf,a.pdftocairo);a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(d,indent=2)+'\n');print(json.dumps({id:{kind:{k:v for k,v in row.items()if k!='profileNativeXZmm'}for kind,row in value.items()}for id,value in d['ports'].items()},indent=2))
