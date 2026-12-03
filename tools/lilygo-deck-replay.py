#!/usr/bin/env python3
"""Fresh replay from verified originalbodies and pinnedbaseline JSON; no qualifiedcache/payload import."""
import argparse,hashlib,json,shutil,subprocess
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--inputs-evidence-root',type=Path,required=True);ap.add_argument('--output-root',type=Path,required=True);ap.add_argument('--native-python',type=Path,required=True);ap.add_argument('--image-python',type=Path,required=True);a=ap.parse_args();root=a.output_root.absolute();assert not root.exists(),'Fresh distinctoutputdirectory required';root.mkdir(parents=True);source=root/'sources';source.mkdir();original=a.inputs_evidence_root;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();records=json.loads((original/'sources/receipts.json').read_text());inputs=[]
for q in records:
 f=original/'sources'/q['file'];assert sha(f)==q['sha256']and f.stat().st_size==q['bytes'];dest=source/q['file'];assert dest.parent==source;shutil.copy2(f,dest);inputs.append({'sourceId':q['id'],'file':q['file'],'sha256':q['sha256'],'bytes':q['bytes'],'originalFetchedAt':q['fetchedAt']})
for name in ['receipts.json','original-model.json','original-product.json']:
 shutil.copy2(original/'sources'/name,source/name);inputs.append({'baselineOrReceipt':name,'sha256':sha(source/name),'bytes':(source/name).stat().st_size})
tools=Path(__file__).absolute().parent;cache=root/'reconstructed-native-cache';calls=[]
for name,env,cachearg in [('native-inventory','native',True),('pcb-profile','native',True),('dxf-profiles','native',False),('photo-registration','image',False),('keymat-base','native',True),('rebuild','image',True),('front-ink','image',False),('back-assembly','image',False),('back-surfaces','image',False),('anchors','image',False),('finalize','image',False),('geometry-check','image',False),('openings-check','image',False)]:
 script=tools/('lilygo-rebuild-deck.py'if name=='rebuild'else'lilygo-deck-'+name+'.py');python=(a.native_python if env=='native'else a.image_python).absolute();cmd=[str(python),str(script),'--evidence-root',str(root)]
 if cachearg:cmd+=['--cache-dir',str(cache)]
 result=subprocess.run(cmd,text=True,capture_output=True);calls.append({'tool':script.name,'toolSha256':sha(script),'environment':env,'exitCode':result.returncode,'stdout':result.stdout,'stderr':result.stderr});(root/'replay-log.json').write_text(json.dumps(calls,indent=2)+'\n');assert result.returncode==0,result.stderr
folder='draft-payload/web/platform/assets/lilygo-t-deck';expected=original/folder;actual=root/folder;comparisons=[]
for path in sorted(expected.iterdir()):
 if not path.is_file():continue
 target=actual/path.name;comparisons.append({'file':path.name,'expectedSha256':sha(path),'actualSha256':sha(target)if target.is_file()else None,'bytes':path.stat().st_size,'byteExact':target.is_file()and path.read_bytes()==target.read_bytes()})
report={'sourceReceiptRecords':len(records),'distinctOriginalBodies':len({q['sha256']for q in records}),'inputs':inputs,'freshNativeExportAndQualificationFromOriginalSources':True,'noNpzExtractedGeometryGeneratedSvgOrFinalPayloadInputsCopied':True,'allProducedAssets':comparisons,'allFinalAssetsByteExact':all(q['byteExact']for q in comparisons),'runtimeFirmwareRetested':False};(root/'fresh-replay-check.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'allFinalAssetsByteExact':report['allFinalAssetsByteExact'],'assets':len(comparisons)},indent=2));assert report['allFinalAssetsByteExact'],comparisons
