#!/usr/bin/env python3
"""Offline reconstruction of batch006 from public model-plan.json and hash-pinned local assets.
Uses the established generic model exporter; no private source queue or network.
Run: PYTHONPATH=<OpenCV location if needed> python tools/rebuild-accessory-batch6.py --scratch /new/directory
"""
import argparse,importlib.util,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-accel-u056','m5stack-unit-color-u009','m5stack-unit-tof-u010','m5stack-unit-tvoc-u088','m5stack-unit-rfid2-u031b']
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--scratch',type=Path,required=True);p.add_argument('ids',nargs='*',choices=IDS);a=p.parse_args()
 spec=importlib.util.spec_from_file_location('rebuild',ROOT/'tools/rebuild-product-model.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
 for id in a.ids or IDS:
  product=module.load_product(ROOT,id);result=module.build(product,a.scratch/id,False);print(json.dumps(dict(id=id,passed=result['passed'],verifiedArtifacts=len(result['verifiedArtifacts']),modelJsonByteIdentical=result['modelJsonByteIdentical'])))
if __name__=='__main__':main()
