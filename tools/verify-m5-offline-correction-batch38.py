#!/usr/bin/env python3
"""Empty-output verification of all five models after the private plate fix.

When a narrow checkout omits an unchanged model, the retained baseline commit
provides its exact committed bytes. All five outputs use the CURRENT builder.
"""
import hashlib,importlib.util,json,pathlib,subprocess,tempfile
R=pathlib.Path(__file__).resolve().parents[1];BASE='910ac80621a9e166c30ff59c5fbef7edd265024d'
sha=lambda b:hashlib.sha256(b).hexdigest()
spec=importlib.util.spec_from_file_location('builder',R/'tools/rebuild-m5-accessory-batch38.py');g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
def git(path):return subprocess.check_output(['git','show',BASE+':'+path],cwd=R)
rows=[]
for id in g.IDS:
 path='web/platform/assets/'+id+'/';present=(R/path/'model.json').is_file()
 def read(f):return (R/path/f).read_bytes()if present else git(path+f)
 mb=read('model.json');m=json.loads(mb);plan=read('model-plan.json');expected=set(m['artifacts'])|{'model.json','model-plan.json'}
 with tempfile.TemporaryDirectory(prefix='m5-plate-offline-')as temp:
  temp=pathlib.Path(temp);src=temp/'source';out=temp/'output';src.mkdir()
  for f in sorted(expected):(src/f).write_bytes(read(f))
  g.build(id,src,out);actual={p.name for p in out.iterdir()if p.is_file()};assert actual==expected,(id,'filename-set',actual^expected)
  checks=[]
  for f in sorted(expected):
   before=read(f);after=(out/f).read_bytes();assert before==after,(id,f,'changed');checks.append({'file':f,'bytes':len(after),'sha256':sha(after)})
 rows.append({'id':id,'files':len(checks),'modelSha256':sha(mb),'status':'byte-identical','retainedInputSource':'current-checkout'if present else BASE,'fileChecks':checks})
result={'schemaVersion':'1','method':'CURRENT builder, retained inputs only, empty output; complete filename set and every byte compared for all five, sequential temporary directories; no network. Missing unchanged source directories in a narrow checkout are read from retained baseline Git commit.','rebuildToolSha256':sha((R/'tools/rebuild-m5-accessory-batch38.py').read_bytes()),'baselineCommit':BASE,'results':rows}
p=R/'docs/platform/evidence/m5-accessory-batch38/offline-rebuild.json';p.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps([{k:v for k,v in x.items()if k!='fileChecks'}for x in rows],indent=2))
