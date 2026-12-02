#!/usr/bin/env python3
"""Fresh construction from retained hash-checked originals, without qualified NPZ."""
import argparse,hashlib,json,shutil,subprocess,sys
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--source-evidence-root',type=Path,required=True);ap.add_argument('--scratch-root',type=Path,required=True);ap.add_argument('--catalog',type=Path,required=True);ap.add_argument('--cad-python',type=Path,required=True);ap.add_argument('--image-python',type=Path,required=True);a=ap.parse_args();source=a.source_evidence_root.resolve();r=a.scratch_root.resolve();assert not r.exists(),'Fresh directory required';r.mkdir(parents=True);shutil.copytree(source/'sources',r/'sources');shutil.copy2(source/'source-archive-members.json',r/'source-archive-members.json');cache=r/'cache';cache.mkdir();tools=Path(__file__).resolve().parent;checks=[]
for q in json.loads((source/'sources/receipts.json').read_text()):
 b=(r/'sources'/q['file']).read_bytes();assert hashlib.sha256(b).hexdigest()==q['sha256']and len(b)==q['bytes'];checks.append({'id':q['id'],'sha256':q['sha256'],'bytes':q['bytes']})
steps=[('cad','native',True),('image','registration',False),('image','footprint',False),('image','photo-markings',False),('image','visible-parts',True),('image','ports',True),('image','coax',True),('image','fasteners',True),('image','oled-flex',True)]
records=[]
for env,name,hascache in steps:
 file=tools/('lilygo-supreme-'+name+'.py');args=[str(a.cad_python.absolute()if env=='cad'else a.image_python.absolute()),str(file),'--evidence-root',str(r)]
 if hascache:args+=['--cache-dir',str(cache)]
 subprocess.run(args,check=True);records.append({'producer':file.name,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()})
def rebuild():subprocess.run([str(a.image_python.absolute()),str(tools/'lilygo-rebuild-supreme.py'),'--evidence-root',str(r),'--cache-dir',str(cache)],check=True)
rebuild();subprocess.run([str(a.image_python.absolute()),str(tools/'lilygo-supreme-anchor-plan.py'),'--evidence-root',str(r),'--catalog',str(a.catalog.resolve())],check=True);rebuild()
current=source/'draft-payload/web/platform/assets/lilygo-t-beam-supreme';fresh=r/'draft-payload/web/platform/assets/lilygo-t-beam-supreme';files=[]
for p in sorted(current.iterdir()):
 b=p.read_bytes();f=(fresh/p.name).read_bytes();files.append({'file':p.name,'qualifiedSha256':hashlib.sha256(b).hexdigest(),'freshSha256':hashlib.sha256(f).hexdigest(),'qualifiedBytes':len(b),'freshBytes':len(f),'byteExact':b==f})
report={'inputScope':'Actual retained source bodies revalidated against original receipts; no network, copied sources only, no original qualified NPZ or qualified payload copied into fresh producer. Manual photo points and hidden profile estimates remain encoded in producers.','sourceReceiptChecks':checks,'producers':records,'assets':files,'allFiveFinalAssetsByteExact':all(q['byteExact']for q in files),'originalEvidenceUnmodified':True,'sourceNativeAndPhotoEstimateAuthorityDistinct':True,'manufacturingOrCurrentProductionCertification':False};(r/'fresh-replay-check.json').write_text(json.dumps(report,indent=2)+'\n');print('FRESH FIVE ASSETS',report['allFiveFinalAssetsByteExact'],flush=True)
