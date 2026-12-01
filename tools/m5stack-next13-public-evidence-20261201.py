#!/usr/bin/env python3
"""Curate frozen numeric evidence, source receipts and selected rendered PNGs only."""
import argparse,collections,copy,hashlib,json,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--evidence',type=Path,required=True);p.add_argument('--preflight',type=Path,required=True);p.add_argument('--out',type=Path);a=p.parse_args();E=a.evidence;O=a.out or E/'public-next13';O.mkdir(parents=True,exist_ok=True);sha=lambda b:hashlib.sha256(b).hexdigest();read=lambda n:json.loads((E/n).read_text());preflightBytes=a.preflight.read_bytes();frozen=json.loads(preflightBytes);assert len(frozen)>=13
config={
 'm5stack-c156':('stackchan-core-browser-check.json',['stackchan-core-final-front.png'],['stackchan-core-repair','stackchan-core-source-check','stackchan-core-browser-verify']),
 'm5stack-c123':('atoms3-browser-check.json',['m5stack-c123-final-front.png'],['atoms3-ports','atoms3-source-check','atoms3-browser-check','atoms3-allports-browser']),
 'm5stack-c126':('atoms3-browser-check.json',['m5stack-c126-final-front.png'],['atoms3-ports','atoms3-source-check','atoms3-browser-check','atoms3-allports-browser']),
 'm5stack-c124':('atoms3-lite-browser-check.json',['m5stack-c124-final-back.png'],['atoms3-lite-ports','atoms3-lite-browser']),
 'm5stack-c126-ext':('atoms3r-ext-browser-check.json',['m5stack-c126-ext-final-front.png','m5stack-c126-ext-final-back.png'],['atoms3r-ext-ports','atoms3r-ext-browser']),
 'm5stack-c126-cam':('atoms3r-cam-browser-check.json',['m5stack-c126-cam-final-back.png'],['atoms3r-cam-ports','atoms3r-cam-browser']),
 'm5stack-c126-m12':('atoms3r-m12-browser-check.json',['m5stack-c126-m12-final-back.png'],['atoms3r-m12-ports','atoms3r-m12-browser']),
 'm5stack-k125':('atoms3u-browser-check.json',['m5stack-k125-final-grove-extension.png'],['atoms3u-ports','atoms3u-browser']),
 'm5stack-k016-p2':('stickc-plus2-browser-check.json',['stickc-plus2-final-front.png'],['stickc-plus2-ports','stickc-plus2-browser']),
 'm5stack-k016-p':('stickc-pair-browser-check.json',['m5stack-k016-p-final-front.png'],['stickc-pair-ports','stickc-pair-browser']),
 'm5stack-k016-c':('stickc-pair-browser-check.json',['m5stack-k016-c-final-hat.png'],['stickc-pair-ports','stickc-pair-browser']),
 'm5stack-k016-p-se':('stickc-plus-se-browser-check.json',['m5stack-k016-p-se-final-front.png'],['stickc-plus-se-ports','stickc-plus-se-browser']),
 'm5stack-k128':('cores3-mbus-after-browser-check.json',['cores3-mbus-after-closed-bottom.png','cores3-mbus-after-expanded-selected-port.png'],['cores3-mbus-after','cores3-mbus-after-browser'])}
frozen=[q for q in frozen if q['itemId']in config];assert set(config)=={q['itemId']for q in frozen};tools=set();items=[];sources={};original=[]
def receipt(n):
 b=(E/n).read_bytes();row={'path':str(E/n),'sha256':sha(b),'bytes':len(b)}
 if row not in original:original.append(row)
 return row
def row_for(q,id):
 if'rows'in q:return next(r for r in reversed(q['rows'])if r.get('id',r.get('itemId',id))==id and r.get('label')!='before')
 return q
def finite_ports(q):
 return[{**{k:v for k,v in p.items()if k!='checks'},'checks':[{k:v for k,v in c.items()if k in['aspect','fill','plannerClear','visible','total','sourceExpectedCovered','blockerMeshes']}for c in p['checks']]}for p in q.get('ports',[])if'checks'in p]
