#!/usr/bin/env python3
"""Restore one producer stage's historical metadata using only public deltas.
Published geometry remains caller-supplied; this does not manufacture missing NPZ inputs.
"""
import argparse,gzip,hashlib,json,subprocess,sys
from pathlib import Path,PurePosixPath
p=argparse.ArgumentParser();p.add_argument('--recipe-index',type=Path,required=True);p.add_argument('--curated-root',type=Path,required=True);p.add_argument('--published-root',type=Path,required=True);p.add_argument('--output-root',type=Path,required=True);p.add_argument('--stage',required=True);a=p.parse_args();raw=a.recipe_index.read_bytes();d=json.loads(gzip.decompress(raw) if a.recipe_index.name.endswith('.gz') else raw);rows=[r for r in d['rows'] if r['stage']==a.stage];assert rows,'Unknown stage';out=a.output_root.resolve();out.mkdir(parents=True,exist_ok=True);tool=Path(__file__).with_name('round06-json-delta-replay.py');done=[]
for r in rows:
 name=r['targetEvidencePath'];q=PurePosixPath(name);assert not q.is_absolute() and '..' not in q.parts and '\\' not in name
 if not name.startswith(('docs/','tools/')):name='docs/platform/evidence/round06-curated/packets/'+a.stage+'/'+name
 dest=out/name;current=out
 for part in Path(name).parts:
  current=current/part;assert not current.is_symlink(),'Refusing symlink output path'
 if dest.exists():assert hashlib.sha256(dest.read_bytes()).hexdigest()==r['originalMetadataSha256'];continue
 recipe=a.curated_root/r['recipePath'];assert hashlib.sha256(recipe.read_bytes()).hexdigest()==r['recipeSha256'];before=a.published_root/r['finalPublishedMetadataPath'];subprocess.run([sys.executable,str(tool),'--delta',str(recipe),'--before',str(before),'--output',str(dest)],check=True,capture_output=True,text=True);done.append({'path':name,'sha256':hashlib.sha256(dest.read_bytes()).hexdigest()})
print(json.dumps({'stage':a.stage,'restoredMetadataFiles':len(done),'geometryCopied':False,'records':done}))
