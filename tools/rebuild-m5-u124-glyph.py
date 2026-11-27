#!/usr/bin/env python3
"""Rebuild only U124 from retained packet33 inputs, with sorted artifact manifest."""
from pathlib import Path
import argparse,importlib.util,json,hashlib
R=Path(__file__).resolve().parents[1];spec=importlib.util.spec_from_file_location('batch33',R/'tools/rebuild-m5-accessory-batch33.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base);ID='m5stack-unit-id-u124';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def build(src,out):
 import shapely,numpy,cv2,trimesh
 assert shapely.__version__=='2.2.0'and numpy.__version__=='2.3.5'and cv2.__version__=='4.12.0'and trimesh.__version__=='5.2.0','Use packet-pinned requirements/PYTHONPATH before touching artifacts'
 m,v=base.build(ID,src,out);m['artifacts']=dict(sorted(m['artifacts'].items()));base.write(out/'model.json',m);v['modelSha256']=sha(out/'model.json');return m,v
if __name__=='__main__':
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('--output',type=Path,required=True);a=a.parse_args();m,v=build(R/'web/platform/assets'/ID,a.output/ID);print(v['modelSha256'])
