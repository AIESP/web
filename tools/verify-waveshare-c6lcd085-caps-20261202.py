#!/usr/bin/env python3
import argparse,gzip,hashlib,json,subprocess,sys,tempfile
from pathlib import Path
import numpy as np
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
ap=argparse.ArgumentParser();ap.add_argument('--brand-repository',type=Path,required=True);ap.add_argument('--captures',type=Path,required=True);ap.add_argument('--proposal',type=Path,required=True);ap.add_argument('--fixed-core',type=Path,required=True);ap.add_argument('--source-root',type=Path,required=True);a=ap.parse_args();e=a.proposal;id='waveshare-esp32-c6-lcd-0-85';plan=json.loads((e/'asset-change-plan.json').read_text());names=['source-measurement.json','source-checks.json','asset-change-plan.json','catalog-change-plan.json','before/'+id+'.json']+[r['payload']for r in plan['files']];rows=[]
with tempfile.TemporaryDirectory(prefix='c6lcd085-caps-replay-')as d:
 subprocess.run([sys.executable,str(Path(__file__).with_name('propose-waveshare-c6lcd085-caps-20261202.py')),'--brand-repository',str(a.brand_repository),'--captures',str(a.captures),'--output',d],check=True,capture_output=True)
 for n in names:assert(e/n).read_bytes()==(Path(d)/n).read_bytes(),n;rows.append({'path':n,'sha256':sha(e/n),'bytes':(e/n).stat().st_size})
src=json.loads((e/'source-measurement.json').read_text());m=json.loads((e/'payload/web/platform/assets'/id/'model.json').read_text());old=json.loads((e/'before'/(id+'.json')).read_text());assert m['parts']==old['parts']and m['derivedParts'][:-3]==old['derivedParts']and m['provenance']['sources'][:-2]==old['provenance']['sources']and m['presentation']==old['presentation']and m['connectorAnchors']==old['connectorAnchors'];A=np.array(src['frontAffinePixelFromMm']);z=np.array(src['inferredPixelZcolumn']);P=np.column_stack([A[:,:2],z]);assert abs(np.dot(P[0],P[1]))<1e-8 and abs(np.linalg.norm(P[0])-np.linalg.norm(P[1]))<1e-8;assert max(src['planeResidualPx'])<3;assert all(s['residualPx']<6 and abs(s['inferredZmm']+8.8)<.2 for s in src['capSamples']);modelPath=e/'payload/web/platform/assets'/id/'model.json';b=json.loads((e/'browser-checks.json').read_text());w=json.loads((e/'workbench-checks.json').read_text());binary=sha(a.source_root/'web/platform/assets'/id/m['binary']);mods=[]
for r in b['results']:
 assert r['actualModelSha256']==sha(modelPath)and r['actualGeometrySha256']==binary and'?sha256='+binary in r['actualGeometryQueryURL'];assert r['beforeButtonCount']==r['afterButtonCount']and r['registryCount']==0
 for c in r['caps']:assert c['sourceProjectionResidualPx']<6 and c['firstOpaque']==c['name']and c['newInputTarget']is False and c['outwardNormal']==[0,1,0]
 for c in r['finite']:assert not c['clear']or all(s['inFrame']and s['firstOpaque']is None for s in c['samples'])
 for p in r['actualPhotoTransports']:assert p['sha256']==sha(e/'payload'/p['path'].lstrip('/'))
for r in w['results']:
 assert r['actualModelSha256']==sha(modelPath)and r['hostPortsBeforeAfterExact']and r['originalInterfacesRuntimeExact']and r['selection']['connectionChoiceCount']==0
 for p in r['actualLoadedModuleHttpHashes']:assert sha(a.fixed_core/p['path'])==p['sha256'];mods.append({'id':r['id'],**p})
for s in src['sourceIdentities']:assert s['fetchedAt'].endswith('Z')and sha(e/'payload/web/platform/assets'/id/s['file'])==m['artifacts'][s['file']]
result={'software':{'numpy':np.__version__},'replayedFiles':rows,'allPreviousGeometryScreenTfRearDetailsSourcesAndRuntimeInputsExact':True,'weakPerspectiveCameraRowsOrthonormalScaleVerified':True,'realCapProjectionWithinDeclared6pxManualBound':True,'sourcePhotosQueryBodiesExact':True,'actualAllLoadedJsMatchFixed8107':True,'actualLoadedModuleRecords':mods,'wholeProductAccepted':False};(e/'replay-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'replayFiles':len(rows),'actualModuleRecords':len(mods),'numpy':np.__version__,'errors':0}))
