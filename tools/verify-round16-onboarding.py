#!/usr/bin/env python3
"""Read-only public-proposal and caller-supplied original evidence identity checker; no replay/network."""
import argparse,gzip,hashlib,json,os,stat,subprocess,tarfile
from pathlib import Path
H=lambda b:hashlib.sha256(b).hexdigest()
def decode(path):
 b=path.read_bytes();return json.loads(gzip.decompress(b)if path.name.endswith('.gz')else b)
def safe(root,name):
 p=Path(name)
 if p.is_absolute()or'..'in p.parts:raise ValueError('Unsafe relative package path')
 current=root
 for part in p.parts:
  current=current/part
  if current.is_symlink():raise ValueError('Symlink input is not allowed')
 return current
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,required=True);p.add_argument('--manifest',required=True);p.add_argument('--expected-manifest-sha256',required=True);p.add_argument('--source-root',type=Path);p.add_argument('--archive',action='append',default=[],metavar='SHA256=PATH');p.add_argument('--require-originals',action='store_true');a=p.parse_args();root=a.root.resolve();manifest=safe(root,a.manifest);raw=manifest.read_bytes()
 if H(raw)!=a.expected_manifest_sha256:raise ValueError('Proposal manifest digest mismatch')
 rows=decode(manifest)['files'];checked=0
 for e in rows:
  q=safe(root,e['path']);s=q.lstat();b=q.read_bytes()
  if not stat.S_ISREG(s.st_mode)or s.st_nlink!=1 or stat.S_IMODE(s.st_mode)!=e['mode']or len(b)!=e['bytes']or H(b)!=e['sha256']:raise ValueError('Public file receipt mismatch: '+e['path'])
  checked+=1
 archivePaths={};archives={};originals={};missing=[];originalChecked=0
 for pair in a.archive:
  h,path=pair.split('=',1);q=Path(path)
  if q.is_symlink()or H(q.read_bytes())!=h:raise ValueError('Caller archive identity mismatch')
  archivePaths[h]=q
 for e in rows:
  if not e['path'].startswith('docs/platform/round16-onboarding/inputs/'):continue
  for r in decode(safe(root,e['path']))['originalProducerInputs']:originals[r['id']]=r
 env={**os.environ,'GIT_OPTIONAL_LOCKS':'0','GIT_NO_LAZY_FETCH':'1','GIT_TERMINAL_PROMPT':'0'}
 try:
  for ident,r in originals.items():
   loc=r['locator'];b=None;mode=None
   if loc['kind']=='fixed-git'and a.source_root:
    b=subprocess.check_output(['git','-C',str(a.source_root),'show',loc['commit']+':'+loc['path']],env=env,stderr=subprocess.DEVNULL)
    header=subprocess.check_output(['git','-C',str(a.source_root),'ls-tree',loc['commit'],'--',loc['path']],env=env).split(b'\t')[0].split();mode=int(header[0],8)&511
   elif loc['kind']=='archive-member'and loc['archiveSha256']in archivePaths:
    h=loc['archiveSha256']
    if h not in archives:archives[h]=tarfile.open(archivePaths[h])
    m=archives[h].getmember(loc['member'])
    if not m.isfile()or m.issym()or m.islnk():raise ValueError('Original archive member is not an ordinary file')
    b=archives[h].extractfile(m).read();mode=m.mode&511
   if b is None:missing.append(ident);continue
   if H(b)!=r['sha256']or len(b)!=r['bytes']or mode!=r['mode']:raise ValueError('Original evidence identity mismatch: '+ident)
   originalChecked+=1
 finally:
  for t in archives.values():t.close()
 if a.require_originals and missing:raise ValueError('Caller did not supply all declared original evidence inputs')
 print(json.dumps({'status':'IDENTITY_CHECK_ONLY_NOT_PRODUCER_REPLAY_OR_ACCEPTANCE','publicFilesChecked':checked,'fixedOriginalInputsChecked':originalChecked,'originalInputsNotSupplied':len(missing),'rawManufacturerCapturesNotProvidedOrCertifiedByThisCheck':True,'networkOrSourceWrites':False},indent=2))
if __name__=='__main__':main()