for frozenItem in frozen:
 id=frozenItem['itemId'];planName=frozenItem['sourcePlan'];assert sha((E/planName).read_bytes())==frozenItem['sourcePlanSha256'];full=read(planName);plan=next((r for r in full.get('items',[])if r['itemId']==id),full);assets=frozenItem['assets'];assert all(sha(Path(v['source']).read_bytes())==v['sha256'] and Path(v['source']).stat().st_size==v['bytes']for v in assets);modelAsset=next(v for v in assets if v['path'].endswith('/model.json'));mb=Path(modelAsset['source']).read_bytes();assert sha(mb)==modelAsset['sha256'];model=json.loads(mb);browserName,pngs,replayers=config[id];browser=read(browserName);r=row_for(browser,id);assert r.get('modelSha256')==modelAsset['sha256'];receipt(browserName);receipt(planName);numeric={'finiteViews':finite_ports(r),'carrierPoses':r.get('poses',[])}
 if id in['m5stack-c123','m5stack-c126']:
  other=read('atoms3-allports-browser-check.json');numeric['finiteViews']=finite_ports(row_for(other,id));numeric['runtimeBindings']=other.get('runtimeSha256');receipt('atoms3-allports-browser-check.json');numeric['compoundPort']={k:v for k,v in r['compoundPort'].items()if k not in['samplesParentLocalMm','finiteViews']}
 if'states'in r:numeric['states']=[{'progress':s['progress'],'ports':finite_ports(s)}for s in r['states']];numeric['closedDirectRayOccluderCounts']=dict(collections.Counter(q['nearest']for q in r['closedThirtyDownRays']))
 if id=='m5stack-c156':
  numeric['portFrames']=r['ports'];numeric['axialEntranceChecks']=[{'portId':k,'checked':len(v),'clear':sum(bool(q['entranceClear'])for q in v)}for k,v in ((k,[q for q in r['entranceAccess']if q['name']==k])for k in sorted({q['name']for q in r['entranceAccess']}))];numeric['finiteFrameStatus']='This older receipt captures six frames/rigidity and selected axial mouths, not six finite viewport plans. No missing finite-viewport acceptance is invented.';receipt('stackchan-core-source-check.json')
 optical={}
 for k in['activeCount','visibleActiveCount','total']:
  if k in r:optical[k]=r[k]
 for k in['activeAreaRays','activeRays','nativeApertureSeamRays','whiteBevelPreservedRays','directScreenPerimeterRays','sourceAperturePerimeterRays','nativeAperturePerimeterRays','preservedNativeBevelRays','perimeter','activeBoundary','opticalFeatureRays']:
  if k in r:optical[k+'Count']=len(r[k])
 if'rows'in browser:
  before=next((q for q in browser['rows']if q.get('label')=='before'and q.get('id',id)==id),None)
  if before:optical['beforeActiveCount']=before.get('activeCount',before.get('visibleActiveCount'));optical['afterActiveCount']=r.get('activeCount',r.get('visibleActiveCount'))
 numeric.setdefault('runtimeBindings',r.get('runtimeSources',browser.get('runtimeSources',browser.get('runtimeSha256'))));numeric['runtimeBindingStatus']='recorded-in-original-receipt'if numeric['runtimeBindings']else'not-recorded-in-this-older-receipt; do not invent historical module hashes';numeric['opticalChecks']=optical;numeric['unknownMarkerChecks']={'count':len(r.get('unknown',r.get('unknownNearestHits',[]))),'allVisible':r.get('unknownAllVisible',all('unknown'in n for n in r.get('unknownNearestHits',[]))if r.get('unknownNearestHits')else None),'viewingDirection':r.get('unknownViewingDirection')};sc=plan.get('sourceCheck',{});numeric['selectedSourceNumbers']={k:v for k,v in sc.items()if k in['wholeNativeApertureUncoveredAreaMm2','wholeActiveAreaOutsideNativeApertureMm2','maximumResidualMm','uncertaintyMm','nearestExistingMouthResidualMm','rootMouthCentersMm','nativePrefixBytes','nativePrefixUnchanged']};oc=sc.get('optical')or{};numeric['selectedSourceNumbers']['optical']={k:v for k,v in oc.items()if k in['nativeSeatCenterYmm','wholeNativeApertureUncoveredAreaMm2','wholeActiveAreaOutsideNativeApertureMm2']};fp=sc.get('frontPhoto',oc.get('frontPhoto',{}));numeric['selectedSourceNumbers']['frontPhoto']={k:v for k,v in fp.items()if k in['independentCenterTargetMm','oldYResidualMm','newYResidualMm','uncertaintyMm']};numeric['knowledgeMeasurements']=plan.get('knowledgeIntegration',{}).get('facts',[]);measureName=plan.get('knowledgeIntegration',{}).get('measurementEvidence')
 if measureName:receipt(measureName)
 negatives=copy.deepcopy(plan.get('negativeResults',[]))+copy.deepcopy(plan.get('limits',[]))+copy.deepcopy(r.get('limits',[]))
 if id in['m5stack-c123','m5stack-c126']:negatives+=['Fresh photo recheck attempts failedSSL; retained true historical receipts and hash-matching source files were used, not invented new acquisitions.','C126 back UNKNOWN glyph can be covered by retained source header; only five front opaque UNKNOWN glyphs were accepted.','Optical cover fills a measured visible aperture; no hidden physical seal or full glass-module stack is certified.']
 if id=='m5stack-c126-cam':negatives+=['Optical fit is unresolved:20mm existing lens versus original aperture≈20.134×19.989mm leaves1.598mm² calculated uncovered region. No source-backed seal/backing was found, so no ring or claim of completed fit was added.']
 if id=='m5stack-c126-m12':negatives+=['The7.05mm apparent gap to UNKNOWN board does not prove hidden socket-body length. No fabricated continuation was added.']
 if id=='m5stack-k125':negatives+=['Both old and corrected Grove positions pass6finite views9/9. Visibility alone did not establish physical position; original native cutouts and own photo did.']
 if id=='m5stack-k016-p2':negatives+=['Exterior is procedural/photo/dimension reconstruction, not manufacturer nativeCAD; misleading imported license/native wording was corrected.']
 if id=='m5stack-k128':negatives+=['M-BUS is real but covered by fitted DinBase. Closed6plans remainfalse with0/150; expanded6plans true150/150.','A strict assertion that every direct downray must hit native base failed:28 hit nativebase and2 hit its realPCB through original floor apertures. The named-carrier assertion corrected the harness; no native geometry was changed.','Official PCB template SMT lead rows4.6mm are not the mouth rows2.54mm. Native bosses have different axial heights, so no false coplanar four-fastener photo homography was used.']
 sourceRefs=[]
 for s in plan.get('productSources',[]):
  if s.get('kind')in['license','official-discovered-link']:continue
  key=s.get('sha256')or'url:'+s['url'];copyFields={k:s[k]for k in['id','title','url','resolvedUrl','kind','status','fetchedAt','checkedAt','sha256','bytes']if k in s}
  if key not in sources:sources[key]={'receipt':copyFields,'usedBy':[]}
  sources[key]['usedBy'].append(id);sourceRefs.append(key)
 screenshots=[]
 for n in pngs:
  f=Path('output')/n;dest=O/'renders'/n;dest.parent.mkdir(exist_ok=True);shutil.copyfile(f,dest);screenshots.append({'path':str(dest),'sha256':sha(dest.read_bytes()),'bytes':dest.stat().st_size,'kind':'actual-rendered-browser-canvas','sourceCaptureSha256':sha(f.read_bytes())})
 for stem in replayers:
  candidates=list(Path('tools').glob('m5stack-'+stem+'-20261201.*'));assert len(candidates)==1,(stem,candidates);tools.add(str(candidates[0]))
 mappings=[]
 for op in plan.get('catalogUpdates',[]):
  q=op.get('appendInterface',op.get('merge',{}));anchorId=q.get('modelAnchorId');portId=op.get('interfaceId')or q.get('id')
  if anchorId:mappings.append({'graphId':portId,'modelAnchorId':anchorId,'modelAnchorType':q.get('modelAnchorType')})
 items.append({'itemId':id,'frozenCommit':frozenItem['commit'],'frozenModelSha256':modelAsset['sha256'],'sourcePlanSha256':frozenItem['sourcePlanSha256'],'beforeAssetAssertions':plan.get('preconditions',{}),'afterAssetReceipts':[{k:v[k]for k in['path','sha256','bytes']}for v in assets],'sourceReceiptRefs':sourceRefs,'mappedPhysicalInterfaces':mappings,'numericAcceptance':numeric,'negativeResultsAndLimits':list(dict.fromkeys(negatives))+['Board internals, physical insertion/contact order/pin1/full mating and guest execution are not completed by these visual/source checks.'],'selectedRenders':screenshots})
