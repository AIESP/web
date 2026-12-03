#!/usr/bin/env python3
"""Verify caller-provided immutable N15 replay inputs. No download, mutation or producer execution."""
import argparse,hashlib,json,pathlib,subprocess,os,re

def require(ok,message):
 if not ok:raise ValueError(message)
def digest(data):return hashlib.sha256(data).hexdigest()
def relative(name):
 p=pathlib.PurePosixPath(name);require(isinstance(name,str)and name and not p.is_absolute()and'..'not in p.parts and'\\'not in name,'Unsafe input path');return p

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--contract',type=pathlib.Path,required=True);p.add_argument('--expected-contract-sha256',required=True);p.add_argument('--root',action='append',default=[],help='bucket=/caller/owned/input-directory');p.add_argument('--bucket',action='append',default=[],help='Explicit bucket(s) to verify; defaults to provided roots');p.add_argument('--material-root',type=pathlib.Path,help='Caller repository containing already present material Git object databases; only for public-before-assets');a=p.parse_args()
 require(re.fullmatch('[a-f0-9]{64}',a.expected_contract_sha256),'Expected contract SHA256 required');body=a.contract.read_bytes();require(digest(body)==a.expected_contract_sha256,'Contract SHA256 mismatch');c=json.loads(body);require(c['schemaVersion']==1 and c['fixedBeforeCore']=='b9d1e8ea800f5cd037e5d3d99ae305a88ee44356','Wrong fixed input contract');roots={}
 for value in a.root:
  name,sep,path=value.partition('=');require(sep and name in c['buckets']and name not in roots,'Unknown/duplicate input root');roots[name]=pathlib.Path(path).resolve()
 buckets=a.bucket or list(roots);require(buckets and len(set(buckets))==len(buckets),'Choose explicit unique input bucket(s)');checked=[];env={**os.environ,'GIT_NO_LAZY_FETCH':'1','GIT_OPTIONAL_LOCKS':'0','GIT_TERMINAL_PROMPT':'0'}
 for name in buckets:
  require(name in c['buckets'],'Unknown bucket');seen={}
  for row in c['buckets'][name]:
   rel=relative(row['path']);require(re.fullmatch('[a-f0-9]{64}',row['sha256'])and(row['bytes']is None or isinstance(row['bytes'],int)and row['bytes']>=0),'Invalid expected content receipt');key=str(rel);require(key not in seen or seen[key]==(row['sha256'],row['bytes']),'Conflicting duplicate input name');seen[key]=(row['sha256'],row['bytes'])
   if name=='public-before-assets'and a.material_root:
    m=row['materialGit'];brand=m['repository'].removesuffix('.git').rstrip('/').split('/')[-1];require(re.fullmatch('[a-z0-9-]+',brand)and re.fullmatch('[a-f0-9]{40}',m['commit']),'Invalid fixed material identity');relative(m['path']);repo=a.material_root.resolve()/'materials'/brand;run=subprocess.run(['git','--no-optional-locks','-C',str(repo),'show',m['commit']+':'+m['path']],capture_output=True,env=env);require(run.returncode==0,'Fixed material object is unavailable locally; no network fallback');data=run.stdout
   else:
    require(name in roots,'Missing caller input root for '+name);base=roots[name];target=base/rel;require(not target.is_symlink()and target.is_file()and target.resolve().is_relative_to(base),'Input missing/symlink/escapes caller root');data=target.read_bytes()
   require((row['bytes']is None or len(data)==row['bytes'])and digest(data)==row['sha256'],'Input SHA/length mismatch: '+name+'/'+key);checked.append({'bucket':name,'path':key,'sha256':row['sha256'],'bytes':len(data),'expectedByteCountKnown':row['bytes']is not None})
 print(json.dumps({'status':'EXACT_CALLER_INPUTS_VERIFIED_NOT_REBUILT','recordId':c['recordId'],'buckets':buckets,'files':len(checked),'bytes':sum(x['bytes']for x in checked),'network':False,'inputsModified':False,'producerExecuted':False,'runtimeOrReleaseApproved':False}))
if __name__=='__main__':main()
