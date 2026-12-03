from pathlib import Path
import argparse,json,hashlib,gzip,subprocess,collections,shutil
p=argparse.ArgumentParser();p.add_argument('--receipts',type=Path,required=True);p.add_argument('--output-dir',type=Path,required=True);a=p.parse_args();O=a.receipts;E=a.output_dir;E.mkdir(parents=True,exist_ok=True);W=Path(__file__).resolve().parents[2]
def h(b):return hashlib.sha256(b).hexdigest()
def read(name):return json.loads((O/name).read_text())
def measures(r):
 samples=r['samples'];own=[s for s in samples if s['ownDepthMm'] is not None];clear=[s for s in own if s['opaqueMinusScreenMm'] is None or s['opaqueMinusScreenMm']>=-.001];blocked=[s for s in own if s['opaqueMinusScreenMm'] is not None and s['opaqueMinusScreenMm']<-.001];audit=r['rasterAudit'];leaks=[s for s in audit if s['ownDepthMm'] is None or s['opaqueMinusScreenMm'] is not None and s['opaqueMinusScreenMm']<-.001]
 return {'id':r['id'],'pose':r['pose'],'variant':r['variant'],'fill':r.get('fill',.86),'jitter':r.get('jitter',0),'material':r['material'],'frameSHA256':r['frameSHA256'],'screenContributionPixels':r['screenContributionPixels'],'targetPixels':len(samples),'ownTargetPixels':len(own),'clearTargetPixels':len(clear),'clearMissing':sum(s['screenColourDelta']<=8 for s in clear),'opaqueBlockedTargetPixels':len(blocked),'opaqueTargetLeaks':sum(s['screenColourDelta']>8 for s in blocked),'contributionAuditPixels':len(audit),'contributionAuditLeaks':len(leaks),'unstablePixels':r['unstablePixels'],'interiorLevels':r['interiorLevels']}
ids=['seeed-reterminal-d1001','m5stack-corep4x','m5stack-k151','seeed-xiao-ips-096','lilygo-t-deck','waveshare-esp32-c6-lcd-0-85','synthetic-coplanar-display'];reports={};rows=[];identities=[]
for id in ids:
 before=read('before-'+id+'.json');after=read('constant32-'+id+'.json');reports['before-'+id]=before;reports['constant32-'+id]=after
 assert before['initial']['geometryAndOtherMaterialsSignature']==before['finalSignature']==after['initial']['geometryAndOtherMaterialsSignature']==after['finalSignature']
 assert after['initial']['material']['polygonOffsetFactor']==0 and after['initial']['material']['polygonOffsetUnits']==-32
 identities.append({'id':id,'modelSha256':after['initial']['modelSha256'],'geometryAndOtherMaterialsSignature':after['finalSignature'],'runtime':after.get('runtime'),'screen':after['initial']['screen'],'webgl':after['initial']['webgl']})
 for r in after['rows']:
  q=measures(r);expected=next(b for b in before['rows']if b['pose']==r['pose']and b['variant']==('legacy' if id.startswith('synthetic-')else 'zero'));q['fullFrameMatchesPreviousControl']=r['frameSHA256']==expected['frameSHA256'];assert q['fullFrameMatchesPreviousControl'];assert not any(q[k] for k in ['clearMissing','opaqueTargetLeaks','contributionAuditLeaks','unstablePixels']);rows.append(q)
motion=read('constant32-motion.json');reports['constant32-motion']=motion
motionRows=[measures(r)for r in motion['rows']]
for q in motionRows:assert not any(q[k]for k in ['clearMissing','opaqueTargetLeaks','contributionAuditLeaks','unstablePixels'])
for id in ids:
 if id.startswith('synthetic-'):continue
 b=read('before-'+id+'.json');c=read('constant32-'+id+'.json')
 for r in c['rows']:
  old=next(x for x in b['rows']if x['pose']==r['pose']and x['variant']=='legacy')
  if id!='seeed-reterminal-d1001':assert old['frameSHA256']==r['frameSHA256']
negative=[]
for name in ['after-synthetic-coplanar-display.json','constant16-synthetic-coplanar-display.json','constant16-motion.json','precision-final.json','constant-sweep.json']:
 r=read(name);reports[name]=r
 for x in r['rows']:
  q=measures(x)
  if q['clearMissing'] or name in ['constant-sweep.json','precision-final.json']:negative.append({'receipt':name,**q})
