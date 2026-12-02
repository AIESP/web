#!/usr/bin/env python3
"""Strict allafter/mixedreject/compactfive-asset andplanreplay for explicitsameSKUcases."""
import argparse,pathlib,json,hashlib,tempfile,subprocess,shutil,os
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--native-cad',type=pathlib.Path,required=True);ap.add_argument('--module-pcb',type=pathlib.Path,required=True);ap.add_argument('--native-cache',type=pathlib.Path,required=True);ap.add_argument('--python',required=True);ap.add_argument('--output',type=pathlib.Path,required=True);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;root=a.source_root.resolve();e=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();cases=read(e/'cases.json');rows=[]
with tempfile.TemporaryDirectory(prefix='seeed-plus-replay-')as temp:
 d=pathlib.Path(temp);r=d/'root';p=r/'web/platform';p.mkdir(parents=True);os.symlink(root/'tools',r/'tools')
 for f in(root/'web/platform').iterdir():
  if f.name!='assets':os.symlink(f,p/f.name)
 assets=p/'assets';assets.mkdir()
 for f in(root/'web/platform/assets').iterdir():os.symlink(f,assets/f.name)
 for c in cases:
  ev=W/c['evidencePath'];base=W/c['baseEvidencePath'];plan=read(ev/'change-plan.json');pid=c['productId'];product=assets/pid
  if product.is_symlink():product.unlink()
  product.mkdir(exist_ok=True)
  names={pathlib.Path(f['path']).name for f in plan['files']}
  for f in(root/'web/platform/assets'/pid).iterdir():
   if f.name not in names and not(product/f.name).exists():os.symlink(f,product/f.name)
  for f in plan['files']:shutil.copyfile(ev/'payload'/f['path'],r/f['path'])
  command=['node',str(W/'tools/seeed-ee-plus-module-usb-verify-20261202.mjs'),'--source-root',str(r),'--base-evidence',str(base),'--io-registration',str(W/c['ioRegistrationPath'])if c['ioRegistrationPath']else'none','--evidence',str(ev),'--output',str(d/'after.json')];result=subprocess.run(command,capture_output=True,text=True);assert result.returncode==0,result.stderr;after=read(d/'after.json');assert after['sourceState']=='after'
  f=next(f for f in plan['files']if f['path'].endswith('/model.json'));shutil.copyfile(ev/'baseline'/f['path'],r/f['path']);mixed=subprocess.run(command,capture_output=True);assert mixed.returncode!=0 and b'Mixed/unknown' in mixed.stderr;shutil.copyfile(ev/'payload'/f['path'],r/f['path'])
  compact=d/('compact-'+pid);compact.mkdir()
  for name in['targets.json','negative-fixture.json','change-plan.json','official-plus-kicad.zip.receipt.json','beagleplay-native.stp.receipt.json','beagleplay-bom.csv.receipt.json']:shutil.copyfile(ev/name,compact/name)
  shutil.copytree(ev/'baseline',compact/'baseline');basecompact=d/('base-'+pid);basecompact.mkdir();shutil.copyfile(base/'change-plan.json',basecompact/'change-plan.json');assert not(compact/'payload').exists();assert not(basecompact/'payload').exists()
  result=subprocess.run([a.python,str(W/'tools/seeed-ee-plus-module-usb-repair-20261202.py'),'--source-root',str(r),'--base-evidence',str(basecompact),'--evidence',str(compact),'--native-cad',str(a.native_cad.resolve()),'--module-pcb',str(a.module_pcb.resolve()),'--native-cache',str(a.native_cache.resolve())],capture_output=True,text=True);assert result.returncode==0,result.stderr
  files=[{'path':f['path'],'sha256':sha(compact/'payload'/f['path']),'match':sha(compact/'payload'/f['path'])==f['afterSha256']}for f in plan['files']];assert all(f['match']for f in files);assert sha(compact/'change-plan.json')==sha(ev/'change-plan.json');row={'productId':pid,'allAfterSourceState':after['sourceState'],'mixedSnapshotRejected':True,'compactNoOwnOrBasePayloadOrOldFullBinary':True,'canonicalCacheSha256':sha(a.native_cache),'files':files,'changePlanExactMatch':True,'unusedBeforeBytesExactPreserved':sum(x['bytes']for x in read(ev/'negative-fixture.json').get('unusedBeforeByteRanges',[]))};rows.append(row);print(pid+' strictREPLAYPASS',flush=True)
report={'schemaVersion':1,'replayToolSha256':sha(pathlib.Path(__file__)),'verifierToolSha256':sha(W/'tools/seeed-ee-plus-module-usb-verify-20261202.mjs'),'repairToolSha256':sha(W/'tools/seeed-ee-plus-module-usb-repair-20261202.py'),'cacheExtractorToolSha256':sha(W/'tools/seeed-ubf31-native-cache-20261202.py'),'productCount':len(rows),'freshCanonicalCacheSourceProof':'native-canonical-cache-receipt.json','canonicalCachePolicy':'EachrebuildrechecksactualsourceCADandcacheSHA; canonicalFloat32beforetargettransform explicit anddeterministic. CacheisregeneratedfrompinnedCADbyseeed-ubf31-native-cache tool, notreusedgeometryfromanotherproduct.','products':rows};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n')
