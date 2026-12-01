#!/usr/bin/env python3
"""Curate frozen numerical evidence; never read or mutate assembled model assets."""
import argparse, hashlib, json, re, subprocess
from pathlib import Path

BASE = 'docs/platform/evidence/ports-waveshare-20261201/'
PUBLIC = 'docs/platform/evidence/ports-waveshare-round03-curated/'
COMMITS = [
 ('c5lcd147','7b5efb552b312682027338419b1195770f1f9d78'),
 ('c6lcd147','05daf37cfe08de6eb3a2562c8da7da80260ad39c'),
 ('optical-depth','324592fd493349bbe4592dde496f45f0331363ee'),
 ('viewing-depth','cbd74379bc044243f6dd742a224cf9d34e0e6fa5'),
 ('followups/c6amoled143-rear','c4c59733cc3590cc2379ac1daed86b551c36009b'),
 ('followups/c6amoled143-mouth-samples','4d261e96af9df8d4f5c71d53cd778b3b3f43327e'),
 ('followups/touch128b-viewing-depth','ab58799c684d063a7e0d537f050a4214191dd842'),
 ('followups/c6touch147-usb','1160913b439e6cc67596740ac2209355580298cd'),
 ('followups/c6touch147-tf','ea1a79a7f0a1345d94cede847cb53e90b88cdff3'),
 ('followups/c6touch147-gpio','12821d05e365727c1b5210d295f3ba225d40dd81'),
]
EXTRA = {
 'c5lcd147': ['README.md','asset-change-plan.json','catalog-change-plan.json','source-checks.json','source-refresh.json','repository-dimensions-refresh.json','browser-checks.json','review.html','browser-usb-c-mouth.png','browser-micro-sd-mouth.png'],
 'c6lcd147': ['README.md','asset-change-plan.json','catalog-change-plan.json','source-checks.json','source-refresh.json','asset-checks.json','iteration-checks.json','browser-base-checks.json','browser-M-checks.json','review.html','base-before-front.png','base-front.png','M-side.png','M-usb-mouth.png'],
 'optical-depth': ['README.md','asset-change-plan.json','catalog-review.json','source-checks.json','source-refresh.json','asset-checks.json','browser-checks.json','review.html'],
 'viewing-depth': ['README.md','asset-change-plan.json','source-checks.json','source-refresh.json','asset-checks.json','browser-checks.json','review.html'],
}
EXTRA['optical-depth'] += [id+s for id in ['waveshare-esp32-c6-lcd-1-9','waveshare-esp32-c3-lcd-0-71','waveshare-esp32-c3-lcd-0-71-case'] for s in ['-before-front.png','-side.png']]
EXTRA['viewing-depth'] += [id+s for id in ['waveshare-esp32-c6-touch-lcd-1-9','waveshare-esp32-c6-touch-amoled-1-43','waveshare-esp32-c6-touch-amoled-1-43-b'] for s in ['-before-front.png','-side.png']]
TOOLS = {
 'c5lcd147': ['fix-waveshare-c5lcd147-ports-20261201.py','check-waveshare-c5lcd147-browser-20261201.js'],
 'c6lcd147': ['fix-waveshare-c6lcd147-optics-usb-20261201.py','check-waveshare-c6lcd147-browser-20261201.js'],
 'optical-depth': ['fix-waveshare-native-optical-depth-20261201.py','check-waveshare-optical-depth-browser-20261201.js'],
 'viewing-depth': ['fix-waveshare-native-viewing-depth-20261201.py','check-waveshare-viewing-depth-browser-20261201.js'],
}

