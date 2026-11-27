#!/usr/bin/env python3
"""All-five empty output, complete filename-set and byte comparison; retained sources only."""
import hashlib,importlib.util,json,pathlib,tempfile
R=pathlib.Path(__file__).resolve().parents[1];sha=lambda b:hashlib.sha256(b).hexdigest();s=importlib.util.spec_from_file_location('builder',R/'tools/rebuild-m5-accessory-batch51.py');g=importlib.util.module_from_spec(s);s.loader.exec_module(g);rows=[]
for id in g.IDS:
 A=R/'web/platform/assets'/id;M=json.loads((A/'model.json').read_bytes());expected=set(M['artifacts'])|{'model.json','model-plan.json'};checks=[]
 with tempfile.TemporaryDirectory(prefix='source51-byte-rebuild-')as tmp:
  out=pathlib.Path(tmp)/'output';g.build(id,A,out);assert {p.name for p in out.iterdir()if p.is_file()}==expected
  for f in sorted(expected):
   b=(out/f).read_bytes();assert b==(A/f).read_bytes(),(id,f);checks.append({'file':f,'bytes':len(b),'sha256':sha(b)})
 rows.append({'id':id,'status':'byte-identical','modelSha256':sha((A/'model.json').read_bytes()),'files':len(checks),'fileChecks':checks})
result={'schemaVersion':'1','method':'Current pinned builder, retained source files only, new empty output directory per SKU. Complete filename set and every byte compared, no Git-history fallback/network. Cold restart outputs are NEW, no old acceptance inherited.','builderSha256':sha((R/'tools/rebuild-m5-accessory-batch51.py').read_bytes()),'results':rows};(R/'docs/platform/evidence/m5-accessory-batch51/offline-rebuild.json').write_text(json.dumps(result,indent=2)+'\n');print([(r['id'],r['files'],r['status'])for r in rows])
