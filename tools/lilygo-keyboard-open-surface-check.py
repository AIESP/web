#!/usr/bin/env python3
"""Localize open source meshes without patching them or calling failed Booleans passes."""
import argparse,gzip,hashlib,json
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon,box,Point
from shapely.ops import unary_union
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;d=r/'draft-payload/web/platform/assets/lilygo-t-display-keyboard';m=json.loads((d/'model.json').read_text());v=np.frombuffer(gzip.decompress((d/m['binary']).read_bytes()),dtype='<f4').reshape(-1,6);parts={p['name']:v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']].reshape(-1,3,6)[:,:,:3]for p in m['parts']};old=json.loads((r/'physical-all-pairs-prototype.json').read_text());inner=box(-26.55,-51.8,26.55,51.8).buffer(1.2,quad_segs=12);rows=[]
def clipped(poly,z,upper):
 out=[]
 for i,p in enumerate(poly):
  q=poly[(i+1)%len(poly)];ip=p[2]<=z+1e-8 if upper else p[2]>=z-1e-8;iq=q[2]<=z+1e-8 if upper else q[2]>=z-1e-8
  if ip:out.append(p)
  if ip!=iq:out.append(p+(q-p)*((z-p[2])/(q[2]-p[2])))
 return out
def projected(name,bb,zlo,zhi):
 out=[]
 for tri in parts[name]:
  if np.any(tri[:,:2].max(0)<bb[0])or np.any(tri[:,:2].min(0)>bb[1])or tri[:,2].max()<zlo or tri[:,2].min()>zhi:continue
  pts=clipped(list(tri),zlo,False)
  if len(pts)<3:continue
  pts=clipped(pts,zhi,True)
  if len(pts)<3:continue
  poly=Polygon(np.array(pts)[:,:2])
  if poly.area>1e-12:out.append(poly)
 return unary_union(out)
for q in old['unresolved']:
 if q['scope']!='new-Keyboard-assembly-pair':continue
 pa,pb=parts[q['a']],parts[q['b']];row={**q,'originalBooleanUnresolvedPreserved':True};row.pop('error',None)
 if 'case-front-observed-openings'in[q['a'],q['b']]:
  name=q['a']if q['b']=='case-front-observed-openings'else q['b'];xyz=parts[name].reshape(-1,3);inside=[inner.covers(Point(*xy))for xy in xyz[:,:2]]
  if all(inside)and xyz[:,2].min()>-12.5 and xyz[:,2].max()<12:
   row.update(status='independent-convex-cavity-containment',positiveOverlapExcluded=True,basis='Every original triangle vertex inside convex innerXY cavity, and entire Z interval below front plate/above rear rim. Convexity covers full source triangles, not a hull substituted for model.');rows.append(row);continue
 bb=np.stack([np.maximum(pa[:,:,:2].reshape(-1,2).min(0),pb[:,:,:2].reshape(-1,2).min(0)),np.minimum(pa[:,:,:2].reshape(-1,2).max(0),pb[:,:,:2].reshape(-1,2).max(0))]);zlo=max(pa[:,:,2].min(),pb[:,:,2].min());zhi=min(pa[:,:,2].max(),pb[:,:,2].max());p=projected(q['a'],bb,zlo,zhi);s=projected(q['b'],bb,zlo,zhi);area=float(p.intersection(s).area);row.update(status='independent-Z-clipped-triangle-projection',projectedIntersectionMm2=area,positiveOverlapExcluded=area<1e-8,basis='Original source triangles clipped to actual commonZ interval; XY projections disjoint => visible triangle intersection excluded. Does not close source open topology or certify manufacturer solid volume.');rows.append(row)
bad=[q for q in rows if not q['positiveOverlapExcluded']];out={'modelSha256':hashlib.sha256((d/'model.json').read_bytes()).hexdigest(),'geometrySha256':hashlib.sha256((d/m['binary']).read_bytes()).hexdigest(),'originalMeshBooleanFailuresNotRelabeled':True,'rows':rows,'stillUnresolvedNewSurfacePairs':bad,'oldClassicNativeReferenceUnresolvedPairsRetained':[q for q in old['unresolved']if q['scope']=='unchanged-Classic-reference-pair'],'notManufacturingVolumeCertification':True,'payloadGeometryNeverModified':True};(r/'open-source-triangle-pair-localization.json').write_text(json.dumps(out,indent=2)+'\n');print('Independent new surface checks',len(rows),'remaining',len(bad));print([(q['a'],q['b'],q.get('projectedIntersectionMm2'))for q in bad])
