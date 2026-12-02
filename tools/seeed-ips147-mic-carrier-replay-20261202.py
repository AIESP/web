#!/usr/bin/env python3
"""Reproduce native MIC carrier partition, pad restoration and explicit source negatives."""
import argparse,pathlib,json,hashlib,gzip,tempfile,subprocess,sys,shutil
p=argparse.ArgumentParser();p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--source-assets',type=pathlib.Path,required=True);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--before',type=pathlib.Path);g.add_argument('--assembled-after',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();W=pathlib.Path(__file__).resolve().parents[1];E=a.evidence.resolve();source=a.source_assets.resolve();read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());plan=read(E/'change-plan.json');neg=read(E/'negative-fixture.json')
def require(v,s):
 if not v:raise ValueError(s)
def run(tool,args):return subprocess.run([sys.executable,str(W/'tools'/tool),*map(str,args)],check=True,capture_output=True,text=True)
with tempfile.TemporaryDirectory(prefix='ips147-mic-replay-')as tmp:
 T=pathlib.Path(tmp);B=a.before
 if a.assembled_after:
  A=a.assembled_after;require(fs(A/'model.json')==plan['files'][0]['afterSha256'],'Exact actual assembled after');b=(A/'geometry.bin').read_bytes();require(sha(b)==next(f['afterSha256']for f in plan['files']if f['path'].endswith('/geometry.bin')),'Final geometry');B=T/'before';B.mkdir();(B/'geometry.bin').write_bytes(b[:neg['beforeGeometryBytes']]);fixture=json.loads(gzip.decompress((E/'before-json-fixture.json.gz').read_bytes()))
  for name,text in fixture.items():(B/name).write_text(text)
 require(fs(B/'model.json')==neg['beforeModelSha256']and fs(B/'geometry.bin')==neg['beforeGeometrySha256'],'Exact SKTA before');out=T/'generated';args=['--before',B,'--source-assets',source,'--evidence',out];result=run('seeed-ips147-mic-carrier-repair-20261202.py',args);rows=[]
 for f in plan['files']:
  q=out/'payload'/f['path'];require(fs(q)==f['afterSha256'],'Reproduced final '+f['path']);rows.append({'path':f['path'],'sha256':fs(q),'exact':True})
 for name in['change-plan.json','source-registration.json','negative-fixture.json','initial-original-face-distance-audit.json','native-boundary-qualification.json']:require((E/name).read_bytes()==(out/name).read_bytes(),'Actual source proof/plan byte closure '+name)
 overlap=T/'source-overlap.json';run('seeed-ips147-source-layer-intersection-20261202.py',['--source-assets',source,'--output',overlap]);require((E/'unchanged-source-FPC-LCM-overlap.json').read_bytes()==overlap.read_bytes(),'Actual unchanged source CAD envelope overlap negative')
 strict=T/'strict-face-negative';r=subprocess.run([sys.executable,'-O',str(W/'tools/seeed-ips147-mic-carrier-repair-20261202.py'),'--before',str(B),'--source-assets',str(source),'--evidence',str(strict),'--strict-face-only'],capture_output=True,text=True);require(r.returncode!=0 and read(strict/'initial-original-face-distance-audit.json')['strictCriterionPassed']is False,'Original face-only criterion mustremain negative');require(not any((strict/'payload').rglob('*.*')),'Strict negative wrote any asset')
 bad=T/'wrong-before';bad.mkdir()
 for name in['model.json','model-plan.json','geometry.bin']:shutil.copyfile(B/name,bad/name)
 x=read(bad/'model.json');x['id']='wrong-before-negative';(bad/'model.json').write_text(json.dumps(x)+'\n');r=subprocess.run([sys.executable,'-O',str(W/'tools/seeed-ips147-mic-carrier-repair-20261202.py'),'--before',str(bad),'--source-assets',str(source),'--evidence',str(T/'bad-output')],capture_output=True,text=True);require(r.returncode!=0,'Wrong before accepted under optimizedPython')
 report={'schemaVersion':1,'mode':'assembled-after-no-own-payload'if a.assembled_after else'compact-source','afterModelSha256':plan['files'][0]['afterSha256'],'allThreeAssetsSourceProofAndPlanByteExact':True,'oldMicBodyAndRemainingPackedVerticesExact':True,'originalStrictFaceOnlyOptimizedNegativeReproduced':True,'fixedNativeClassifierAndStoredEdgeToleranceNotModified':True,'nativeFPCSourceEnvelopeOverlapNegativeReproduced':True,'wrongBeforeOptimizedRejected':True,'rows':rows,'producerSummary':json.loads(result.stdout),'noOldWholeMeshRebuildOrBrowserResigningClaim':True};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
