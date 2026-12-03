#!/usr/bin/env python3
"""Read exact candidate Git objects to qualify selected N15 logical hashes; no working-tree authority or release approval."""
import argparse,hashlib,json,pathlib,subprocess,os,re

def require(v,n):
 if not v:raise ValueError(n)
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--repository',type=pathlib.Path,required=True);p.add_argument('--candidate',required=True);p.add_argument('--contract',type=pathlib.Path,required=True);p.add_argument('--expected-contract-sha256',required=True);a=p.parse_args();require(re.fullmatch('[a-f0-9]{40}',a.candidate),'An exact candidate commit is required');raw=a.contract.read_bytes();require(sha(raw)==a.expected_contract_sha256,'Contract digest mismatch');c=json.loads(raw);env={**os.environ,'GIT_NO_LAZY_FETCH':'1','GIT_OPTIONAL_LOCKS':'0','GIT_TERMINAL_PROMPT':'0'};R=a.repository.resolve()
 def git(repo,*args):
  r=subprocess.run(['git','--no-optional-locks','-C',str(repo),*args],capture_output=True,env=env);require(r.returncode==0,'Required exact Git object unavailable locally');return r.stdout
 check=subprocess.run(['git','--no-optional-locks','-C',str(R),'merge-base','--is-ancestor',c['fixedBeforeCore'],a.candidate],env=env,capture_output=True);require(check.returncode==0,'Candidate is not a B9 descendant');layout=json.loads(git(R,'show',a.candidate+':config/material-workspace.json'));logical={};modules={}
 for m in layout['modules']:
  link=m.get('gitlinkPath');
  if not link:continue
  require(not pathlib.PurePosixPath(link).is_absolute()and'..'not in pathlib.PurePosixPath(link).parts,'Unsafe module path');repo=R/link;pin=git(R,'rev-parse',a.candidate+':'+link).decode().strip();prefix=str(pathlib.PurePosixPath(m['path']).relative_to(link));manifest=git(repo,'show',pin+':'+prefix+'/manifest.json');require(sha(manifest)==m['manifestSha256'],'Candidate module manifest digest');modules[m['id']]=(repo,pin,prefix)
  for row in json.loads(manifest)['files']:logical[row['path']]=row
 checked=[]
 for row in c['proposedFinalFiles']:
  name=row['path'];require(not pathlib.PurePosixPath(name).is_absolute()and'..'not in pathlib.PurePosixPath(name).parts,'Unsafe logical path')
  if name in logical:
   entry=logical[name];repo,pin,prefix=modules[entry['storage']['module']];data=git(repo,'show',pin+':'+prefix+'/'+entry['storage']['path'])
  else:
   present=subprocess.run(['git','--no-optional-locks','-C',str(R),'cat-file','-e',a.candidate+':'+name],capture_output=True,env=env);require(present.returncode==0,'Selected N15 logical body missing: '+name);data=git(R,'show',a.candidate+':'+name)
  require(sha(data)==row['sha256']and len(data)==row['bytes'],'Selected N15 logical body differs: '+name);checked.append(name)
 print(json.dumps({'status':'SELECTED_N15_LOGICAL_INPUTS_MATCH_NOT_RELEASE_APPROVAL','candidate':a.candidate,'recordId':c['recordId'],'logicalFiles':len(checked),'workingTreeReadAsAuthority':False,'oldMeasurementIdentityChanged':False,'runtimeExecuted':False,'releaseApproved':False}))
if __name__=='__main__':main()
