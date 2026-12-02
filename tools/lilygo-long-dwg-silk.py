#!/usr/bin/env python3
"""Project actual Long rear-view manufacturer DWG silk, never firmware pixels."""
import argparse,hashlib,html,json,math
from pathlib import Path
import numpy as np,ezdxf
from ezdxf.disassemble import recursive_decompose
from ezdxf.path import make_path
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--board-dxf',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;reg=json.loads((r/'source-board-dwg-registration.json').read_text());assert hashlib.sha256(a.board_dxf.read_bytes()).hexdigest()==reg['inputDxfSha256'];R=np.array(reg['drawingXYToNativeXY']['matrixRows']);t=np.array(reg['drawingXYToNativeXY']['translationMm']);T=np.array(json.loads((r/'source-registration.json').read_text())['fineBoardToBasicAssemblyMatrixRows']);v=np.load(a.cache_dir/'long-full-native.npz')['35'];lo=v[:,:3].min(0)+T[:3,3];hi=v[:,:3].max(0)+T[:3,3];Q=np.diag([-1.,-1.]);offset=hi[:2];doc=ezdxf.readfile(a.board_dxf);assert doc.units==4;entities=[q for q in recursive_decompose(doc.modelspace())if q.dxf.layer=='TopOverlay'];w,h=hi[:2]-lo[:2];svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="5400" viewBox="0 0 {w:.9f} {h:.9f}">'];counts={};negative=[]
def point(v):return Q @ (R @ np.array(list(v)[:2])+t)+offset
for e in entities:
 typ=e.dxftype();counts[typ]=counts.get(typ,0)+1
 if typ=='TEXT':
  value=e.dxf.text
  if any(0xD800<=ord(c)<=0xDFFF for c in value):negative.append({'type':typ,'reason':'Invalid surrogate in native CAD text; do not invent glyphs','sourceHandle':e.dxf.handle});continue
  theta=math.radians(e.dxf.rotation);rot=np.array([[math.cos(theta),-math.sin(theta)],[math.sin(theta),math.cos(theta)]]);flags=e.dxf.get('text_generation_flag',0);A=Q @ R @ rot @ np.diag([-1 if flags&2 else 1,-1 if flags&4 else 1]) @ np.diag([1,-1]);p=point(e.dxf.insert);svg.append(f'<text transform="matrix({A[0,0]:.9g} {A[1,0]:.9g} {A[0,1]:.9g} {A[1,1]:.9g} {p[0]:.9f} {p[1]:.9f})" font-family="sans-serif" font-size="{e.dxf.height:.9f}" fill="#d5d6c7">{html.escape(value)}</text>')
 elif typ in['LINE','LWPOLYLINE','POLYLINE','ARC','CIRCLE','ELLIPSE','SPLINE']:
  points=[point(e.dxf.start),point(e.dxf.end)]if typ=='LINE'else[point(p)for p in make_path(e).flattening(.004)]
  if len(points)>1:
   width=max(.045,float(e.dxf.get('const_width',0)if typ=='LWPOLYLINE'else 0));coords=' '.join(f'{p[0]:.9f},{p[1]:.9f}'for p in points);svg.append(f'<polyline points="{coords}" fill="none" stroke="#d5d6c7" stroke-width="{width:.6f}" stroke-linejoin="round" stroke-linecap="round"/>')
 else:negative.append({'type':typ,'reason':'Unsupported native overlay primitive; omitted explicitly','sourceHandle':e.dxf.handle})
svg.append('</svg>');p=r/'sources/dwg-observed-back-silk.svg';p.write_text(''.join(svg));(r/'dwg-source-silk.json').write_text(json.dumps({'sourceId':'long-stage23-board-dwg','sourceDwgSha256':reg['sourceDwgSha256'],'sourceDxfSha256':reg['inputDxfSha256'],'nativeDrawingXYToModelXY':reg['drawingXYToNativeXY'],'drawingView':'rear; independent mount/UFL/QFN registration','insunits':4,'unit':'mm','sourceLayer':'TopOverlay','modelSurface':'actual finePCB35 rear−4.05mm only','file':p.name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size,'boundsMm':[float(lo[0]),float(lo[1]),float(hi[0]),float(hi[1])],'primitiveCounts':counts,'omissions':negative,'fontShapesAndWhiteInkColorApproximate':True,'wordsPlacementRotationAndNativeTracesNotInvented':True,'copperConductorsNotCreatedFromSilk':True,'notFirmwareFramebuffer':True},indent=2)+'\n');print('LONG rear native DWG silk',counts,'explicit omissions',len(negative),flush=True)
