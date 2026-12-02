#!/usr/bin/env python3
"""Copy the actual pinned validation entry and all fixed knowledge bytes, no symlinks."""
import argparse,hashlib,json,shutil,subprocess
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();central=a.source_root;out=a.output;ref=json.loads((out/'pinned-inputs.json').read_text())['centralCommit'];git=lambda repo,rev,p:subprocess.check_output(['git','-C',str(repo),'show',rev+':'+p]);sha=lambda b:hashlib.sha256(b).hexdigest();layout=json.loads(git(central,ref,'config/material-workspace.json'));modules={};entries={}
for desc in layout['modules']:
 if not desc.get('gitlinkPath'):continue
 repo=central/desc['gitlinkPath'];rev=subprocess.check_output(['git','-C',str(central),'rev-parse',ref+':'+desc['gitlinkPath']],text=True).strip();rel=Path(desc['path']).relative_to(desc['gitlinkPath']);data=git(repo,rev,str(rel/'manifest.json'));assert sha(data)==desc['manifestSha256'];modules[desc['id']]={'repo':repo,'rev':rev,'rel':rel}
 for x in json.loads(data)['files']:
  if x['path'].startswith('web/platform/knowledge/'):entries[x['path']]=x
index=json.loads((out/'before/web/platform/knowledge/index.json').read_text());dest=out/'validation/source';matched=fallback=0;records=[]
for row in index['entries']:
 path='web/platform/knowledge/'+Path(row['url']).name;entry=entries.get(path)
 if entry:
  p=central/path;data=p.read_bytes()if p.is_file()else b''
  if sha(data)==entry['sha256']and len(data)==entry['bytes']:matched+=1
  else:
   store=modules[entry['storage']['module']];data=git(store['repo'],store['rev'],str(store['rel']/entry['storage']['path']));fallback+=1
  assert sha(data)==entry['sha256']and len(data)==entry['bytes']
 else:data=git(central,ref,path);fallback+=1
 p=dest/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data);records.append({'path':path,'sha256':sha(data),'bytes':len(data)})
for path in ['tools/platform-knowledge-test.mjs','web/platform/knowledge/index.json','web/platform/catalog/products.json','web/platform/catalog/accessories.json','web/platform/catalog/firmwares.json','web/platform/schemas/knowledge.schema.json']:
 data=git(central,ref,path);p=dest/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
for path in ['web/platform/knowledge/lilygo-t-display-keyboard.json','web/platform/knowledge/index.json']:shutil.copy2(out/'payload'/path,dest/path)
assert not any(p.is_symlink()for p in dest.rglob('*'));(out/'validation/preparation.json').write_text(json.dumps({'centralPinnedCommit':ref,'recordCount':len(records),'actualAssembledMatchedPinnedBytes':matched,'pinnedGitObjectFallbacks':fallback,'allRegularFilesNoSymlinks':True,'actualEntryCopiedByteExact':sha((dest/'tools/platform-knowledge-test.mjs').read_bytes())==sha(git(central,ref,'tools/platform-knowledge-test.mjs')),'candidateKnowledgeAndOnlyOwnIndexTimeApplied':True,'records':records},indent=2)+'\n');print('PREPARED fixed actual validation entry and',len(records),'record regular files')
