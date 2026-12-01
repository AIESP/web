#!/usr/bin/env python3
"""Actual pinned exact A092 hostexamples; no firmware binaries or execution."""
import pathlib,importlib.util,json,hashlib,argparse,concurrent.futures
ap=argparse.ArgumentParser();ap.add_argument('--cache',type=pathlib.Path,required=True);args=ap.parse_args();R=pathlib.Path(__file__).resolve().parents[1];D=args.cache;spec=importlib.util.spec_from_file_location('acq',R/'tools/accessory-batch49/acquire-official-sources.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def collect(spec):
 repo,commit,prefix=spec;folder=D/repo.split('/')[-1];receipt=m.fetch(f'https://api.github.com/repos/{repo}/git/trees/{commit}?recursive=1',folder/'tree.json','host-tree','host-source-tree','Pinned documented A092 '+repo,attempts=1);assert receipt['status']=='fetched';tree=json.loads((folder/'tree.json').read_text());assert tree['truncated']is False;rows=[x for x in tree['tree']if x['path'].startswith(prefix)];assert rows;retained=[]
 for row in rows:
  if row['type']!='blob'or pathlib.Path(row['path']).suffix.lower()not in['.ino','.cpp','.h','.md','.txt']:continue
  p=folder/'host-text'/row['path'];r=m.fetch(f'https://raw.githubusercontent.com/{repo}/{commit}/'+row['path'],p,'host-example','host-source','Pinned exactA092 '+repo+' example',attempts=1);assert r['status']=='fetched';b=p.read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==row['sha'];assert not any(s in b.lower()for s in[b'const uint8_t firmware',b'const unsigned char firmware']);retained.append(dict(path=row['path'],gitBlob=row['sha'],acquisition=r))
 return dict(repository='https://github.com/'+repo,commit=commit,completeTreeEntries=len(tree['tree']),treeAcquisition=receipt,exactSubtree=prefix,exactRows=rows,retainedText=retained)
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as pool:repos=list(pool.map(collect,[('m5stack/M5Atom','5a9faefcdfaff7f01f84914f23f4f252fd321a00','examples/ATOM_BASE/ATOM_Hdriver/'),('m5stack/M5AtomS3','8accfe68d45ac8b31580e3067a0ecedfbf2d49c7','examples/AtomicBase/AtomicHDriver/')]))
attempts=[]
for id,u in[('arduino-guide','https://docs.m5stack.com/en/arduino/projects/atomic/atomic_hdriver_base'),('uiflow1','https://docs.m5stack.com/en/uiflow/blockly/atomic_base/h_driver'),('uiflow2','https://uiflow-micropython.readthedocs.io/en/latest/base/hdriver.html')]:
 r=m.fetch(u,D/(id+'.html'),id,'software-reference',id,attempts=1)
 if r['status']=='failed':r.update(attemptedAt=m.utc(),error=json.loads((D/(id+'.html.failure.json')).read_text())['attempts'][-1]['error'])
 attempts.append(r)
m.put(D/'host-survey.json',dict(repositories=repos,softwareAttempts=attempts,scope='Two documented actualpinned Atom/AtomS3 hostGPIOexamples; not a separatelyprogrammableperipheralMCU image, no binaries/encodedarrays/execution. Not allfactory/communityhostversioninventory.'))
