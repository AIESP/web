#!/usr/bin/env python3
"""Rebuild the one-record inspection after into a new caller output file."""
import argparse,copy,hashlib,json
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--before-file',type=Path,required=True);p.add_argument('--contract',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
sha=lambda b:hashlib.sha256(b).hexdigest()
raw=a.before_file.read_bytes();c=json.loads(a.contract.read_bytes());assert sha(raw)==c['beforeSha256']
before=json.loads(raw);assert before['id']==c['id']=='m5stack-k151'
for key,n in c['preserveBeforeFactsSourcesAssets'].items():assert len(before[key])==n
after=copy.deepcopy(before);after['facts'].extend(c['appendFacts']);after['updatedAt']=c['updatedAt']
data=(json.dumps(after,ensure_ascii=False,indent=2)+'\n').encode();assert sha(data)==c['afterSha256'] and len(data)==c['afterBytes']
assert a.output.resolve()!=a.before_file.resolve() and not a.output.exists(),'Use a new scratch output; source is never replaced.'
a.output.parent.mkdir(parents=True,exist_ok=True)
with a.output.open('xb')as f:f.write(data)
print(json.dumps({'id':c['id'],'sha256':sha(data),'bytes':len(data),'sourceWritten':False,'indexWholeReplacementCreated':False}))
