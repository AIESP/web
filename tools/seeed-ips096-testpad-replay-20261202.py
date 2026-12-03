#!/usr/bin/env python3
"""Replay own096 source-supported oval repair from exact original sources, without own payload dependency."""
import argparse,pathlib,json,gzip,hashlib,tempfile,subprocess,sys
def require(v,n):
 if not v:raise ValueError(n)
p=argparse.ArgumentParser(description=__doc__)
for n in ['evidence','source-assets','manufacturer-inputs','output']:p.add_argument('--'+n,type=pathlib.Path,required=True)
g=p.add_mutually_exclusive_group(required=True);g.add_argument('--before',type=pathlib.Path);g.add_argument('--assembled-after',type=pathlib.Path);a=p.parse_args();W=pathlib.Path(__file__).resolve().parents[1];E=a.evidence;read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();plan=read(E/'change-plan.json');r=read(E/'source-registration.json');inputReceipts=read(E/'manufacturer-input-receipts.json')
for f in plan['unchangedFiles']:require(sha(a.source_assets/pathlib.Path(f['path']).name)==f['sha256'],'Actual unchanged manufacturer artifact')
with tempfile.TemporaryDirectory(prefix='ips096-ovals-')as tmp:
 T=pathlib.Path(tmp);B=a.before
 if a.assembled_after:
  A=a.assembled_after
  for f in plan['files']:require(sha(A/pathlib.Path(f['path']).name)==f['afterSha256'],'All actual assembled assets guard')
  require(sha(A/'model.json')==plan['files'][0]['afterSha256'],'Actual final model guard');raw=(A/'geometry.bin').read_bytes();require(hashlib.sha256(raw).hexdigest()==next(f['afterSha256']for f in plan['files']if f['path'].endswith('/geometry.bin')),'Actual final binary guard');B=T/'before';B.mkdir();old=raw[:r['beforeGeometryBytes']];require(hashlib.sha256(old).hexdigest()==r['beforeGeometrySha256'],'Inverse exact prefix');(B/'geometry.bin').write_bytes(old);texts=json.loads(gzip.decompress((E/'before-json-fixture.json.gz').read_bytes()))
  for n,text in texts.items():(B/n).write_text(text)
 for f in plan['files']:
  if f['beforeSha256']is not None:require(sha(B/pathlib.Path(f['path']).name)==f['beforeSha256'],'Exact prior asset guard')
 D=T/'source-inputs';D.mkdir()
 for dst,src in [('official-ips096-kicad.zip','ips096-kicad-project.zip'),('host-native.kicad_pcb','ips096-native.kicad_pcb')]:
  raw=(a.manufacturer_inputs/src).read_bytes();require(hashlib.sha256(raw).hexdigest()==next(f['afterSha256']for f in plan['files']if f['path'].endswith('/'+src)),'Actual manufacturer raw input');(D/dst).write_bytes(raw)
 for n,doc in [('official-ips096-kicad.zip.receipt.json',inputReceipts['archive']),('host-native.kicad_pcb.extraction.json',inputReceipts['member'])]:(D/n).write_text(json.dumps(doc,indent=2)+'\n')
 registration=T/'registration.json';registration.write_text(json.dumps(r['ownPCBRegistration'],indent=2)+'\n');out=T/'replayed';cmd=[sys.executable,str(W/'tools/seeed-ips096-testpad-repair-20261202.py'),'--before',str(B),'--source-assets',str(a.source_assets),'--source-dir',str(D),'--registration',str(registration),'--evidence',str(out)];run=subprocess.run(cmd,check=True,capture_output=True,text=True);rows=[]
 for f in plan['files']:
  actual=out/'payload'/f['path'];require(sha(actual)==f['afterSha256'],'Replayed exact final asset '+f['path']);rows.append({'path':f['path'],'sha256':sha(actual),'exact':True})
 for n in ['source-registration.json','change-plan.json']:require((out/n).read_bytes()==(E/n).read_bytes(),'Replayed exact source/plan '+n)
 bad=T/'wrong-before';bad.mkdir()
 for n in ['model.json','model-plan.json','source-manifest.json','geometry.bin']:(bad/n).write_bytes((B/n).read_bytes())
 m=read(bad/'model.json');m['id']='negative-wrong-before';(bad/'model.json').write_text(json.dumps(m));negcmd=cmd.copy();negcmd[0:1]=[sys.executable,'-O'];negcmd[negcmd.index('--before')+1]=str(bad);negcmd[negcmd.index('--evidence')+1]=str(T/'negative-output');neg=subprocess.run(negcmd,capture_output=True,text=True);require(neg.returncode!=0 and'Exact RF stage before'in neg.stderr,'Optimized wrong-before guard');require(not(T/'negative-output/payload/web/platform/assets/seeed-xiao-ips-096/model.json').exists(),'Negative wrote model')
 report={'schemaVersion':1,'mode':'assembled-after-no-own-payload'if a.assembled_after else'original-before-and-manufacturer-inputs','allSixAssetsSourceRegistrationAndPlanExact':True,'wrongBeforePythonOptimizedRejected':True,'oldBinaryPrefixInverseExact':True,'rows':rows,'producerSummary':json.loads(run.stdout),'noNewNetworkOrGPUForReplay':True};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
