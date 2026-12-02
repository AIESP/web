#!/usr/bin/env python3
"""Audit original mechanical placeholder envelopes vs all retained native CAD.
Negative source interferences are evidence, never silently declared complete.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='b9bd7ee06d32b3eeb841754cf1a1af987f69bad53bff365851a17e6381242264';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);native=cad.shapes(a.step);bounds=[cad.bounds(s)for s in native];records=[];selected=[652,665,694,695,702]
for i in selected:
 for j,s in enumerate(native):
  if i==j or 20<=j<=403 or j in[718,719,722,723]:continue
  if np.any(np.minimum(bounds[i][1],bounds[j][1])-np.maximum(bounds[i][0],bounds[j][0])<=1e-7):continue
  v=cad.common(native[i],s);records.append({'placeholder':i,'otherSourceComponent':j,'sourceIntersectionMm3':v})
(a.evidence_root/'native-mechanical-placeholder-intersections.json').write_text(json.dumps({'sourceStepSha256':hashlib.sha256(a.step.read_bytes()).hexdigest(),'nativeParts':725,'selectedPlaceholderEnvelopes':selected,'sourceCandidatePairs':records,'sourcePositivePairs':[x for x in records if x['sourceIntersectionMm3']>1e-6],'sourceNativeElectronicsInternalPairsNotManufacturingCertified':True,'newDerivedGeometryRequiresIndependentFinalCheck':True},indent=2)+'\n');print('source candidates',len(records),'positive',[x for x in records if x['sourceIntersectionMm3']>1e-6])
