#!/usr/bin/env python3
"""Photo-estimated plain LCD flex, independently tested against fixed native CAD."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepOffsetAPI import BRepOffsetAPI_ThruSections
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.gp import gp_Pnt
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='b9bd7ee06d32b3eeb841754cf1a1af987f69bad53bff365851a17e6381242264';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);native=cad.shapes(a.step);frame=np.array(json.loads((r/'sources/original-model.json').read_text())['sourceTransform']['matrixRows']);cy=-.07418441772460938;thickness=.08
# Observed plain folded strip; dimensions/thickness and hidden landing are estimates.
p0=np.array([-17.50,1.36]);p1=np.array([-17.75,1.36]);p2=np.array([-18.15,.10]);p3=np.array([-18.40,.10]);points=[np.array([-15.096898078918457,1.36]),p0];tangents=[np.array([-1.,0]),np.array([-1.,0])]
for t in np.linspace(0,1,25)[1:]:
 points.append((1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t*t*p2+t**3*p3);tangents.append(3*(1-t)**2*(p1-p0)+6*(1-t)*t*(p2-p1)+3*t*t*(p3-p2))
points.append(np.array([-18.80,.10]));tangents.append(np.array([-1.,0]));loft=BRepOffsetAPI_ThruSections(True,True,1e-7);sections=[]
for p,d in zip(points,tangents):
 d=d/np.linalg.norm(d);n=np.array([-d[1],d[0]]);width=12-(12-8.5)*np.clip((p[0]+15.096898078918457)/(-18.4+15.096898078918457),0,1);poly=BRepBuilderAPI_MakePolygon();vertices=[]
 for yy,sign in[(-1,-1),(1,-1),(1,1),(-1,1)]:
  xz=p+sign*thickness/2*n;v=[xz[0],cy+yy*width/2,xz[1]];poly.Add(gp_Pnt(*v));vertices.append(v)
 poly.Close();loft.AddWire(poly.Wire());sections.append({'centreXZMm':p.tolist(),'widthEstimateMm':float(width),'verticesMm':vertices})
loft.Build();assert loft.IsDone();flex=loft.Shape();assert BRepCheck_Analyzer(flex).IsValid();fb=cad.bounds(flex);pairs=[]
for i,s in enumerate(native):
 if i==702 or 20<=i<=403 or i in[718,719,722,723]:continue
 nb=cad.move(s,frame);b=cad.bounds(nb)
 if np.all(np.minimum(fb[1],b[1])-np.maximum(fb[0],b[0])>1e-7):pairs.append({'sourceComponent':i,'intersectionMm3':cad.common(flex,nb),'sourceBoundsCanonicalMm':b.tolist()})
positive=[x for x in pairs if x['intersectionMm3']>1e-6]
if positive:
 (r/'negative-observed-flex-interferences.json').write_text(json.dumps({'estimatedSections':sections,'positivePairs':positive,'rejectedBeforeFreeze':True,'reason':'Estimated hidden bend crosses actual native SMD components; retain all native components and revise only the unmeasured flex path.'},indent=2)+'\n')
 assert not positive,positive
v=cad.array(flex,True);tri=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1);assert not np.any(area<=2e-12);pcbfront=.022660445421934128;landing=BRepPrimAPI_MakeBox(gp_Pnt(-18.79,cy-4.24,pcbfront),.38,8.48,.06-pcbfront).Shape();landingpairs=[]
for i,s in enumerate(native):
 if i==702 or 20<=i<=403 or i in[718,719,722,723]:continue
 nb=cad.move(s,frame);b=cad.bounds(nb);lb=cad.bounds(landing)
 if np.all(np.minimum(lb[1],b[1])-np.maximum(lb[0],b[0])>1e-7):landingpairs.append({'sourceComponent':i,'intersectionMm3':cad.common(landing,nb)})
assert not any(x['intersectionMm3']>1e-6 for x in landingpairs),landingpairs
cache=a.cache_dir/'ttgo-display-observed-flex.npz';np.savez_compressed(cache,flex=v);record={'sourceStepSha256':hashlib.sha256(a.step.read_bytes()).hexdigest(),'sourceIds':['ttgo-display-store-gallery-0','ttgo-display-store-gallery-2'],'basis':'Exact-SKU current manufacturer front and oblique photographs show a dark folded LCD ribbon absent from native702 simplified box. Plain outer strip reconstructed; hidden paths, internal conductors, physical ordinal/pin1 and insertion axis unknown.','sourceToCanonical':frame.tolist(),'photoWidthEstimateMm':[12,8.5],'widthUncertaintyMm':[1,.7],'thicknessEstimateMm':thickness,'thicknessUncertaintyMm':.03,'curvedSectionEstimates':sections,'landingBoundsEstimateMm':[[-18.8,cy-4.25,.06],[-18.4,cy+4.25,.14]],'landingAndBendNotManufacturerDrawing':True,'nativeCandidatePairs':pairs,'nativePositivePairs':[],'estimatedLandingBearingNativeCandidatePairs':landingpairs,'estimatedLandingBearingNativePositivePairs':[],'estimatedFlexExternalExtentMm':3.70,'extentUncertaintyMm':.7,'allNativePcbAndComponentCoordinatesUnchanged':True,'noInventedConductorPaths':True,'derivedCacheFilename':cache.name,'derivedCacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest(),'triangleCount':len(v)//3,'boundsMm':fb.tolist(),'volumeMm3':cad.volume(flex),'freshLoftTriangleByteIdentityNotClaimed':True};(r/'observed-flex-reconstruction.json').write_text(json.dumps(record,indent=2)+'\n');print('PASS estimatedflex',len(v)//3,'triangles, native candidates',len(pairs),'0positive')
