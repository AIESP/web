#!/usr/bin/env python3
"""Reproduce target HAT 2D outlines and82 speaker holes from original PDFs.

Requires PyMuPDF, numpy, networkx, shapely. The output is a measurement check,
not 3D manufacturer CAD, calibrated photo fitting or mechanical acceptance.
"""
import argparse,hashlib,json
from pathlib import Path
import fitz,networkx as nx,numpy as np
from shapely.geometry import Polygon
ROOT=Path(__file__).resolve().parents[1]
def outer(page,roi,width):
 g=nx.Graph()
 for d in page.get_drawings():
  for it in d['items']:
   if it[0]=='l':pts=np.array([tuple(it[1]),tuple(it[2])],float)
   elif it[0]=='c':
    a,b,c,e=np.array([tuple(q)for q in it[1:]],float);pts=np.array([(1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*e for t in np.linspace(0,1,17)])
   else:continue
   if not all(roi[0]-.1<=x<=roi[2]+.1 and roi[1]-.1<=y<=roi[3]+.1 for x,y in pts):continue
   s=tuple(np.round(pts[0],2));e=tuple(np.round(pts[-1],2))
   if s!=e:g.add_edge(s,e,pts=pts.tolist())
 cycles=[]
 for cy in nx.cycle_basis(g):
  xy=[]
  for i,a in enumerate(cy):
   b=cy[(i+1)%len(cy)];pts=g[a][b]['pts'];pts=pts if np.linalg.norm(np.array(pts[0])-a)<.02 else pts[::-1];xy+=pts[:-1]
  p=Polygon(xy)
  if p.is_valid and p.area>10:cycles.append((p.area,xy))
 area,xy=max(cycles,key=lambda a:a[0]);b=Polygon(xy).bounds;scale=(b[2]-b[0])/width;cx=(b[0]+b[2])/2;cy=(b[1]+b[3])/2
 return Polygon([((x-cx)/scale,(cy-y)/scale)for x,y in xy]),scale,[cx,cy]
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path,required=True);o=p.parse_args();rows=[]
 for sku,slug in [('U055-B','speaker2'),('U067','rs485')]:
  folder=ROOT/'web/platform/assets'/('m5stack-hat-'+slug+'-'+sku.lower());plan=json.load(open(folder/'model-plan.json'));source=folder/'dimensions-pdf.pdf';pdf=fitz.open(source);frozen=plan['drawingProfile'];poly,scale,origin=outer(pdf[0],frozen['sourceRoiPdfPt'],24);error=poly.hausdorff_distance(Polygon(frozen['outlineMm']));assert error<1e-8
  row=dict(sku=sku,sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),outlinePointCount=frozen['sampledOutlinePointCount'],hausdorffErrorMm=error,widthCalibrationMm=24,derivedOuterHeightMm=poly.bounds[3]-poly.bounds[1],centralNotchYmm=frozen['headerCentralNotchYmm'],tipYmm=frozen['maleTipYmm'],fullTipToTopMm=frozen['fullTipToTopMm'],freeTipBelowOuterEarMm=frozen['freeTipFromOuterCaseMm'],method='Endpoint graph snap.01PDFpt, cubic16samples; largest valid cycle in recorded target front ROI. Calibrate sourcewidth24mm. Original ordering immaterial; compare polygons by Hausdorffdistance.')
  if sku=='U055-B':
   holes=[]
   for d in pdf[0].get_drawings():
    r=d['rect']
    if 270<r.x0<358 and 230<r.y0<310 and abs(r.width-scale)<.02 and abs(r.height-scale)<.02:holes.append([((r.x0+r.x1)/2-origin[0])/scale,(origin[1]-(r.y0+r.y1)/2)/scale])
   assert len(holes)==82;wanted=[a['centerMm']for a in plan['grilleMeasurement']['vectorCircles']];err=max(min(float(np.linalg.norm(np.array(h)-w))for w in wanted)for h in holes);assert err<1e-7;row.update(grilleHoleCount=82,grilleCenterMaxErrorMm=err,sourceCircleDiameterMm=1,grilleMethod='82 independently bounded cubic-circle paths, PDFrect diameter≈4.25197pt; same24mm widthcalibration, completeoutercase centerorigin.')
  rows.append(row)
 report=dict(method=__doc__,codeSha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),results=rows,limits='2D targetprojections only; sourcePDF numericprecision is not manufacturedfit. Shellwall/split/posts/hiddenlayout and pinbends separatelyestimated. A100 footer-only cycle rejected, wholeLframe reconstructed using its dimensions and photos.')
 o.output.parent.mkdir(parents=True,exist_ok=True);o.output.write_text(json.dumps(report,indent=2)+'\n');print('2profiles/82holes independently reproduced')
if __name__=='__main__':main()