def sha(b): return hashlib.sha256(b).hexdigest()
def encode(x): return (json.dumps(x, indent=2, ensure_ascii=False)+'\n').encode()

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--repository',type=Path,required=True);ap.add_argument('--preflight',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
 def blob(commit,path): return subprocess.check_output(['git','-C',str(a.repository),'show',f'{commit}:{path}'])
 preflight_bytes=a.preflight.read_bytes();preflight=json.loads(preflight_bytes)
 assert [(x['group'],x['commit']) for x in preflight]==COMMITS, 'Frozen ten-batch scope changed'
 files={}; stages=[]
 def add(commit,path,stage,expected=None):
  assert not any(x in Path(path).parts for x in ['payload','before']), path
  assert not re.search(r'\.(?:gz|pdf|stp|step|rar|zip|webp|jpe?g)$',path,re.I),path
  b=blob(commit,path);h=sha(b)
  if expected: assert h==expected['sha256'] and len(b)==expected['bytes'],path
  if path in files:
   assert files[path]['sha256']==h, 'Conflicting tool/evidence versions: '+path
   files[path]['provenance'].append({'commit':commit,'group':stage,'path':path})
   return
  p=a.output/'files'/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
  files[path]={'path':path,'sha256':h,'bytes':len(b),'transform':'none','provenance':[{'commit':commit,'group':stage,'path':path}]}
 for batch in preflight:
  group,commit=batch['group'],batch['commit'];prefix=BASE+group+'/'
  plan=blob(commit,prefix+'asset-change-plan.json');assert sha(plan)==batch['sourcePlanSha256']
  manifest_path=prefix+'public-evidence-manifest.json'
  if group in EXTRA:
   for name in EXTRA[group]:add(commit,prefix+name,group)
   for name in TOOLS[group]+['correct-waveshare-usb-mouth-slice-20261201.py','serve-waveshare-review-20261201.py']:add(commit,'tools/'+name,group)
  else:
   manifest_bytes=blob(commit,manifest_path);manifest=json.loads(manifest_bytes)
   assert sum(x['bytes'] for x in manifest['files'])==manifest['totalBytes']
   for entry in manifest['files']:add(commit,entry['path'],group,entry)
   add(commit,manifest_path,group)
  stages.append({'group':group,'commit':commit,'assetChangePlanSha256':sha(plan),'assets':batch['assets'],
    'publicEvidencePaths':[p for p,e in files.items() if any(q['group']==group for q in e['provenance'])]})
 # This source hold is context for the shared C5 alias, not an eleventh asset batch.
 context_commit='f8ff21e1';context_group='followups/c5lcd147-m-sources'
 for name in ['source-probe.json','asset-change-plan.json','README.md']:
  add(context_commit,BASE+context_group+'/'+name,'C5-M source hold context only')
 add(context_commit,'tools/probe-waveshare-c5lcd147-m-sources-20261201.py','C5-M source hold context only')
 impact_bytes=blob('80193098',BASE+'runtime407/model-reference-impact.json');impact=json.loads(impact_bytes)['models']
 affected={}
 for stage in stages:
  for asset in stage['assets']:
   if asset['path'].endswith('/model.json'):
    key=asset['path'].removeprefix('web/platform/')
    affected[asset['path']]={'affectedCatalogIds':impact[key]['affectedCatalogIds'],'referenceAuditCommit':'80193098','referenceAuditSha256':sha(impact_bytes)}
 limits={'completeProductCalibrationAccepted':False,'physicalMatingAccepted':False,'firmwareExecutionAccepted':False,
  'historicalEvidence': 'Original stage receipts stay byte-identical. A later stage supersedes only the assets/fields in its exact guarded plan. Historical partial/negative results remain evidence, not final completion claims.',
  'requiredOrder':[['viewing-depth','followups/c6amoled143-rear','followups/c6amoled143-mouth-samples'],['followups/c6touch147-usb','followups/c6touch147-tf','followups/c6touch147-gpio']],
  'partials':[
   {'scope':'C5-LCD1.47 base/M shared model','status':'partial','detail':'Both catalog IDs share the base model URL and inherit its USB/TF anchors. The M pre-soldered header geometry/height/contact frames are absent; the original bare-only scope statement does not exclude this shared asset impact. The official repository source hold is retained separately as context.'},
   {'scope':'C6-LCD1.47 base/M','status':'partial','detail':'Native optics and USB calibrated in scope; TF and GPIO/contact frames pending. M illustrative header heights remain estimates.'},
   {'scope':'C3-LCD0.71-case','status':'partial','detail':'Only retained internal optical depth corrected. Exterior case geometry, cover registration, convex sag/thickness and through-case ports remain missing/unaccepted.'},
   {'scope':'Touch-LCD1.28-B','status':'partial','detail':'Native optical depth only. CNC exterior and acrylic rear case are absent; exterior aperture/coverage and port access unaccepted.'},
   {'scope':'C6-LCD1.9 / C6-Touch-LCD1.9','status':'partial','detail':'Official source links S3-named CAD; C6 electrical/layout identity remains unverified. Touch source depth17.35mm versus published11.80mm remains unresolved.'},
   {'scope':'C6-Touch-AMOLED1.43 base/B','status':'partial','detail':'Current9.60mm versus retained native11.8003mm source depth unresolved. B rear repair retains estimated clearances, plate/wall and screw dimensions. USB outward axis still first hits case-wall; TF/UART/I2C side cuts and actuators remain unresolved. No full case-fit acceptance; ongoing next case repair is excluded.'},
   {'scope':'C6-Touch-LCD1.47 base/M TF','status':'partial','detail':'2mm local entry clear. Long outward +Y axis hits separate native-main-package. Finite perspective camera passes with all CAD retained, unchanged source normal; full-card swept fit and contacts remain unverified.'},
   {'scope':'C6-Touch-LCD1.47 base/M GPIO','status':'partial','detail':'Base native PCB holes and M native tips measured separately. Absolute local mouth samples are available; physical mating, pin1/order and electrical/runtime behavior remain unaccepted.'}],
  'retainedNegativeEvidence': ['c6lcd147/iteration-checks.json','followups/c6touch147-tf/iteration-checks.json','followups/touch128b-viewing-depth/iteration-checks.json','followups/c6amoled143-rear/source-refresh.json','followups/c5lcd147-m-sources/source-probe.json'],
  'excluded':'Payload models/plans/geometry, duplicate before metadata, original CAD/photos/archives/PDF/manufacturer full text, unselected renders, C3-LCD1.47 cf162e43 and ongoing case changes are excluded.'}
 chain={'schemaVersion':1,'inputFrozenPreflightSha256':sha(preflight_bytes),'stageCount':len(stages),'assetVersionCount':sum(len(x['assets']) for x in stages),'stages':stages,'affectedModels':affected,'extraContextCommit':context_commit}
 replay={'scope':'Reproducible scripts and frozen receipts; old full acceptance was not rerun for curation.',
  'requirements':{'numerical':['numpy==2.5.5'],'rearCaseBoolean':['trimesh==5.2.2','manifold3d==3.5.5'],'browser':'current central renderer/helpers and task-owned headless Playwright wrapper; keep exact stage asset/catalog input pairs'},
  'inputRule':'Builders assert the original stage model/plan/source hashes. Reconstruct that stage source snapshot or supply its guarded frozen predecessor payload; do not run old builders over a newer central snapshot and bypass guards.',
  'commands':'Per-stage original README.md files retain exact builder arguments, browser commands and shutdown. Six existing public manifests retain tool hashes. serve-waveshare-review accepts caller-supplied source root/evidence and central renderer fallback.',
  'curationReplay':'python3 tools/curate-waveshare-round03-public-20261201.py --repository "$REPOSITORY" --preflight "$FROZEN_PREFLIGHT" --output "$OUTPUT"',
  'newRuns':'No browser, network source refresh, source reconstruction or mechanical acceptance performed by curation.'}
 generated={PUBLIC+'chain.json':chain,PUBLIC+'limits.json':limits,PUBLIC+'replay.json':replay}
 for path,value in generated.items():
  b=encode(value);p=a.output/'files'/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
  files[path]={'path':path,'sha256':sha(b),'bytes':len(b),'transform':'generated from frozen inputs','provenance':[]}
 tool_path='tools/'+Path(__file__).name;b=Path(__file__).read_bytes();p=a.output/'files'/tool_path;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
 files[tool_path]={'path':tool_path,'sha256':sha(b),'bytes':len(b),'transform':'none; curation tool source','provenance':[]}
 manifest={'schemaVersion':1,'scope':'Ten frozen Wave round03 asset batches; C5-M source hold is evidence-only context','frozenPreflightSha256':sha(preflight_bytes),'files':sorted(files.values(),key=lambda x:x['path']),'fileCount':len(files),'totalBytes':sum(x['bytes'] for x in files.values()),'excluded':limits['excluded'],'requiresRootPrivacyAndDependencyReview':True}
 (a.output/'curation-plan.json').write_bytes(encode(manifest))
 print(json.dumps({k:manifest[k] for k in ['fileCount','totalBytes','frozenPreflightSha256']}))

if __name__=='__main__':main()
