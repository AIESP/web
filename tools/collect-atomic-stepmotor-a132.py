#!/usr/bin/env python3
import pathlib,importlib.util,json,hashlib,argparse
ap=argparse.ArgumentParser();ap.add_argument('--cache',type=pathlib.Path,required=True);args=ap.parse_args();R=pathlib.Path(__file__).resolve().parents[1];D=args.cache;spec=importlib.util.spec_from_file_location('acq',R/'tools/accessory-batch49/acquire-official-sources.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
commit='1bc38736e61a362080d1dffc4020b3a2a1dff6ae';repo='m5stack/M5-ProductExampleCodes';url=f'https://api.github.com/repos/{repo}/git/trees/{commit}?recursive=1';treeReceipt=m.fetch(url,D/'host-tree.json','host-example-tree','host-source-tree','Pinned official product examples complete tree',attempts=1);assert treeReceipt['status']=='fetched';tree=json.loads((D/'host-tree.json').read_text());assert tree['truncated']is False
rows=[x for x in tree['tree']if x['path'].startswith('AtomBase/Atomic_StepMotor/')];print('MATCH',rows,flush=True);retained=[]
for row in rows:
 if row['type']!='blob' or pathlib.Path(row['path']).suffix.lower()not in['.ino','.h','.cpp','.md','.txt']:continue
 p=D/'host-text'/row['path'];r=m.fetch(f'https://raw.githubusercontent.com/{repo}/{commit}/'+row['path'],p,'host-example','host-source','Pinned exactA132 hostexample',attempts=1);assert r['status']=='fetched';b=p.read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==row['sha'];assert not any(s in b.lower()for s in[b'const uint8_t firmware',b'const unsigned char firmware',b'0x7f,0x45,0x4c,0x46']);retained.append(dict(path=row['path'],gitBlob=row['sha'],acquisition=r))
attempts=[]
for id,u in [('arduino-guide','https://docs.m5stack.com/en/arduino/projects/atomic/atomic_stepmotor_base'),('uiflow1','https://docs.m5stack.com/en/uiflow/blockly/atomic_base/stepmotor'),('uiflow2','https://uiflow-micropython.readthedocs.io/en/latest/base/stepmotor.html')]:
 r=m.fetch(u,D/(id+'.html'),id,'software-reference',id,attempts=1)
 if r['status']=='failed':r.update(attemptedAt=m.utc(),error=json.loads((D/(id+'.html.failure.json')).read_text())['attempts'][-1]['error'])
 attempts.append(r)
m.put(D/'host-survey.json',dict(repository='https://github.com/'+repo,commit=commit,completeTreeEntries=len(tree['tree']),treeAcquisition=treeReceipt,exactSubtree='AtomBase/Atomic_StepMotor',exactRows=rows,retainedText=retained,softwareAttempts=attempts,linkedEasyLoader=dict(url='https://static-cdn.m5stack.com/resource/docs/products/atom/Atomic%20Stepmotor%20Base/ezLoader-752628a3-7b42-46ae-8cf9-9747732a1e5f.exe',status='linked',scope='Own exactproduct hosttest EasyLoader utility; no bytes acquired/executed, not a peripheralMCU image'),scope='Actual pinned ownhostexample, not guestexecution or exhaustive factory/community inventory.'))
