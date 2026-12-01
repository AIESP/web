#!/usr/bin/env python3
"""Complete display-unit export review; no real millimetre or 1:1 assertion.

The existing physical-model CPU renderer remains unchanged. Its numeric .001
conversion is a rendering convention here: one display unit -> .001 Blender
scene units. Blender units are not a claim about a product dimension.
"""
from pathlib import Path
import hashlib
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text()
assert hashlib.sha256(p.read_bytes()).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279', 'Frozen renderer changed; review the adapter before use'
source=source.replace("data['boundsMm']","data['boundsDisplayUnits']")
marker="    receipt['models'].append({";assert source.count(marker)==1
source=source.replace("    data = json.loads(path.read_text())","    data = json.loads(path.read_text())\n    if data.get('unit')!='displayUnits' or data.get('physicalDimensionsMm','missing') is not None or data.get('leadLengthMm','missing') is not None: raise ValueError('Not an explicit uncalibrated display export')")
source=source.replace("'renders':files,","'renders':files,'unit':'displayUnits','scaleCalibration':data['scaleCalibration'],'physicalDimensionsMm':None,'leadLengthMm':None,'coordinateConversion':'One display unit = .001 Blender scene units; rendering convention only, no physical size',")
exec(compile(source,str(p),'exec'))
