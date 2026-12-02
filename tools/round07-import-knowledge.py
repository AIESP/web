#!/usr/bin/env python3
"""Import one SHA-pinned KB from its material Git commit into a caller-owned output."""
import argparse,hashlib,json,pathlib,subprocess
p=argparse.ArgumentParser();p.add_argument('--contract',required=True);p.add_argument('--before',required=True);p.add_argument('--material-repo',required=True);p.add_argument('--output',required=True);a=p.parse_args();c=json.loads(pathlib.Path(a.contract).read_bytes());src=pathlib.Path(a.before);out=pathlib.Path(a.output)
if src.resolve()==out.resolve():raise SystemExit('output must differ from baseline')
before=src.read_bytes();h=lambda b:hashlib.sha256(b).hexdigest()
if h(before)!=c['beforeSha256']or len(before)!=c['beforeBytes']:raise SystemExit('before SHA/bytes mismatch')
m=c['afterMaterial'];after=subprocess.check_output(['git','show',m['commit']+':'+m['path']],cwd=a.material_repo)
if h(after)!=c['afterSha256']or len(after)!=c['afterBytes']:raise SystemExit('after SHA/bytes mismatch')
b=json.loads(before);v=json.loads(after)
if b['id']!=c['id']or v['id']!=c['id']or v['facts'][:len(b['facts'])]!=b['facts']or v['sources'][:len(b['sources'])]!=b['sources']:raise SystemExit('id or old fact/source prefix guard failed')
out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(after);print(json.dumps({'id':c['id'],'sha256':h(after),'bytes':len(after),'indexPolicy':'Apply contract indexEntryPatch only after complete before-entry equality.'}))
