#!/usr/bin/env python3
import argparse,hashlib,json,subprocess,sys,tempfile
from pathlib import Path
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--material-repository',type=Path,required=True);ap.add_argument('--brand-repository',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);ap.add_argument('--fixed-core',type=Path,required=True);a=ap.parse_args();D=a.proposal;plan=json.loads((D/'asset-change-plan.json').read_text());names=['artifact-binding-audit.json','asset-change-plan.json','catalog-change-plan.json','source-checks.json']+[r['payload']for r in plan['files']];rows=[]
with tempfile.TemporaryDirectory(prefix='wave-artifact-replay-')as d:
 subprocess.run([sys.executable,str(Path(__file__).with_name('repair-waveshare-artifact-bindings-20261202.py')),'--source-root',str(a.source_root),'--material-repository',str(a.material_repository),'--brand-repository',str(a.brand_repository),'--output',d],check=True,capture_output=True)
 for n in names:assert(D/n).read_bytes()==(Path(d)/n).read_bytes(),n;rows.append({'path':n,'sha256':sha(D/n),'bytes':(D/n).stat().st_size})
audit=json.loads((D/'artifact-binding-audit.json').read_text());assert len(audit['bodyChecks'])==25 and all(r['bodyMatches']for r in audit['bodyChecks']);assert audit['cadArchiveProof']['matchesRetainedDecodedStep'];before=[];after=[];models=[]
for id in['waveshare-esp32-s3-lcd-1-28-b','waveshare-esp32-touch-lcd-3-5']:
 rel=Path('web/platform/assets')/id;path=a.source_root/rel/'model.json';old=json.loads(path.read_text());newPath=D/'payload'/rel/'model.json';new=json.loads(newPath.read_text())if newPath.exists()else old;checks=[]
 for n,expected in new['artifacts'].items():
  p=D/'payload'/rel/n;actual=p if p.exists()else a.source_root/rel/n;good=sha(actual)==expected;assert good,(id,n);checks.append({'name':n,'declaredAfterSha256':expected,'actualAfterSha256':sha(actual),'bytes':actual.stat().st_size})
 for n,expected in old['artifacts'].items():
  p=a.source_root/rel/n
  if sha(p)!=expected:before.append({'id':id,'name':n,'declaredSha256':expected,'actualSha256':sha(p),'bytes':p.stat().st_size})
 if id.endswith('1-28-b'):assert old==new
 else:
  expected=json.loads(path.read_text());expected['artifacts']['model-plan.json']=sha(a.source_root/rel/'model-plan.json');assert expected==new;assert old['parts']==new['parts']and old['derivedParts']==new['derivedParts']and old['presentation']==new['presentation']and old.get('connectorAnchors')==new.get('connectorAnchors')and old['provenance']==new['provenance']
 models.append({'id':id,'modelBeforeSha256':sha(path),'modelAfterSha256':sha(newPath)if newPath.exists()else sha(path),'allArtifactChecks':checks,'geometrySha256':sha(a.source_root/rel/old['binary']),'physicalMetadataAndGeometryUnchanged':True})
assert len(before)==3;aliases=audit['storageFork']['protectedOtherLogicalAssets'];assert len(aliases)==59
for r in aliases:assert sha(a.source_root/r['path'])==r['baselineSha256'];assert not(D/'payload'/r['path']).exists()
ui=json.loads((D/'ui-checks.json').read_text());assert len(ui['rows'])==3;uiRecords=[]
for r in ui['rows']:
 assert r['firmware']is None and r['productInterfacesSourcesRuntimeAndOtherFieldsExact']and r['mount']['modelStatus']=='ready';mid='waveshare-esp32-s3-lcd-1-28-b'if r['id'].endswith('1-28-b')else'waveshare-esp32-touch-lcd-3-5';mrow=next(m for m in models if m['id']==mid);assert r['model']['sha256']==mrow['modelAfterSha256']and r['actualGeometryTransport']['sha256']==mrow['geometrySha256'];assert'?sha256='in r['actualGeometryTransport']['query']
 for f in r['artifactTransports']:
  expected=next(f2 for f2 in mrow['allArtifactChecks']if f2['name']==f['name']);assert f['sha256']==expected['declaredAfterSha256']and f['bytes']==expected['bytes']and f['query']=='?sha256='+f['sha256']
 for j in r['actualJsBodies']:assert sha(a.fixed_core/j['path'].lstrip('/'))==j['sha256']
 uiRecords.append({'id':r['id'],'actualJsCount':len(r['actualJsBodies']),'allActualJsMatchFixed8107':True,'noFirmwareRun':True,'onlyPreviewLoadAndFileBindingRegression':True})
result={'ordinaryUiAndHttpBindingChecks':uiRecords,'producerReplayFiles':rows,'beforeFailures':before,'afterTargetedArtifactFailures':after,'models':models,'sourceRowsRetainedBodiesVerified':25,'cadArchiveMemberVerified':True,'protectedAliasCount':len(aliases),'onlyS3RightsLogicalAssetMayFork':True,'copyrightUnknownNotResolvedByHashes':True,'noNewPhysicalOrGpuCalibration':True,'fullGlobalArtifactOrWholeProductAcceptance':False};(D/'replay-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'replayed':len(rows),'beforeTargetedFailures':len(before),'afterTargetedFailures':0,'protectedAliases':len(aliases),'newPhysicalAcceptance':False}))
