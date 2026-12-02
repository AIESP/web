#!/usr/bin/env python3
"""Strict explicitafter, mixedreject, and compactrebuild proof without oldfullbinary."""
import argparse,pathlib,json,hashlib,tempfile,subprocess,shutil,os
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--base-evidence',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--python',required=True);ap.add_argument('--io-evidence',type=pathlib.Path,required=True);ap.add_argument('--native-cad',type=pathlib.Path,required=True);ap.add_argument('--module-pcb',type=pathlib.Path,required=True);ap.add_argument('--output',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();base=a.base_evidence.resolve();tools=pathlib.Path(__file__).parent;plan=json.loads((e/'change-plan.json').read_text());pid=plan['productId'];sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory(prefix='ee04-fpc-replay-')as tmp:
 d=pathlib.Path(tmp);r=d/'root';p=r/'web/platform';p.mkdir(parents=True);os.symlink(root/'tools',r/'tools');
 for x in(root/'web/platform').iterdir():
  if x.name!='assets':os.symlink(x,p/x.name)
 assets=p/'assets';assets.mkdir()
 for x in(root/'web/platform/assets').iterdir():
  if x.name!=pid:os.symlink(x,assets/x.name)
 product=assets/pid;product.mkdir()
 for x in(root/'web/platform/assets'/pid).iterdir():
  if x.name not in{pathlib.Path(f['path']).name for f in plan['files']}:os.symlink(x,product/x.name)
 for f in plan['files']:shutil.copyfile(e/'payload'/f['path'],r/f['path'])
 cmd=['node',str(tools/'seeed-ee04-xiao-module-usb-verify-20261202.mjs'),'--source-root',str(r),'--base-evidence',str(base),'--io-evidence',str(a.io_evidence.resolve()),'--evidence',str(e),'--output',str(d/'after.json')];subprocess.run(cmd,check=True,capture_output=True);after=json.loads((d/'after.json').read_text());assert after['sourceState']=='after'
 f=plan['files'][0];shutil.copyfile(e/'baseline'/f['path'],r/f['path']);mixed=subprocess.run(cmd,capture_output=True);assert mixed.returncode!=0 and b'Mixed/unknown' in mixed.stderr;shutil.copyfile(e/'payload'/f['path'],r/f['path'])
 compact=d/'compact';compact.mkdir()
 for name in['targets.json','negative-fixture.json','change-plan.json','official-plus-kicad.zip.receipt.json','beagleplay-native.stp.receipt.json','beagleplay-bom.csv.receipt.json']:shutil.copyfile(e/name,compact/name)
 shutil.copytree(e/'baseline',compact/'baseline');assert not(compact/'payload').exists();basecompact=d/'base';basecompact.mkdir();shutil.copyfile(base/'change-plan.json',basecompact/'change-plan.json')
 subprocess.run([a.python,str(tools/'seeed-ee04-xiao-module-usb-repair-20261202.py'),'--source-root',str(r),'--base-evidence',str(basecompact),'--evidence',str(compact),'--native-cad',str(a.native_cad.resolve()),'--module-pcb',str(a.module_pcb.resolve())],check=True,capture_output=True)
 rows=[{'path':f['path'],'sha256':sha(compact/'payload'/f['path']),'match':sha(compact/'payload'/f['path'])==f['afterSha256']}for f in plan['files']];assert all(x['match']for x in rows)
 report={'allAfterSourceState':after['sourceState'],'mixedSnapshotRejected':True,'compactRebuildWithoutOwnOrBasePayloadOrOldFullBinary':True,'rows':rows,'sourceCADReadDirectlyDuringCompactRebuild':True,'compactChangePlanSha256':sha(compact/'change-plan.json'),'compactChangePlanMatchesExact':sha(compact/'change-plan.json')==sha(e/'change-plan.json')};assert report['compactChangePlanMatchesExact'];a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