resolutionText=(O/'units-sweep-cli.txt').read_text();resolutionRows=json.loads(resolutionText.split('### Result\n')[1].split('\n### Ran')[0]);resolution={'sourceCliSha256':h(resolutionText.encode()),'method':'Fixed exact-coplanar grazing scene, zero slope, temporary constant-only sweep; visible/missing/blocked counts use the same finite pixel-centre contract','rows':resolutionRows};(O/'resolution-sweep.json').write_text(json.dumps(resolution,indent=2)+'\n');reports['resolution-sweep']=resolution
base='b9d1e8ea800f5cd037e5d3d99ae305a88ee44356';factory='web/platform/manufacturer-model.js';beforeFactory=subprocess.check_output(['git','-C',str(W),'show',base+':'+factory]);n15Factory=subprocess.check_output(['git','-C',str(W),'show','dadb6fd0:'+factory]);assert beforeFactory==n15Factory
inputs=json.loads((W/'target/screen-depth-bias/inputs.json').read_text());inputManifest={k:inputs[k]for k in ['baseCoreCommit','files']};inputManifest['cases']=[{k:x[k]for k in ['id','modelSha256','screen']}for x in inputs['cases']]
source={'baselineCommit':base,'baselineFactorySha256':h(beforeFactory),'sameFactoryAtFrozenN15':'dadb6fd0','candidateFactorySha256':h((W/factory).read_bytes()),'externalDepthSpecification':read('depth-offset-source.json'),'inputs':inputManifest}
summary={'schemaVersion':1,'status':'bounded-future-renderer-candidate; not merged or published','source':source,'candidateMaterial':{'polygonOffset':True,'factor':0,'units':-32},'identities':identities,'staticRows':rows,'motionRows':motionRows,'negativeAndCrossCheckRows':negative,'constantResolutionSweep':resolution,'totals':{k:sum(r[k]for r in rows+motionRows)for k in ['targetPixels','ownTargetPixels','clearTargetPixels','clearMissing','opaqueBlockedTargetPixels','opaqueTargetLeaks','contributionAuditPixels','contributionAuditLeaks','unstablePixels']},'finalStaticFrames':len(rows),'finalMotionFrames':len(motionRows),'syntheticFrame':True,'guestExecution':False,'limitations':['Direct actual manufacturer loader and shared frameAssembly, not end-to-end firmware or the entire SceneView UI.','Single local Chromium/WebGL2 24-bit-depth configuration; units are implementation-specific and not a world-space tolerance.','Five fixed model poses plus explicitly recorded perturbations and fills; no arbitrary camera/browser/GPU guarantee.','Pixel-centre finite CPU rays and 96 stratified contribution audits per nonempty frame; cutout-alpha opaque materials excluded from the simple first-opaque numerical classifier.','Original source overlaps, estimated optical opacity, AA placement and unknown model internals remain.','Signatures normalize only screen slope and screen units (-4 baseline); all other sampled geometry/world matrices/material flags remain exact.','Published numeric curation omits command outputs, private paths and process/session records; numeric report contents are retained.']}
(E/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
raw={name:{'originalSha256':h((O/(name if name.endswith('.json')else name+'.json')).read_bytes()),'data':data}for name,data in reports.items()};(E/'numeric-checks.json.gz').write_bytes(gzip.compress((json.dumps(raw,separators=(',',':'))+'\n').encode(),mtime=0))
images={'d1001-before-side.webp':'before-seeed-reterminal-d1001-side-legacy.png','d1001-candidate-side.webp':'constant32-seeed-reterminal-d1001-side-actual.png','coplanar-factor0-units4-negative.webp':'before-synthetic-coplanar-display-grazing-zero.png','coplanar-candidate.webp':'constant32-synthetic-coplanar-display-grazing-actual.png'}
conversions=[]
for dst,src in images.items():
 original=O/src;public=E/dst;params=['-lossless','-exact','-q','100','-m','6','-metadata','icc'];subprocess.run(['cwebp',*params,str(original),'-o',str(public)],check=True,capture_output=True)
 def rgba(path):return subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-f','rawvideo','-pix_fmt','rgba','-'])
 beforeRGBA=rgba(original);afterRGBA=rgba(public);assert beforeRGBA==afterRGBA
 dims=[]
 for path in [original,public]:
  data=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',str(path)]));dims.append([data['streams'][0]['width'],data['streams'][0]['height']])
 assert dims[0]==dims[1];assert len(beforeRGBA)==dims[0][0]*dims[0][1]*4
 conversions.append({'sourcePrivatePNG':src,'sourcePNGBytes':original.stat().st_size,'sourcePNGSha256':h(original.read_bytes()),'publicWebP':dst,'publicWebPBytes':public.stat().st_size,'publicWebPSha256':h(public.read_bytes()),'dimensions':dims[0],'decodedRGBABytes':len(beforeRGBA),'decodedRGBASha256':h(beforeRGBA),'decodedRGBAByteExact':True,'encoder':'cwebp '+subprocess.check_output(['cwebp','-version']).decode().strip(),'parameters':params,'decodeVerification':'ffmpeg PNG and WebP decoders to unscaled 8-bit rgba rawvideo; complete byte comparison'})
manifest=[]
for q in sorted(E.iterdir()):
 if q.is_file()and q.name!='curation-manifest.json':manifest.append({'path':q.name,'bytes':q.stat().st_size,'sha256':h(q.read_bytes())})
(E/'curation-manifest.json').write_text(json.dumps({'files':manifest,'imageConversions':conversions,'numericCuration':'Parsed original report JSON and deterministic gzip. Original per-report bytes are represented by SHA-256; no numeric values are altered. Private PNG bytes remain in the original lane receipts. Public lossless WebP bytes differ; full decoded RGBA bytes are equal, with conversion receipts above. Private resource handles, browser drivers and CLI text are excluded.'},indent=2)+'\n');print(json.dumps({'staticFrames':len(rows),'motionFrames':len(motionRows),'totals':summary['totals'],'numericBytes':(E/'numeric-checks.json.gz').stat().st_size}))
