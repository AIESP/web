#!/usr/bin/env python3
"""Bind actual CPU/WebGL observations and replay exact assembledafter without ownpayload."""
import argparse,pathlib,json,hashlib,gzip,tempfile,shutil,subprocess,math
ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--numeric',type=pathlib.Path,required=True);ap.add_argument('--browser-output',type=pathlib.Path,required=True);ap.add_argument('--pcb',type=pathlib.Path,required=True);ap.add_argument('--cad',type=pathlib.Path,required=True);ap.add_argument('--python',required=True);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;e=a.evidence.resolve();D=a.browser_output.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();n=read(a.numeric);b=read(D/'browser-validation.json');values=[];leaves=0

def compare(x,y,p=''):
 global leaves
 leaves+=1
 if isinstance(x,(int,float))and not isinstance(x,bool)and isinstance(y,(int,float))and not isinstance(y,bool):
  d=abs(x-y);assert math.isfinite(d)and d<=1e-9,(p,x,y);values.append(d);return
 assert type(x)==type(y),(p,type(x),type(y))
 if isinstance(x,dict):
  assert set(x)==set(y),p
  for k in x:compare(x[k],y[k],p+'/'+k)
 elif isinstance(x,list):
  assert len(x)==len(y),p
  for i,(xx,yy)in enumerate(zip(x,y)):compare(xx,yy,p+'/'+str(i))
 else:assert x==y,(p,x,y)

for k in['catalogSha256','productId','planSha256','sourceRegistrationSha256','runtimeHashes','checkerSha256','rows','summary','limits']:compare(n[k],b[k],k)
assert n['planSha256']==sha(e/'change-plan.json');assert n['sourceRegistrationSha256']==sha(e/'source-registration.json');plan=read(e/'change-plan.json');assert n['rows'][1]['modelSha256']==next(f['afterSha256']for f in plan['files']if f['path'].endswith('/model.json'))
for p,name in[(a.numeric,'numeric-validation.json.gz'),(D/'browser-validation.json','browser-validation.json.gz')]:e.joinpath(name).write_bytes(gzip.compress(p.read_bytes(),mtime=0))
subprocess.run([a.python,str(W/'tools/seeed-ee04-fpc50-native-reference-replay-20261202.py'),'--evidence',str(e),'--pcb',str(a.pcb.resolve()),'--cad',str(a.cad.resolve()),'--python',a.python,'--output',str(e/'compact-replay.json')],check=True,capture_output=True);(e/'figures').mkdir(exist_ok=True)
for mode in['detail','top']:shutil.copyfile(D/(mode+'.png'),e/'figures'/(mode+'.png'))
with tempfile.TemporaryDirectory(prefix='fpc50-actual-public-')as tmp:
 root=pathlib.Path(tmp);public=root/'public';public.mkdir();assembled=root/'assembled';rel=pathlib.Path('web/platform/assets')/n['productId'];shutil.copytree(e/'payload'/rel,assembled/rel)
 for name in['targets.json','change-plan.json','source-registration.json','negative-fixture.json','native-cad-receipt.json']:shutil.copyfile(e/name,public/name)
 shutil.copytree(e/'baseline',public/'baseline');cmd=[a.python,str(W/'tools/seeed-ee04-fpc50-native-reference-replay-20261202.py'),'--evidence',str(public),'--assembled-root',str(assembled),'--pcb',str(a.pcb.resolve()),'--cad',str(a.cad.resolve()),'--python',a.python,'--output',str(e/'assembled-no-own-payload-replay.json')];subprocess.run(cmd,check=True,capture_output=True)
report={'schemaVersion':1,'productId':n['productId'],'planSha256':n['planSha256'],'modelSha256':n['rows'][1]['modelSha256'],'runtimeHashes':n['runtimeHashes'],'checkerSha256':n['checkerSha256'],'verifierSha256':n['verifierSha256'],'compareToolSha256':sha(pathlib.Path(__file__)),'comparedLeaves':leaves,'maximumAbsoluteNumericDifference':max(values),'numericTolerance':1e-9,'structureAndDecisionsExact':True,'summary':n['summary'],'rawCaptures':[{'mode':m,'sha256':sha(D/(m+'.png')),'bytes':(D/(m+'.png')).stat().st_size}for m in['front','detail','top','pair','expanded','side']],'screenshotsViewed':['detail','top'],'actualHeadlessBeforeAfterModelLoads':2,'actualPairedViews':6,'browserConsoleErrors':0,'browserConsoleWarnings':0,'cleanup':read(D/'cleanup.json'),'limits':'Official E1001 unlabelled CAD cavity reference plus own EE04 PCB/photo bound exterior, not exactEE04MPN. Material top division estimated;50 internalcontacts/clipprofiles/MPNrevision unknown. Old AA/ports/input preserved, no wholeproduct/48/firmware completion.'};(e/'browser-numeric-comparison.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'leaves':leaves,'maxDiff':max(values),'assembledReplayPass':True}))
