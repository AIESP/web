#!/usr/bin/env python3
"""Build and replay 28 manufacturer-family BTB30 observation candidates in ownPCB frames."""
import pathlib,argparse,json,subprocess,hashlib
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--pcb',type=pathlib.Path,required=True);ap.add_argument('--python',required=True);ap.add_argument('--mode',choices=['build','replay'],default='build');ap.add_argument('--assembled-root',type=pathlib.Path);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();cases=read(e/'cases.json');rows=[]
for c in cases:
 ev=e/'products'/c['productId'];target=read(ev/'targets.json');assert target['beforePlanSha256']==c['beforePlanSha256'];assert target['beforeEvidencePath']==c['beforeEvidencePath']
 if a.mode=='build':
  cmds=[[a.python,str(W/'tools/seeed-ee-plus-btb30-drawing-repair-20261202.py'),'--evidence',str(ev),'--pcb',str(a.pcb.resolve())],['node',str(W/'tools/seeed-ee-plus-btb30-drawing-verify-20261202.mjs'),'--source-root',str(a.source_root.resolve()),'--evidence',str(ev),'--output',str(ev/'node-validation.json')]]
 else:
  command=[a.python,str(W/'tools/seeed-ee-plus-btb30-drawing-replay-20261202.py'),'--evidence',str(ev),'--pcb',str(a.pcb.resolve()),'--python',a.python,'--output',str(ev/'strict-replay-and-rebuild.json')]
  if a.assembled_root:command+=['--assembled-root',str(a.assembled_root.resolve())]
  cmds=[command]
 for cmd in cmds:r=subprocess.run(cmd,capture_output=True,text=True);assert r.returncode==0,r.stderr
 plan=read(ev/'change-plan.json');rows.append({'productId':c['productId'],'planPath':c['evidencePath']+'/change-plan.json','planSha256':sha(ev/'change-plan.json'),'files':plan['files'],'catalogChanges':plan['catalogChanges'],'catalogSourceAppends':plan['catalogSourceAppends']});print(c['productId']+' '+a.mode+'PASS',flush=True)
if a.mode=='build':
 j={'schemaVersion':1,'status':'LBF11-manufacturer-family-drawing-BTB30-observation-suffix-and-profile-bounded','beforeCommit':'97fa39d795a97302261f88fc5f1d41e40ecf54b1','firstBareToolsCommit':'e7468c24776e61c4a1c3cfb142c5ed6d59ffc8cc','products':rows,'scope':'28BTB30exterior frames/contactsets+observationanchors, ownPlusJ3FP; manufacturerfamily nominalenvelope, suffix/landpattern/profilebounded; no electrical/mating/firmwarebehavior, each ownPlusPCBplacement; alloldparts/anchors/presentation exact; nofullstack/whole48 claim.'};(e/'aggregate-change-plan.json').write_text(json.dumps(j,indent=2)+'\n')
else:
 original=read(e/'aggregate-change-plan.json');assert rows==original['products'];j={'schemaVersion':1,'productCount':len(rows),'mode':'strictcompact-assembled'if a.assembled_root else'strictcompact','aggregatePlanSha256':sha(e/'aggregate-change-plan.json'),'allPerCaseFourFilesPlanSourceRegistrationAndNegativeFixtureExact':True,'allPerCaseMixedBeforeAfterRejected':True,'actualPlusPCBsha256':sha(a.pcb),'batchToolSha256':sha(pathlib.Path(__file__)),'replayToolSha256':sha(W/'tools/seeed-ee-plus-btb30-drawing-replay-20261202.py'),'repairToolSha256':sha(W/'tools/seeed-ee-plus-btb30-drawing-repair-20261202.py'),'products':rows};(e/'strict-replay-and-rebuild.json').write_text(json.dumps(j,indent=2)+'\n')
