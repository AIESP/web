#!/usr/bin/env python3
"""Rebuild the current U181 body-only preview without guessing its loose mate.

The pinned batch038 geometry engine is unchanged. This wrapper adds only the
explicit scope metadata already declared in the current source plan. Other038
SKUs continue to use their original reproducer and retain their exact bytes.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
ID='m5stack-unit-bldc-driver-u181'
spec=importlib.util.spec_from_file_location('original_batch38',ROOT/'tools/rebuild-m5-accessory-batch38.py')
base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
def build(output):
 source=ROOT/'web/platform/assets'/ID
 if output.resolve()==source.resolve():raise ValueError('Use an independent empty output')
 plan=json.loads((source/'model-plan.json').read_text())
 if plan['scopeReproducer']['sha256']!=hashlib.sha256(Path(__file__).read_bytes()).hexdigest():raise ValueError('Changed scope wrapper')
 if plan['scopeReproducer']['geometryEngineSha256']!=hashlib.sha256((ROOT/'tools/rebuild-m5-accessory-batch38.py').read_bytes()).hexdigest():raise ValueError('Changed original geometry engine')
 meta,verification=base.build(ID,source,output)
 meta['completeness']=plan['modelCompleteness']
 meta['omittedComponents']=plan['omittedFunctionalComponents']
 base.write(output/'model.json',meta)
 verification['modelSha256']=base.sha((output/'model.json').read_bytes())
 return meta,verification
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
 model,_=build(args.output/ID)
 print(json.dumps({'id':ID,'modelSha256':base.sha((args.output/ID/'model.json').read_bytes()),'geometryEngine':'unchanged batch038','scope':'body-only; included functional mate missing'}))
