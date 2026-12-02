#!/usr/bin/env python3
"""Read manufacturer DXF component families and extents, no BOM inference from a library name."""
import argparse,json
from pathlib import Path
import ezdxf
from ezdxf import bbox
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;d=ezdxf.readfile(r/'sources/T-ETH-Lite-ESP32S3.DXF');rows=[]
for e in d.modelspace().query('INSERT'):
 b=bbox.extents(e.virtual_entities());rows.append({'sourceBlock':e.dxf.name,'insertMm':list(e.dxf.insert),'rotationDeg':e.dxf.rotation,'scale':[e.dxf.xscale,e.dxf.yscale,e.dxf.zscale],'boundsMm':[list(b.extmin),list(b.extmax)]if b.has_data else None})
(r/'source-component-footprints.json').write_text(json.dumps({'sourceIds':['ethlite-stage25-native-dxf'],'sourceUnits':'mm explicit INSUNITS4','records':rows,'libraryFamilyNotProcurementBomOrMaterialCertification':True},indent=2)+'\n');print('ETH DXF',len(rows),'component footprint frames; no component substitutions')
