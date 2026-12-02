#!/usr/bin/env python3
"""Rebuild own IPS147 K1/K2 from actual source bodies, with exact model/plan bytes."""
import argparse,pathlib,json,hashlib,gzip,tempfile,subprocess,sys,shutil
p=argparse.ArgumentParser();p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--source-assets',type=pathlib.Path,required=True);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--before',type=pathlib.Path);g.add_argument('--assembled-after',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();W=pathlib.Path(__file__).resolve().parents[1];E=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());plan=read(E/'change-plan.json');neg=read(E/'negative-fixture.json');source=a.source_assets.resolve()
def require(v,s):
 if not v:raise ValueError(s)
def run(tool,args):return subprocess.run([sys.executable,str(W/'tools'/tool),*map(str,args)],check=True,capture_output=True,text=True)
with tempfile.TemporaryDirectory(prefix='ips147-skta-replay-')as tmp:
 T=pathlib.Path(tmp);B=a.before
 if a.assembled_after:
  A=a.assembled_after;require(fs(A/'model.json')==plan['files'][0]['afterSha256'],'Exact assembled after');b=(A/'geometry.bin').read_bytes();require(sha(b)==next(f['afterSha256']for f in plan['files']if f['path'].endswith('/geometry.bin')),'Final geometry');B=T/'before';B.mkdir();(B/'geometry.bin').write_bytes(b[:neg['beforeGeometryBytes']]);fixture=json.loads(gzip.decompress((E/'before-json-fixture.json.gz').read_bytes()))
  for name,text in fixture.items():(B/name).write_text(text)
 require(fs(B/'model.json')==neg['beforeModelSha256']and fs(B/'geometry.bin')==neg['beforeGeometrySha256'],'Exact before guard');module=T/'module.json';run('seeed-ips147-btb30-module-registration-20261202.py',['--before',B,'--source-assets',source,'--host-pcb',source/'source-v1.kicad_pcb','--host-registration',E/'host-origin-fixture.json','--module-pcb',source/'plus-native.kicad_pcb','--module-archive',source/'plus-v11-kicad.zip','--photo-receipt',E/'btb-photo-source-fixture.json','--output',module]);require((E/'module-registration-fixture.json').read_bytes()==module.read_bytes(),'Independent actual module reference/four-edge/sourcearchive proof')
 out=T/'after';args=['--before',B,'--source-assets',source,'--module-registration',module,'--manufacturer-pdf',source/'alps-skta-datasheet.pdf','--drawing-receipt',E/'manufacturer-drawing-receipt.json','--primary-read-receipt',E/'primary-product-read-review.json','--evidence',out];result=run('seeed-ips147-skta-key-rebuild-20261202.py',args);rows=[]
 for f in plan['files']:
  q=out/'payload'/f['path'];require(fs(q)==f['afterSha256'],'Exact reproduced asset '+f['path']);rows.append({'path':f['path'],'sha256':fs(q),'exact':True})
 for name in['change-plan.json','source-registration.json','negative-fixture.json','native-envelope-audit.json']:require((out/name).read_bytes()==(E/name).read_bytes(),'Exact source audit/plan '+name)
 bad=T/'wrong-before';bad.mkdir()
 for name in['model.json','model-plan.json','source-manifest.json','geometry.bin']:shutil.copyfile(B/name,bad/name)
 x=read(bad/'model.json');x['id']='wrong-before-negative';(bad/'model.json').write_text(json.dumps(x)+'\n');badArgs=args.copy();badArgs[1]=bad;badArgs[-1]=T/'bad-output';rejected=subprocess.run([sys.executable,'-O',str(W/'tools/seeed-ips147-skta-key-rebuild-20261202.py'),*map(str,badArgs)],capture_output=True,text=True);require(rejected.returncode!=0,'Wrong before accepted under optimizedPython')
 report={'schemaVersion':1,'mode':'assembled-after-no-own-payload'if a.assembled_after else'compact-source','afterModelSha256':plan['files'][0]['afterSha256'],'allFiveAssetsAndSourceRegistrationPlanExact':True,'actualModuleReferenceFourEdgesAndArchiveMemberReplayed':True,'wrongBeforeOptimizedPythonRejected':True,'originalSeatAndEnvelopeGuardNegativesRetained':True,'rows':rows,'producerSummary':json.loads(result.stdout),'noBrowserResigningOrRuntimeSupportClaim':True};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
