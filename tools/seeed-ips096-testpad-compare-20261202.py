#!/usr/bin/env python3
"""Compare actual before/after CPU and GPU results, preserve exact raw numeric payloads."""
import argparse,pathlib,json,hashlib,gzip,math,shutil
p=argparse.ArgumentParser();p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--numeric',type=pathlib.Path,required=True);p.add_argument('--browser-output',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence.resolve();D=a.browser_output.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();n=read(a.numeric);b=read(D/'browser.json');differences=[];leaves=0
def compare(x,y,path=''):
 global leaves
 leaves+=1
 if isinstance(x,(int,float))and not isinstance(x,bool)and isinstance(y,(int,float))and not isinstance(y,bool):d=abs(x-y);assert math.isfinite(d)and d<=1e-9,(path,x,y);differences.append(d);return
 assert type(x)==type(y),(path,type(x),type(y))
 if isinstance(x,dict):
  assert set(x)==set(y),path
  for k in x:compare(x[k],y[k],path+'/'+k)
 elif isinstance(x,list):
  assert len(x)==len(y),path
  for i,(u,v)in enumerate(zip(x,y)):compare(u,v,path+'/'+str(i))
 else:assert x==y,(path,x,y)
for k in['productId','planSha256','sourceRegistrationSha256','runtimeHashes','catalogSha256','checkerSha256','oldWholeGeometryPrefixExact','oldAAPresentationRFAndInputPreserved','unrelatedNativeModuleMasksExact','rows','summary','limits']:compare(n[k],b[k],k)
assert n['planSha256']==sha(E/'change-plan.json');assert n['sourceRegistrationSha256']==sha(E/'source-registration.json')
for source,name in[(a.numeric,'numeric-validation.json.gz'),(D/'browser.json','browser-validation.json.gz')]:(E/name).write_bytes(gzip.compress(source.read_bytes(),mtime=0))
(E/'figures').mkdir(exist_ok=True)
# Captures are already written directly into the evidence figures directory.
report={'schemaVersion':1,'productId':n['productId'],'planSha256':n['planSha256'],'sourceRegistrationSha256':n['sourceRegistrationSha256'],'runtimeHashes':n['runtimeHashes'],'checkerSha256':n['checkerSha256'],'verifierSha256':n['verifierSha256'],'compareToolSha256':sha(pathlib.Path(__file__)),'comparedLeaves':leaves,'maximumAbsoluteDifference':max(differences),'numericTolerance':1e-9,'allStructureAndDecisionsExact':True,'summary':n['summary'],'actualHeadlessBeforeAfterLoads':2,'actualPairedViews':6,'rawCaptureHashes':[{'mode':m,'sha256':sha(E/'figures'/(m+'.png')),'bytes':(E/'figures'/(m+'.png')).stat().st_size}for m in['front','back','front-pad-detail','back-pad-detail','side-pad-detail','expanded']],'actualCapturesViewed':['front-pad-detail','back-pad-detail','side-pad-detail'],'browserConsoleMessages':'Not independently enumerated; no browser execution exception and actual result delivered','cleanup':read(D/'cleanup.json'),'scope':'Own096 currentPCB/photo-supported19 oval lands and19 actualmask windows; old9circle reference/source conflict preserved. Existing two pad IDs unchanged, add2 readonly side-land observations. Actual oldbinaryprefix/unrelatedmodulemask/AA/RF/input preserved; nativepreviewfoil.04 vsnominalCu.035mm remains explicit; no depthtexture/electrical/firmware/globalassembly certification.'};(E/'browser-numeric-comparison.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'comparedLeaves':leaves,'maxDifference':max(differences),'beforeAfterOvalLandHits':[r['actualPadHits']for r in n['summary']]}))
