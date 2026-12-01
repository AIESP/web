#!/usr/bin/env python3
"""Synthetic unit-contract test fixture ONLY, no real accessory geometry or dimensions."""
from pathlib import Path
import json,hashlib,shutil,math
import argparse
p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();R=Path(__file__).resolve().parents[1];O=a.output;assert not O.exists()or not list(O.iterdir()),'Use an empty fixture checkout';P=O/'web/platform';P.mkdir(parents=True,exist_ok=True)
for p in(R/'web/platform').glob('*.js'):shutil.copyfile(p,P/p.name)
(P/'vendor').symlink_to(R/'web/platform/vendor',target_is_directory=True)
A=P/'assets/m5stack-display-contract-fixture';A.mkdir(parents=True,exist_ok=True)
import numpy as np
v=np.array([[0,0,0],[100,0,0],[0,60,0],[0,0,40]],dtype=float);faces=[[0,2,1],[0,1,3],[1,2,3],[2,0,3]];values=[]
for f in faces:
 n=np.cross(v[f[1]]-v[f[0]],v[f[2]]-v[f[0]]);n/=np.linalg.norm(n)
 for i in f:values.extend([*v[i],*n])
b=np.array(values,dtype='<f4').tobytes();(A/'geometry.bin').write_bytes(b);m=dict(schemaVersion='1',id=A.name,unit='displayUnits',dimensions=None,strideFloats=6,binary='geometry.bin',scaleCalibration=dict(status='uncalibrated',scope='isolated-preview-only',physicalDimensionsMm=None,leadLengthMm=None,normalization='Syntheticcontractfixture, notA024/productgeometry. Arbitrarynormalizeddisplaycoordinates only.'),parts=[dict(name='synthetic-fixture-shell',role='shell',byteOffset=0,vertexCount=12,color='#557744',boundsDisplayUnits=[[0,0,0],[100,60,40]])],derivedParts=[dict(id='pcb-main',kind='pcb-placeholder',geometry=dict(sizeDisplayUnits=[20,10,1],centerDisplayUnits=[60,35,45],labelSide='front',labelSizeDisplayUnits=[8,2]),color='#476341')],connectorAnchors=[],presentation=dict(bodySizeDisplayUnits=[100,60,46],inspectionGroups=[dict(id='synthetic-separate',parts=['synthetic-fixture-shell'],offsetDisplayUnits=[-20,0,-20],sourceIds=['synthetic'],notes='Syntheticfixture only, no physical disassembly.')]),provenance=dict(sources=[dict(id='synthetic')]),artifacts={'geometry.bin':hashlib.sha256(b).hexdigest()},limitations=['Syntheticcontractfixtureonly, not anA024asset/product ordimensionevidence.'])
(A/'model.json').write_text(json.dumps(m,indent=2)+'\n');print(O)
