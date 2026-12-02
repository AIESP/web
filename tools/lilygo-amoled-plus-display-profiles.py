#!/usr/bin/env python3
"""Separate native LCD floor from the missing complete Plus cover glass."""
import argparse,json
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon,Point
from shapely.ops import unary_union
ap=argparse.ArgumentParser();ap.add_argument('--cache-dir',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();f=np.load(a.cache_dir/'amoled-plus-display-source-faces.npz')
def polygon(key):return unary_union([Polygon(t[:,:2])for t in f[key].reshape(-1,3,6)if Polygon(t[:,:2]).area>1e-8])
seat=polygon('0-3');assert len(seat.interiors)==1;aperture=Polygon(seat.interiors[0]);glass=aperture.buffer(-.04);pocket=aperture.buffer(.002);floor=polygon('3-7');ring=Point(13.068674886,3.45).buffer(1.78,quad_segs=48).difference(Point(13.068674886,3.45).buffer(1.61,quad_segs=48));assert glass.contains(ring);assert ring.difference(floor).area>.1
j={'sourceIds':['amoled-191-family-shell-reference','amoled-plus-description-1'],'notExactPlusGlassCAD':True,'caseSeatInnerApertureRawMm':list(aperture.exterior.coords),'glassOutlineRawMm':list(glass.exterior.coords),'estimatedPocketOutlineRawMm':list(pocket.exterior.coords),'glassFrontRawZMm':-5.0000024,'glassBackRawZMm':-4.3000024,'estimatedPocketRawZRangeMm':[-5.0420024,-4.2580024],'glassEdgeClearanceMm':.04,'estimatedPocketExtraClearanceMm':.042,'negativeOldLcdFloorOnlyCover':{'reason':'Source face3/7 is an LCD floor with bottom cutout and two drill holes, not the complete front glass seen in exact-SKU photo. Orange printed ring extends outside floor-only candidate; reject that incomplete cover.','uncoveredPrintedRingAreaMm2':ring.difference(floor).area},'basis':'Actual family front-case seat inner wire sampled from source tessellation, inset.04; complete rounded glass corroborated by same-SKU photo. .7 thickness and pocket clearance estimates. No scale fit or displacement of actual Plus PCB.'};(a.evidence_root/'display-cover-profiles.json').write_text(json.dumps(j,indent=2)+'\n');print('PASS full cover',glass.bounds,'negative missing ring area',j['negativeOldLcdFloorOnlyCover']['uncoveredPrintedRingAreaMm2'])
