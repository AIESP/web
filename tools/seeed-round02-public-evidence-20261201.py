#!/usr/bin/env python3
"""Freeze a compact round02 manifest; no CAD/photos/runtime payload duplication."""
import argparse,hashlib,json,pathlib
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();root=pathlib.Path(__file__).resolve().parents[1];e=a.evidence.absolute();source=a.source_root;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();read=lambda p:json.loads(p.read_text());plan=read(e/'seeed-round02-after-plan.json');node=read(e/'seeed-round02-node-checks.json');browser=read(e/'seeed-round02-browser-checks.json')
assert node['summary']==browser['summary'] and not node['summary']['unresolved'];assert node['runtimeHashes']==browser['runtimeHashes'];assert node['checkerSha256']==browser['checkerSha256'];assert node['afterPlanSha256']==browser['afterPlanSha256']==sha(e/'seeed-round02-after-plan.json')
for item in plan['files']:
 for f in item['files']:assert f['beforeSha256']==f['afterSha256']==sha(source/f['path'])
for f,digest in node['runtimeHashes'].items():assert sha(source/'web/platform'/f)==digest,'Central runtime differs; recheck before freezing: '+f
evidence_files={
 'SEEED-ROUND02-FINAL.md':'current scope, method, source limits and reproduction commands',
 'seeed-round02-after-plan.json':'strict existing-after to existing-after asset identity; no mutations',
 'seeed-round02-node-checks.json':'current complete finite-eye/rotation/inspection/framebuffer measurements',
 'seeed-round02-browser-checks.json':'current actual WebGL measurements including real UNKNOWN label planes',
 'seeed-round02-integrity.json':'historical-byte integrity and rejected overwrite negative test',
 'seeed-round02-withdrawals.json':'withdrawn V1.1/EE04 transfer and relevant original negative excerpts/hashes',
 'trmnl-photo-registration.json':'same-SKU Board(A), two-image XY calibration and held-out positions',
 'trmnl-module-source-receipt.json':'independent S3 Plus nominal dimension/DXF source receipt; no raw DXF',
 'incremental-schematic-source-receipts.json':'original kit and XIAO75 schematic source identities; no symbol-XY inference',
 'trmnl-photo-change-plan.json':'adoption provenance of the independent photo model, superseding unadopted transfer',
 'trmnl-photo-catalog-change-plan.json':'explicit six-observation-interface mapping provenance',
 'xiao75-change-plan.json':'adoption provenance of XIAO75 model-only change',
 'xiao75-usb-registration.json':'native case and independent C3 source coordinates, residuals and Z estimates',
 'xiao75-c3-kicad-receipt.json':'source PCB archive identity/version; no duplicated archive',
 'xiao75-extra-source-receipts.json':'official under-stand use photographs/GIF identities; no raw captures',
 'xiao75-port-gap.json':'retained negative: original bottom opening belongs to native button',
 'xiao75-diagnostic-rays.json':'historical parallel diagnostic rays, explicitly not current finite-eye acceptance',
}
tool_files={
 'tools/seeed-round02-verify-20261201.mjs':'current two-product strict adopted-after Node runner',
 'tools/seeed-trmnl-photo-verify-20261201.mjs':'updated TRMNL-only entry, preserving old receipts and using full current semantics',
 'tools/fixtures/seeed-round02-check-20261201.js':'shared actual-focusSamples/epsilon0.001/target-first-hit implementation',
 'tools/fixtures/seeed-round02-review-20261201.html':'headless actual-WebGL browser harness',
 'tools/seeed-round02-review-server-20261201.py':'read-only actual adopted-source review server; task-owned output only',
 'tools/seeed-round02-public-evidence-20261201.py':'deterministic compact manifest generator',
 'tools/seeed-trmnl-photo-rebuild-20261201.py':'independent Board(A) reconstruction from stated original input snapshot',
 'tools/seeed-xiao75-usb-20261201.py':'case/C3 source registration reconstruction from stated original input snapshot',
}
def record(p,role):return {'path':str(p.relative_to(root)),'bytes':p.stat().st_size,'sha256':sha(p),'role':role}
files=[record(e/name,role) for name,role in evidence_files.items()]+[record(root/name,role) for name,role in tool_files.items()];optional=[]
for name,pid in [('trmnl-photo-reconstructed-oblique.png','seeed-trmnl-75-diy'),('xiao75-usb-side-inspection.png','seeed-xiao-epaper-75'),('xiao75-native-closed-stand.png','seeed-xiao-epaper-75')]:
 row=record(e/'screenshots'/name,'optional geometry illustration from adopted model; not a focus-visibility acceptance frame');row['productId']=pid;row['modelSha256']=next(r['modelSha256'] for r in node['rows'] if r['productId']==pid);optional.append(row)
out={'schemaVersion':1,'scope':'Final adopted Seeed round02 candidates only: TRMNL Board(A) and XIAO7.5; observation/relative-transform/framebuffer evidence','summary':node['summary'],'afterPlanSha256':sha(e/'seeed-round02-after-plan.json'),'files':files,'requiredBytes':sum(v['bytes'] for v in files),'optionalIllustrations':optional,'optionalBytes':sum(v['bytes'] for v in optional),'noDuplicatedPayload':['manufacturer CAD','DXF','large original photographs/GIFs','modelJSON','geometry.bin','first46 payloads'],'adoptedAssetHashes':[{'productId':r['productId'],'modelSha256':r['modelSha256'],'geometrySha256':r['geometrySha256']} for r in node['rows']],'historicalToolHashNote':'Earlier manifests/receipts remain historical. The updated TRMNL wrapper and common checkers are bound by this new manifest; do not claim current tool bytes match an old tool hash.','existingCoreDependencies':[{'path':'tools/build-seeed-models.py','sha256':sha(root/'tools/build-seeed-models.py'),'role':'Existing generic primitive helper for reconstruction, no vendor board geometry'},*({'path':'web/platform/'+name,'sha256':digest,'role':'Actual current production dependency used for both Node and browser receipts'} for name,digest in node['runtimeHashes'].items())],'limitations':'epsilon0.001mm is a ray termination margin, not calibration precision. All actual runtime samples used; carrier-only anchors have center fallback. No precise lip/mating/pin/firmware/hardware acceptance.'};(e/'seeed-round02-public-evidence.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'requiredFiles':len(files),'requiredBytes':out['requiredBytes'],'optionalBytes':out['optionalBytes']}))
