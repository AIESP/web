#!/usr/bin/env python3
"""Check actual own096 RF knowledge closure and reject unsupported upgrades."""
import argparse,copy,gzip,hashlib,importlib.util,json,pathlib,subprocess,tempfile

def require(v,n):
 if not v:raise ValueError(n)
def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__)
 for name in ['evidence','model-evidence','before-root','after-root','asset-root','output']:p.add_argument('--'+name,type=pathlib.Path,required=True)
 a=p.parse_args();W=pathlib.Path(__file__).resolve().parents[1];E=a.evidence;F=a.model_evidence;pid='seeed-xiao-ips-096';kb=pathlib.Path('web/platform/knowledge')/(pid+'.json');before=read(a.before_root/kb);after=read(a.after_root/kb);plan=read(F/'change-plan.json');reg=read(F/'source-registration.json');model=read(a.asset_root/'web/platform/assets'/pid/'model.json');nr=json.loads(gzip.decompress((F/'numeric-validation.json.gz').read_bytes()));br=json.loads(gzip.decompress((F/'browser-validation.json.gz').read_bytes()));rp=read(E/'replay-plan.json')
 require(sha(F/'change-plan.json')=='16d5c07796c4ec6dfd7092135069ff8530369127bab97772c17a1ed860f274d5','Exact frozen own096 RF plan')
 sp=importlib.util.spec_from_file_location('rf_replay',W/'tools/replay-seeed-ips096-rf-knowledge-20261202.py');replay=importlib.util.module_from_spec(sp);sp.loader.exec_module(replay)
 def check(k):
  require(k['id']==pid and k['facts'][:-1]==before['facts'] and k['sources']==before['sources'] and k['collectionNotes'][:-1]==before['collectionNotes'],'Exact historical prefix')
  for name in before:
   if name not in ['facts','collectionNotes','updatedAt']:require(k[name]==before[name],'Original raw/unknown/runtime metadata changed')
  replay.source_closure(k);na,np=replay.verify_model(k,a.asset_root);require((na,np)==(8,5),'Actual eight artifacts/five readonly mouths')
  v=k['facts'][-1]['value'];fe=v['frozenModelEvidence'];rf=v['mechanicalReview']['nativeRFsocket'];require(v['modelSha256']==plan['files'][0]['afterSha256'] and v['geometrySha256']==model['artifacts']['geometry.bin'] and v['modelPlanSha256']==model['artifacts']['model-plan.json'] and v['sourceManifestSha256']==model['artifacts']['source-manifest.json'],'Current exact hashes')
  require(v['sameSourceAssertions']['sourceReceipts']==before['facts'][-1]['value']['sameSourceAssertions']['sourceReceipts'],'No new source mapping or raw receipt identity')
  require(fe['commit']=='d6520bdd1869125380a1ff4928c9f73ba4c9e42e' and fe['planSha256']==sha(F/'change-plan.json') and fe['sourceRegistrationSha256']==sha(F/'source-registration.json'),'Frozen evidence identity')
  require(fe['originalNumericSha256']==sha(F/'numeric-validation.json.gz') and fe['originalBrowserSha256']==sha(F/'browser-validation.json.gz'),'Actual original numeric/browser bytes')
  require(fe['runtimeSourceHashes']==nr['runtimeHashes']==br['runtimeHashes'] and fe['numericSummary']==nr['summary'] and fe['browserSummary']==br['summary'],'Actual measured source/method and numbers')
  require(fe['browserWasNotRerunForKnowledge'] is True and fe['rendererCondition']['oldADFE424TestsNotResignedTo528'] is True,'No historical GPU resigning')
  require(rf['ownPlacedSourceComponents']==[1063,1064,1065] and rf['actualNativeFaces']==149 and rf['originalSourceMatrixRows']==reg['sourceMatrixRows'] and rf['mouthCenterMm']==reg['mouthCenterMm'] and rf['mouthNormal']==[0,0,-1] and rf['actualSourceFace17ClassifiedSamples']==reg['sourceSampleClassification'],'Own source mouth/pose')
  require(rf['exactShipmentMPNRevisionProven'] is False and rf['partColorVisualEstimate'] is True and v['mechanicalReview']['physicalPixelDepthAndCompleteStackUnknown'] is True and v['wholeProductMechanicalComplete'] is False and v['firmwareSupportAdded'] is False,'Scope/unknowns/readonly upgraded')
 check(after);negative=[]
 cases=[('old-model-as-current',lambda k:k['facts'][-1]['value'].update(modelSha256=before['facts'][-1]['value']['modelSha256'])),('wrong-geometry',lambda k:k['facts'][-1]['value'].update(geometrySha256='0'*64)),('wrong-source-mouth',lambda k:k['facts'][-1]['value']['observablePorts'][-1].update(positionMm=[0,0,0])),('connection-upgrade',lambda k:k['facts'][-1]['value']['observablePorts'][-1].update(allowConnections=True)),('exact-shipment-upgrade',lambda k:k['facts'][-1]['value']['mechanicalReview']['nativeRFsocket'].update(exactShipmentMPNRevisionProven=True)),('whole-complete',lambda k:k['facts'][-1]['value'].update(wholeProductMechanicalComplete=True)),('old-renderer-as-new',lambda k:k['facts'][-1]['value']['frozenModelEvidence']['runtimeSourceHashes'].update(**{'manufacturer-model.js':'e42426b5978a6b9d21cd0c91b8f1af7ea56b5914df656b72ff659b244d637036'})),('wrong-browser-capture',lambda k:k['facts'][-1]['value']['frozenModelEvidence'].update(originalBrowserSha256='0'*64)),('wrong-native-components',lambda k:k['facts'][-1]['value']['mechanicalReview']['nativeRFsocket'].update(ownPlacedSourceComponents=[1089,1090,1091])),('invalid-calendar',lambda k:k.update(updatedAt='2027-02-30T00:00:00Z')),('raw-source-mutation',lambda k:k['sources'][0].update(url='https://example.com/changed')),('pixel-depth-upgrade',lambda k:k['facts'][-1]['value']['mechanicalReview'].update(physicalPixelDepthAndCompleteStackUnknown=False))]
 for name,mutate in cases:
  bad=copy.deepcopy(after);mutate(bad)
  try:check(bad)
  except ValueError:negative.append(name)
  else:raise ValueError('Negative accepted '+name)
 optimized=[]
 with tempfile.TemporaryDirectory()as t:
  t=pathlib.Path(t);badroot=t/'input';dest=badroot/kb;dest.parent.mkdir(parents=True);dest.write_bytes((a.before_root/kb).read_bytes());idx=read(a.before_root/'web/platform/knowledge/index.json');entry=next(e for e in idx['entries']if e['id']==pid);entry['updatedAt']='2026-01-01T00:00:00Z';(badroot/'web/platform/knowledge/index.json').write_text(json.dumps(idx))
  run=subprocess.run(['python3','-O',str(W/'tools/replay-seeed-ips096-rf-knowledge-20261202.py'),'--evidence',str(E),'--root',str(badroot),'--output-root',str(t/'out')],capture_output=True,text=True)
  require(run.returncode!=0 and 'ID index before guard'in run.stderr and not(t/'out').exists(),'Optimized CLI before-index guard');optimized.append('wrong-index-entry')
 report={'schemaVersion':1,'productId':pid,'knowledgeBeforeSha256':sha(a.before_root/kb),'knowledgeAfterSha256':sha(a.after_root/kb),'actualArtifacts':8,'actualReadonlyPorts':5,'sourceRawAliasAppends':0,'oldFactsSourcesAssetsUTCRuntimeExact':True,'semanticNegativesRejected':negative,'optimizedCLINegativesRejected':optimized,'modelFrozenCommit':'d6520bdd1869125380a1ff4928c9f73ba4c9e42e','modelSha256':plan['files'][0]['afterSha256'],'noNewBrowserOrFetchForKnowledge':True};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
if __name__=='__main__':main()