for n in['tools/m5stack-next13-public-evidence-20261201.py','tools/m5stack-ports-review-20261201.html','tools/m5stack-ports-preview-20261201.py','tools/m5stack-port-plan-preview-overlay-20261201.py','tools/m5stack-port-plan-loader-check-20261201.mjs','tools/m5stack-atoms3-loader-check-20261201.mjs']:tools.add(n)
for s in sources.values():s['usedBy']=list(dict.fromkeys(s['usedBy']))
summary={'schemaVersion':1,'scope':'13 frozen next-round M5Stack SKUs; curation only, prior browser/source acceptance was not rerun. Entire440-product brand remains partial.','preflightSha256':sha(preflightBytes),'sources':sources,'items':items,'originalReceiptHashes':original,'replayNotes':['Use an isolated material snapshot matching the frozen source-plan before hashes. Input manufacturer files may be obtained from their source URLs and verified by SHA256.','Retained complete manufacturer HTML/PcbDoc/photos and model payloads are intentionally excluded. Source receipts and numeric measurements are sufficient to identify exact inputs; required raw document inputs remain material-archive resources.','Replay Python builders with their declared required arguments (--source-root and --out or --evidence); do not apply against already-repaired before-input files. StickCPlus2 requires numpy/trimesh/shapely/manifold3d/mapbox-earcut; native section scripts needscipy/networkx; CoreS3 footprint parse needsolefile.','Browser replay uses the actual production manufacturer-model/assembly-preview/viewer-camera modules with local task-only overlay. Run Playwright through the tracked wrapper headlessly and close only task-owned browser/servers.','C156 receipt predates per-port6finite-viewport sweeps; retain its narrower numeric claims rather than inventing acceptance.','A source-visible optical cover or zero aperture difference is geometric coverage, not proof of a physical hidden seal, optical stack or manufacturing tolerance.']};summaryPath=O/'verification-summary.json';summaryPath.write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
files=[summaryPath]+[Path(s['path'])for r in items for s in r['selectedRenders']]+[Path(n)for n in sorted(tools)]+[E/n for n in['sources/stackchan-core-dxf-receipt.json','sources/atoms3-receipts.json','sources/stickc-plus-se-doc-receipt.json','sources/cores3-mbus-footprint-receipt.json','sources/cores3-mbus-recheck-receipts.json','stackchan-core-source-check.json','atoms3-source-check.json']]
publish=[{'path':str(f),'sha256':sha(f.read_bytes()),'bytes':f.stat().st_size}for f in files];manifest={'schemaVersion':1,'scope':'Minimal public evidence for exact next13 frozen SKUs; no payload or complete manufacturer-source duplicate.','items':[r['itemId']for r in items],'publishFiles':publish,'excluded':['All payload*/ model/geometry assets','Complete manufacturer photos, HTML, PcbDoc, sourceCAD and PDF copies','Raw browserlogs/sessionfiles, local machinepaths, private draft scenes, source-migration prototype','Other unselected screenshots and duplicate per-batch browser receipts'],'curationOnly':True,'sourceReceiptAndModelHashesVerified':True};(O/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'items':len(items),'publishFiles':len(publish),'renderPNGs':sum(len(r['selectedRenders'])for r in items),'totalBytes':sum(r['bytes']for r in publish),'sources':len(sources),'noAcceptanceRerun':True}))
