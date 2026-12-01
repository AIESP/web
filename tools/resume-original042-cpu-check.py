#!/usr/bin/env python3
"""Fail-closed currentA091 actualCPU/model/PNG identity check, not oldSHA bridge."""
import argparse,gzip,hashlib,importlib.util,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('curate',Path(__file__).with_name('resume-original042-curate.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--fresh-scenes',type=Path);a=p.parse_args();binding=json.load(open(a.evidence/'cpu-final-binding.json'));asset=ROOT/'web/platform/assets'/c.ID;mh=c.sha(asset/'model.json');m=json.load(open(asset/'model.json'))
 for file,digest in m['artifacts'].items():assert c.sha(asset/file)==digest,file
 for key in ['full','portCamera']:
  r=binding[key];assert r['modelSha256']==mh;f=r['portableFixture'];path=a.evidence/f['file'];assert c.sha(path)==f['sha256'];raw=gzip.decompress(path.read_bytes());assert hashlib.sha256(raw).hexdigest()==f['uncompressedSha256'];scene=c.remap(json.loads(raw),asset);assert scene['modelSha256']==mh and c.cpu.portable_input(scene)==r['completeActualCpuInputSha256']
  if a.fresh_scenes and key=='full':
   fresh=json.load(open(a.fresh_scenes/(c.ID+'.json')));assert fresh['modelSha256']==mh;assert c.cpu.portable_input(fresh)==r['completeActualCpuInputSha256'],'Fresh entireactualCPU input differs'
 for image in binding['images']:assert c.sha(a.evidence/image['file'])==image['sha256']
 print('PASS currentmodel+allartifacts+completeCPUfixtures+retainedPNG/contact'+('+freshactualinput'if a.fresh_scenes else''))
if __name__=='__main__':main()
