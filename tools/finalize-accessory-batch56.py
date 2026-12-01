#!/usr/bin/env python3
"""Bind reviewed CPU evidence and complete independent offline reproduction.
Run only after personally inspecting all final sheets and UNKNOWN whole models.
No browser/GPU, same-view1:1fit, electrical or guest acceptance is inferred.
"""
import argparse,datetime,hashlib,json,shutil,importlib.metadata
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-base26-proto-k026b','m5stack-module-rs232f-m130']
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def put(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--review',type=Path,required=True);p.add_argument('--offline',type=Path,required=True);p.add_argument('--reviewed',action='store_true');a=p.parse_args();assert a.reviewed,'Personally inspect complete final sheets/UNKNOWN views first';now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');renderReceipt=json.load(open(a.review/'renders/render-receipt.json'));unknownReceipt=json.load(open(a.review/'unknown/render-receipt.json'));codePaths=['tools/rebuild-accessory-batch56.py','tools/analyze-accessory-batch56-alpha.py','tools/measure-accessory-batch56-seats.py','tools/prepare-accessory-batch56.py','tools/acquire-accessory-batch56.py','tools/knowledge-accessory-batch56.py','tools/verify-accessory-batch56.mjs','tools/check-accessory-batch56-surfaces.py','tools/validate-accessory-batch56.py','tools/finalize-accessory-batch56.py','tools/render-accessory-batch56-review.py','tools/contact-sheet-accessory-batch56.py','tools/render-accessory-review.py','tools/export-accessory-review.mjs','web/platform/manufacturer-model.js','web/platform/model-inspection.js','web/platform/grove-geometry.js','web/platform/pcb-placeholder.js','web/platform/plate-geometry.js','web/platform/shell-appearance.js','web/platform/model-binary.js'];codeHashes={f:sha(ROOT/f)for f in codePaths};report=[]
 for id in IDS:
  folder=ROOT/'web/platform/assets'/id;model=json.load(open(folder/'model.json'));modelSha=sha(folder/'model.json');planSha=sha(folder/'model-plan.json');evidence=ROOT/'docs/platform/evidence'/id;evidence.mkdir(exist_ok=True,parents=True);files=[*model['artifacts'],'model.json'];compared=[]
  for file in files:
   original=(folder/file).read_bytes();rebuilt=(a.offline/id/file).read_bytes();assert original==rebuilt,(id,file);compared.append({'file':file,'bytes':len(original),'sha256':hashlib.sha256(original).hexdigest()})
  put(evidence/'offline-reproduction.json',{'schemaVersion':'1','id':id,'checkedAt':now,'method':'Fresh independent offline output via source-frozen public builder. Every declared file/modelJSON compared byte-for-byte. No network.','files':compared,'status':'byte-identical'})
  rawScene=a.review/'scenes'/str(id+'.json');scene=json.load(open(rawScene));assert scene['modelSha256']==modelSha;assembled=scene['variants']['original'];materialChecks=0
  for variant in ['gold','purple-clear']:
   other=scene['variants'][variant];assert len(other)==len(assembled)
   for original,changed in zip(assembled,other):
    assert original['id']==changed['id']and original['matrixWorld']==changed['matrixWorld'];materialChecks+=1
    if not original['shell']:assert original['material']==changed['material'],(id,variant,original['name'],'noncase recolored')
  rend=next(m for m in renderReceipt['models']if m['id']==id);unk=next(m for m in unknownReceipt['models']if m['id']==id);assert rend['modelSha256']==modelSha and unk['modelSha256']==modelSha;assert len(rend['renders'])==13
  imageRows=[]
  for directory,receipt in [('renders',rend),('unknown',unk)]:
   for file in receipt['renders']:
    source=a.review/directory/file;assert source.exists();imageRows.append({'file':file,'sha256':sha(source),'bytes':source.stat().st_size,'kind':directory})
  copies=[(a.review/'sheets'/str(id+'.jpg'),'offline-review.jpg'),(a.review/'unknown'/str(id+'-unknown-face.png'),'unknown-face.png')]
  if id.endswith('a180'):copies.append((a.review/'unknown'/str(id+'-unknown-touch-back.png'),'unknown-touch-back.png'))
  curated=[]
  for source,name in copies:shutil.copyfile(source,evidence/name);curated.append({'file':name,'sha256':sha(evidence/name),'bytes':(evidence/name).stat().st_size})
  receipt={'schemaVersion':'1','id':id,'checkedAt':now,'modelSha256':modelSha,'planSha256':planSha,'geometrySha256':model['artifacts']['geometry.bin'],'actualThreeSceneSha256':sha(rawScene),'codeSha256':codeHashes,'images':imageRows,'curated':curated,'materialsComparedAcrossTwoPresets':materialChecks,'review':'Personally inspected all thirteen complete CPUviews beside3own source photographs and full800px UNKNOWN view(s). Original, gold, translucentpurple and source-backed inspection states reviewed. No browser/GPU or calibrated1:1photo-fit/hardware/guest acceptance.','unknownViewState':'No part hidden just for annotation; actual public inspection progress1 where declared, same complete scene/physical parts. K026-Bfront andM130front authorannotations remain on actual estimated PCBsurface. M130annotation is on its source-visible blanktopstrip, without covering source packagefaces. Detached functional resources included in wholemodel.','negativeResults':'Initial detachedresource layout caused all-scene actualThree firsthit to hit anotherresource; negative receipt retained. Corrected layout rechecked without filtering otherports. Five rounded cap photo alpha masks initially included opaque out-of-support corners; exact old textures and pixelwise negative receipts retained. Current alpha clipped to final float32 cap triangles with fulltexel support, no UV/image scaling. Fresh current CPU/evidence bound, no prior images reused.','status':'qualitative-offline-review-passed'};put(evidence/'cpu-review.json',receipt);report.append({'id':id,'modelSha256':modelSha,'knowledgeSha256':sha(ROOT/'web/platform/knowledge'/str(id+'.json')),'planSha256':planSha,'geometrySha256':model['artifacts']['geometry.bin'],'declaredAssets':len(model['artifacts']),'offlineCompared':len(compared),'cpuImages':len(imageRows),'curated':curated})
 put(ROOT/'docs/platform/evidence/accessory-batch56-source-stage/final-artifact-manifest.json',{'schemaVersion':'1','checkedAt':now,'codeSha256':codeHashes,'records':report,'offlineCompared':sum(x['offlineCompared']for x in report),'declaredAssets':sum(x['declaredAssets']for x in report),'cpuImages':sum(x['cpuImages']for x in report),'scope':'Two true-tail visual-only source-backed accessories, not guest/firmware/hardware compatibility. K026-B includedRS485-to-TTL daughterboard gap remains first in summary/limitations. M130includedHTmate is modeled detached.'});print(json.dumps({'models':2,'offlineCompared':sum(x['offlineCompared']for x in report),'CPUimages':sum(x['cpuImages']for x in report)},ensure_ascii=False))
if __name__=='__main__':main()
