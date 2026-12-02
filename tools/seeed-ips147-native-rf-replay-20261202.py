#!/usr/bin/env python3
"""Replay the own RF repair from original same-SKU CAD and exact prior state."""
import argparse,pathlib,json,gzip,hashlib,tempfile,subprocess,sys,copy
p=argparse.ArgumentParser();p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--source-assets',type=pathlib.Path,required=True);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--before',type=pathlib.Path);g.add_argument('--assembled-after',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence.resolve();W=pathlib.Path(__file__).resolve().parents[1];read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());plan=read(E/'change-plan.json');reg=read(E/'source-registration.json');fix=read(E/'negative-fixture.json')
def require(v,n):
 if not v:raise ValueError(n)
with tempfile.TemporaryDirectory(prefix='ips147-native-rf-')as tmp:
 T=pathlib.Path(tmp);B=a.before
 if a.assembled_after:
  A=a.assembled_after;require(fs(A/'model.json')==plan['files'][0]['afterSha256'],'Assembled final model exact guard');raw=(A/'geometry.bin').read_bytes();require(sha(raw)==next(f['afterSha256']for f in plan['files']if f['path'].endswith('/geometry.bin')),'Assembled geometry exact guard');beforeBin=raw[:fix['beforeGeometryBytes']];require(sha(beforeBin)==fix['beforeGeometrySha256'],'Inverse exact prefix');B=T/'before';B.mkdir();(B/'geometry.bin').write_bytes(beforeBin);j=json.loads(gzip.decompress((E/'before-json-fixture.json.gz').read_bytes()))
  for name,text in j.items():(B/name).write_text(text)
 for name,h in [('model.json',fix['beforeModelSha256']),('model-plan.json',fix['beforePlanSha256']),('geometry.bin',fix['beforeGeometrySha256'])]:require(fs(B/name)==h,'Exact prior '+name)
 out=T/'replayed';cmd=[sys.executable,str(W/'tools/seeed-ips147-native-rf-repair-20261202.py'),'--before',str(B),'--source-assets',str(a.source_assets),'--source-map',str(E/'source-native-map.json'),'--evidence',str(out)];run=subprocess.run(cmd,check=True,capture_output=True,text=True);rows=[]
 for f in plan['files']:
  actual=out/'payload'/f['path'];require(fs(actual)==f['afterSha256'],'Regenerated final '+f['path']);rows.append({'path':f['path'],'expectedSha256':f['afterSha256'],'replayedSha256':fs(actual),'exact':True})
 for name in ['source-registration.json','change-plan.json','negative-fixture.json']:require((out/name).read_bytes()==(E/name).read_bytes(),'Regenerated source/plan exact '+name)
 # Deliberate wrong before must fail even with Python -O.
 bad=T/'wrong-before';bad.mkdir()
 for name in ['model.json','model-plan.json','geometry.bin']:(bad/name).write_bytes((B/name).read_bytes())
 m=read(bad/'model.json');m['id']='negative-wrong-before';(bad/'model.json').write_text(json.dumps(m)+'\n');badOut=T/'bad-output';neg=subprocess.run([sys.executable,'-O',str(W/'tools/seeed-ips147-native-rf-repair-20261202.py'),'--before',str(bad),'--source-assets',str(a.source_assets),'--source-map',str(E/'source-native-map.json'),'--evidence',str(badOut)],capture_output=True,text=True);require(neg.returncode!=0,'Wrong before accepted');require(not(badOut/'payload/web/platform/assets/seeed-xiao-ips-147/model.json').exists(),'Negative wrote candidate')
 report={'schemaVersion':1,'mode':'assembled-after-no-own-payload'if a.assembled_after else'compact-original-source','sourceCADsha256':reg['sourceCADsha256'],'threeFinalAssetsAndSourceRegistrationPlanExact':True,'inverseOldGeometryPrefixExact':True,'beforeModelSha256':fix['beforeModelSha256'],'afterModelSha256':plan['files'][0]['afterSha256'],'wrongBeforePythonOptimizedRejected':True,'rows':rows,'producerSummary':json.loads(run.stdout),'noOtherProductOrUnmeasuredGPUClaim':True}
 a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
