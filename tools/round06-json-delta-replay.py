#!/usr/bin/env python3
"""Replay one guarded public KB/entity delta into a new caller-owned file."""
import argparse,copy,gzip,hashlib,json
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--delta',type=Path,required=True);p.add_argument('--before',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();assert not a.output.exists();sha=lambda b:hashlib.sha256(b).hexdigest();raw=a.delta.read_bytes();d=json.loads(gzip.decompress(raw) if a.delta.name.endswith('.gz') else raw);before=a.before.read_bytes();assert sha(before)==d['beforeSha256'],'Before SHA guard failed';v=json.loads(before)
for op in d['operations']:
 path=op['path'];assert path.startswith('/');parts=[s.replace('~1','/').replace('~0','~') for s in path[1:].split('/')];parent=v
 for k in parts[:-1]:parent=parent[int(k)] if isinstance(parent,list) else parent[k]
 key=parts[-1];idx=int(key) if isinstance(parent,list) and key!='-' else key
 if op['op']=='test':assert parent[idx]==op['value'],path
 elif op['op']=='add':
  if isinstance(parent,list):parent.append(copy.deepcopy(op['value'])) if key=='-' else parent.insert(idx,copy.deepcopy(op['value']))
  else:assert key not in parent;parent[key]=copy.deepcopy(op['value'])
 elif op['op']=='replace':parent[idx]=copy.deepcopy(op['value'])
 elif op['op']=='remove':del parent[idx]
 else:raise ValueError(op['op'])
def ordered(value,ptr=''):
 if isinstance(value,dict):
  keys=d.get('objectKeyOrder',{}).get(ptr,list(value));assert set(keys)==set(value)
  return {k:ordered(value[k],ptr+'/'+k.replace('~','~0').replace('/','~1')) for k in keys}
 if isinstance(value,list):return [ordered(x,ptr+'/'+str(i)) for i,x in enumerate(value)]
 return value
v=ordered(v)
s=d['serialization'];data=before if s.get('verbatimIdentity') else (json.dumps(v,ensure_ascii=s['ensure_ascii'],indent=s['indent'])+('\n' if s['newline'] else '')).encode();assert sha(data)==d['afterSha256'],'After serialization SHA guard failed';a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_bytes(data);print(json.dumps({'sha256':sha(data),'bytes':len(data),'operations':len(d['operations'])}))
