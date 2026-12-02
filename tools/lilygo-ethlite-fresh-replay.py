#!/usr/bin/env python3
"""Rebuild stock-S3 candidate from original archive/photo/DXF only, no derived caches."""
import argparse,hashlib,json,shutil,subprocess
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--source-evidence-root',type=Path,required=True);ap.add_argument('--scratch-root',type=Path,required=True);ap.add_argument('--catalog',type=Path,required=True);ap.add_argument('--cad-python',type=Path,required=True);ap.add_argument('--image-python',type=Path,required=True);a=ap.parse_args();source=a.source_evidence_root.resolve();r=a.scratch_root.resolve();assert not r.exists();r.mkdir(parents=True);shutil.copytree(source/'sources',r/'sources',ignore=lambda directory,names:[n for n in names if n=='extracted'or n.endswith('.svg')]);shutil.copy2(source/'source-archive-members.json',r/'source-archive-members.json');cache=r/'cache';cache.mkdir();tools=Path(__file__).resolve().parent;checks=[]
for q in json.loads((r/'sources/receipts.json').read_text()):
 b=(r/'sources'/q['file']).read_bytes();assert hashlib.sha256(b).hexdigest()==q['sha256']and len(b)==q['bytes'];checks.append({'id':q['id'],'sha256':q['sha256'],'bytes':q['bytes'],'originalFetchedAt':q['fetchedAt']})
for q in json.loads((r/'source-archive-members.json').read_text()):
 archive=r/'sources'/q['container'];assert hashlib.sha256(archive.read_bytes()).hexdigest()==q['containerSha256'];b=subprocess.check_output(['bsdtar','-xOf',str(archive),q['member']]);assert hashlib.sha256(b).hexdigest()==q['sha256']and len(b)==q['bytes'];dest=r/'sources'/q['file'];dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(b)
steps=[('cad','native',True),('cad','faces',False),('cad','pad-profiles',False),('image','registration',False),('cad','footprints',False),('image','pcb-ink',False),('cad','actuators',True),('cad','native-mouths',False)];producers=[]
for env,name,needsCache in steps:
 file=tools/('lilygo-ethlite-'+name+'.py');py=a.cad_python.absolute()if env=='cad'else a.image_python.absolute();cmd=[str(py),str(file),'--evidence-root',str(r)]
 if needsCache:cmd+=['--cache-dir',str(cache)]
 subprocess.run(cmd,check=True);producers.append({'producer':file.name,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()})
def rebuild():subprocess.run([str(a.image_python.absolute()),str(tools/'lilygo-rebuild-ethlite.py'),'--evidence-root',str(r),'--cache-dir',str(cache)],check=True)
rebuild();subprocess.run([str(a.image_python.absolute()),str(tools/'lilygo-ethlite-anchor-plan.py'),'--evidence-root',str(r),'--catalog',str(a.catalog.resolve())],check=True);rebuild();prefix='draft-payload/web/platform/assets/lilygo-t-eth-lite';current=source/prefix;fresh=r/prefix;rows=[]
for p in sorted(current.iterdir()):
 b=p.read_bytes();f=(fresh/p.name).read_bytes();rows.append({'file':p.name,'qualifiedSha256':hashlib.sha256(b).hexdigest(),'freshSha256':hashlib.sha256(f).hexdigest(),'qualifiedBytes':len(b),'freshBytes':len(f),'byteExact':b==f})
report={'originalRawSourceReceiptChecks':checks,'independentlyExtractedManufacturerMembers':json.loads((r/'source-archive-members.json').read_text()),'producers':producers,'assets':rows,'allFourFinalAssetsByteExact':all(q['byteExact']for q in rows),'inputScope':'Copied original raw source bodies/pinned original metadata only. No qualified NPZ, no extracted STEP, no generated SVG, no old final payload copied; nativeSTEP re-extracted from frozen7z and every producer rerun.','sourceEvidenceNeverModified':True,'networkOrAiJobUsed':False,'freshByteIdentityOnlyRecordedToolchainNotUniversalOcpGuarantee':True,'manufacturingPin1MatingProductionOrFirmwareCertified':False};(r/'fresh-replay-check.json').write_text(json.dumps(report,indent=2)+'\n');print('ETH fresh original-only all4assets byteexact',report['allFourFinalAssetsByteExact'],flush=True)
