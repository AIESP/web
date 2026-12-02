#!/usr/bin/env python3
"""Place one recorded producer's code versions into a fresh owned replay tree."""
import argparse,gzip,hashlib,json,shutil
from pathlib import Path,PurePosixPath
p=argparse.ArgumentParser();p.add_argument('--code-index',type=Path,required=True);p.add_argument('--curated-root',type=Path,required=True);p.add_argument('--published-root',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--stage',required=True);a=p.parse_args();assert not a.output.exists();a.output.mkdir(parents=True);raw=a.code_index.read_bytes();d=json.loads(gzip.decompress(raw) if a.code_index.name.endswith('.gz') else raw);rows=[r for r in d['versions'] if a.stage in r.get('stages',[r['stage']])];assert rows,'Unknown producer stage';done=[]
for r in rows:
 path=r['path'];q=PurePosixPath(path);assert not q.is_absolute() and '..' not in q.parts and '\\' not in path
 if r.get('publicPath'):src=a.curated_root/r['publicPath'];expected=r['sanitizedSha256']
 else:src=a.published_root/path;expected=r['originalSha256']
 b=src.read_bytes();assert hashlib.sha256(b).hexdigest()==expected,path
 dest=a.output/path if path.startswith('tools/') else a.output/'docs/platform/evidence/round06-curated/packets'/a.stage/path;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(b);done.append({'path':str(dest.relative_to(a.output)),'sha256':expected})
print(json.dumps({'stage':a.stage,'copiedCode':done,'sourceTreeModified':False,'inputs':'Hydrate stage data and restore guarded metadata separately; explicit source/archive inputs remain caller requirements.'}))
