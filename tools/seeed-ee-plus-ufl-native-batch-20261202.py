#!/usr/bin/env python3
"""Build and verify explicit samefamily UFL candidates, preserving original ownPCB frames."""
import pathlib,argparse,json,subprocess,hashlib
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--factory-step',type=pathlib.Path,required=True);ap.add_argument('--module-pcb',type=pathlib.Path,required=True);ap.add_argument('--python',required=True);ap.add_argument('--mode',choices=['build','replay'],default='build');ap.add_argument('--assembled-root',type=pathlib.Path);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();cases=read(e/'cases.json');rows=[]
for c in cases:
 ev=e/'products'/c['productId'];target=read(ev/'targets.json');assert target['beforePlanSha256']==c['beforePlanSha256'];assert target['beforeEvidencePath']==c['beforeEvidencePath']
 if a.mode=='build':
  cmds=[[a.python,str(W/'tools/seeed-ee-plus-ufl-native-repair-20261202.py'),'--evidence',str(ev),'--factory-step',str(a.factory_step.resolve()),'--module-pcb',str(a.module_pcb.resolve())],['node',str(W/'tools/seeed-ee-plus-ufl-native-verify-20261202.mjs'),'--source-root',str(a.source_root.resolve()),'--evidence',str(ev),'--output',str(ev/'node-validation.json')]]
 else:
  command=[a.python,str(W/'tools/seeed-ee-plus-ufl-native-replay-20261202.py'),'--evidence',str(ev),'--factory-step',str(a.factory_step.resolve()),'--module-pcb',str(a.module_pcb.resolve()),'--python',a.python,'--output',str(ev/'strict-replay-and-rebuild.json')]
  if a.assembled_root:command+=['--assembled-root',str(a.assembled_root.resolve())]
  cmds=[command]
 for cmd in cmds:r=subprocess.run(cmd,capture_output=True,text=True);assert r.returncode==0,r.stderr
 plan=read(ev/'change-plan.json');rows.append({'productId':c['productId'],'planPath':c['evidencePath']+'/change-plan.json','planSha256':sha(ev/'change-plan.json'),'files':plan['files'],'catalogChanges':plan['catalogChanges']});print(c['productId']+' '+a.mode+'PASS',flush=True)
if a.mode=='build':
 j={'schemaVersion':1,'status':'declared-UFL-family-reference-candidate-supplierunknown-bounded','beforeCommit':'8cc856174123881a3a15d34629bbfece60ec7fd2','firstBareToolsCommit':'c284ffd9dc5836270ba8032a2d2dbe5a35e9d372','products':rows,'scope':'28additionalphysicalANT1referencecomponents and observationanchors, each ownPlusPCBplacement; alloldparts/anchors/presentation exact; nofullstack/whole48 claim.'};(e/'aggregate-change-plan.json').write_text(json.dumps(j,indent=2)+'\n')
else:
 original=read(e/'aggregate-change-plan.json');assert rows==original['products'];j={'schemaVersion':1,'productCount':len(rows),'mode':'strictcompact-assembled'if a.assembled_root else'strictcompact','aggregatePlanSha256':sha(e/'aggregate-change-plan.json'),'allPerCaseFourFilesPlanSourceRegistrationAndNegativeFixtureExact':True,'allPerCaseMixedBeforeAfterRejected':True,'actualFactorySTEPsha256':sha(a.factory_step),'actualPlusPCBsha256':sha(a.module_pcb),'batchToolSha256':sha(pathlib.Path(__file__)),'replayToolSha256':sha(W/'tools/seeed-ee-plus-ufl-native-replay-20261202.py'),'repairToolSha256':sha(W/'tools/seeed-ee-plus-ufl-native-repair-20261202.py'),'products':rows};(e/'strict-replay-and-rebuild.json').write_text(json.dumps(j,indent=2)+'\n')
