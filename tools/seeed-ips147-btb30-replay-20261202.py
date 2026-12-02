#!/usr/bin/env python3
"""Rebuild the source-scoped BTB repair with independently replayed source audits."""
import argparse,pathlib,json,gzip,hashlib,tempfile,subprocess,sys,shutil
p=argparse.ArgumentParser();p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--source-assets',type=pathlib.Path,required=True,help='Full sameSKU raw assets including originalCAD/hostPCB and three new source documents');g=p.add_mutually_exclusive_group(required=True);g.add_argument('--before',type=pathlib.Path);g.add_argument('--assembled-after',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence.resolve();W=pathlib.Path(__file__).resolve().parents[1];read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());plan=read(E/'change-plan.json');reg=read(E/'source-registration.json');neg=read(E/'negative-fixture.json')
def require(v,n):
 if not v:raise ValueError(n)
def run(tool,args):return subprocess.run([sys.executable,str(W/'tools'/tool),*map(str,args)],check=True,capture_output=True,text=True)
with tempfile.TemporaryDirectory(prefix='ips147-btb-replay-')as tmp:
 T=pathlib.Path(tmp);B=a.before
 if a.assembled_after:
  A=a.assembled_after;require(fs(A/'model.json')==plan['files'][0]['afterSha256'],'Actual assembled after model');afterbin=(A/'geometry.bin').read_bytes();require(sha(afterbin)==next(f['afterSha256']for f in plan['files']if f['path'].endswith('/geometry.bin')),'Actual assembled after geometry');B=T/'before';B.mkdir();(B/'geometry.bin').write_bytes(afterbin[:neg['beforeGeometryBytes']]);fixture=json.loads(gzip.decompress((E/'before-json-fixture.json.gz').read_bytes()))
  for n,text in fixture.items():(B/n).write_text(text)
 before=json.loads((B/'model.json').read_text());require(fs(B/'model.json')==neg['beforeModelSha256']and fs(B/'geometry.bin')==neg['beforeGeometrySha256']and fs(B/'model-plan.json')==before['artifacts']['model-plan.json'],'Exact prior three assets')
 source=a.source_assets.resolve();require(fs(source/'source.stp')==reg['sourceCADsha256'],'Actual rawCAD')
 body=T/'body.json';distance=T/'distance.json';module=T/'module.json'
 run('seeed-ips147-btb30-body-audit-20261202.py',['--source-assets',source,'--before',B,'--output',body]);require(read(body)==read(E/'original-body-ownership-audit.json'),'Source bodyownership audit')
 run('seeed-ips147-btb30-body-distance-20261202.py',['--source-assets',source,'--before',B,'--body-audit',body,'--output',distance]);require(read(distance)==json.loads(gzip.decompress((E/'source-body-distance.json.gz').read_bytes())),'Independent original face-distance audit')
 run('seeed-ips147-btb30-module-registration-20261202.py',['--before',B,'--source-assets',source,'--host-pcb',source/'source-v1.kicad_pcb','--host-registration',E/'host-origin-fixture.json','--module-pcb',source/'plus-native.kicad_pcb','--module-archive',source/'plus-v11-kicad.zip','--photo-receipt',E/'own-photo-detail-receipt.json','--output',module]);require(read(module)==read(E/'module-pcb-registration.json'),'Own-reference/independent4edge registration audit')
 raw=T/'source-dir';raw.mkdir();records=read(E/'new-source-records.json');q=next(r for r in records if r['id']=='plus-v11-kicad-archive');pdf=next(r for r in records if r['id']=='lbf-family-header-drawing')
 for target,name in [('official-plus-kicad.zip','plus-v11-kicad.zip'),('plus-native.kicad_pcb','plus-native.kicad_pcb'),('lxw-LBF-family-manufacturer.pdf','lbf-header-family.pdf')]:shutil.copyfile(source/name,raw/target)
 (raw/'official-plus-kicad.zip.receipt.json').write_text(json.dumps(q,ensure_ascii=False,indent=2)+'\n');drawing=T/'drawing.json';drawing.write_text(json.dumps(pdf,ensure_ascii=False,indent=2)+'\n');out=T/'replayed'
 args=['--before',B,'--source-assets',source,'--source-dir',raw,'--registration',module,'--body-audit',body,'--distance-audit',distance,'--drawing-receipt',drawing,'--evidence',out];result=run('seeed-ips147-btb30-rebuild-20261202.py',args);rows=[]
 for f in plan['files']:
  produced=out/'payload'/f['path'];require(fs(produced)==f['afterSha256'],'Regenerated final '+f['path']);rows.append({'path':f['path'],'sha256':fs(produced),'exact':True})
 for name in ['source-registration.json','negative-fixture.json','change-plan.json']:require((out/name).read_bytes()==(E/name).read_bytes(),'Deterministic source/plan output '+name)
 # Reproduce the original strict classifier criterion failure without altering any model.
 strict=subprocess.run([sys.executable,'-O',str(W/'tools/seeed-ips147-btb30-body-audit-20261202.py'),'--source-assets',str(source),'--before',str(B),'--output',str(T/'strict-negative.json'),'--strict-solid-classification'],capture_output=True,text=True);require(strict.returncode!=0 and read(T/'strict-negative.json')['classifierStates']['TopAbs_State.TopAbs_OUT']==37,'Original37OUT criterion mustremainnegative')
 bad=T/'wrong-before';bad.mkdir()
 for n in['model.json','model-plan.json','geometry.bin']:shutil.copyfile(B/n,bad/n)
 x=read(bad/'model.json');x['id']='negative-wrong-before';(bad/'model.json').write_text(json.dumps(x)+'\n');badArgs=args.copy();badArgs[1]=bad;badArgs[-1]=T/'negative-output';wrong=subprocess.run([sys.executable,'-O',str(W/'tools/seeed-ips147-btb30-rebuild-20261202.py'),*map(str,badArgs)],capture_output=True,text=True);require(wrong.returncode!=0,'Wrong before accepted')
 report={'schemaVersion':1,'mode':'assembled-after-no-own-payload'if a.assembled_after else'compact-source','allSevenFinalAssetBytesAndPlanRegistrationExact':True,'allThreeIndependentActualSourceAuditsReplayed':True,'originalSolidClassifier37OUTReproducedAsNegative':True,'originalThresholdNotWidened':True,'wrongBeforePythonOptimizedRejected':True,'beforeModelSha256':neg['beforeModelSha256'],'afterModelSha256':plan['files'][0]['afterSha256'],'rows':rows,'producerSummary':json.loads(result.stdout),'noGPUResigningOrMatingCertification':True};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
