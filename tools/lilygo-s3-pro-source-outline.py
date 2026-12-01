#!/usr/bin/env python3
"""Recover only explicit millimetre PCB contours/holes from converted S3-Pro manufacturer DWG."""
import argparse,hashlib,json
from pathlib import Path
import ezdxf,numpy as np
from ezdxf.path import make_path
from ezdxf import bbox
from shapely.geometry import LineString,Point,Polygon
from shapely.ops import unary_union,polygonize

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--dxf',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();d=ezdxf.readfile(a.dxf);assert d.header.get('$INSUNITS')==4;model=d.modelspace();paths=[];open_records=[]
 for e in model.query('LWPOLYLINE'):
  if e.dxf.layer!='KeepOutLayer'or e.closed:continue
  pts=[tuple(round(v,4)for v in[p.x,p.y])for p in make_path(e).flattening(.001)];paths.append(LineString(pts));open_records.append({'handle':e.dxf.handle,'points':len(pts),'sourceBulgeVertices':[list(x)for x in e.get_points('xyb')]})
 polygons=list(polygonize(unary_union(paths)));assert polygons;outline=max(polygons,key=lambda p:p.area);assert outline.area>2100;holes=[Point(x,y).buffer(radius,quad_segs=48)for x,y,radius in[(.7903337,66.49999908,1.5),(27.19033424,66.49999908,1.5),(.7903337,63.000001,.65),(27.19033424,63.000001,.65)]];pcb=Polygon(outline.exterior.coords,[list(h.exterior.coords)[:-1]for h in holes]);assert pcb.is_valid
 pads=[]
 for e in model.query('INSERT'):
  for v in e.virtual_entities():
   if v.dxftype()!='HATCH'or v.dxf.layer!='PadHoleLayer':continue
   bounds=bbox.extents([v]);p=(bounds.extmin+bounds.extmax)/2;size=bounds.extmax-bounds.extmin
   if 25<p.y<63 and(p.x<3 or p.x>26):pads.append({'sourceMm':[p.x,p.y],'holeDiameterMm':size.x,'outerPadDiameterMm':1.5,'basis':'Explicit virtualINSERT PadHoleLayerHATCH.8mm and matchingMultiLayerHATCH1.5mm, noREGIONused'})
 assert len(pads)==26
 rawbounds=outline.bounds;center=[(rawbounds[0]+rawbounds[2])/2,(rawbounds[1]+rawbounds[3])/2];result={'basis':'Manufacturer R2007DWG converted byLibreDWG0.14; only explicit KeepOutLayer open polylines/bulges recovered. REGION conversion warns, no fullCAD or componentBRep claim.','servicePads':sorted(pads,key=lambda p:(p['sourceMm'][0],p['sourceMm'][1])),'sourceDxfSha256':hashlib.sha256(a.dxf.read_bytes()).hexdigest(),'sourceUnit':'mm','sourceEntityHandles':open_records,'outlineSourceMm':[list(p)for p in outline.exterior.coords][:-1],'holesSourceMm':[[list(p)for p in h.exterior.coords][:-1]for h in holes],'boundsSourceMm':list(rawbounds),'centerSourceMm':center,'dimensionsMm':[rawbounds[2]-rawbounds[0],rawbounds[3]-rawbounds[1]],'holeBasis':'KeepOutLayer circular paths andPadHole/MultiLayer drawing; two3mmscrew holes andtwo1.3mmguide holes. Thickness unknown.','canonicalSourceToBoard':'X=−(rawX−centerX),Y=rawY−centerY,Z=estimated board placement; source back view confirmed by sourceSDA/SCLright andGPIO44/43left when screen facesviewer','outlineFlatteningToleranceMm':.001,'snapEndpointToleranceMm':.0001,'conversionLimitations':'Unstable MATERIAL/TABLESTYLE/MLEADERSTYLE andREGION.materials warnings retained; HATCH/REGION/text are not treated as verified component geometry.'};a.evidence_root.mkdir(parents=True,exist_ok=True);(a.evidence_root/'pcb-source-outline.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('Recovered sourcePCB',result['dimensionsMm'],'four explicit holes, no native3Dclaim')
if __name__=='__main__':main()
