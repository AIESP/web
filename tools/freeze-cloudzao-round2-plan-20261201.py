#!/usr/bin/env python3
"""Freeze one direct-apply plan for all four targets, superseding round 1.
Original and intermediate hashes are separate; applying round 1 first is not needed.
"""
import argparse,hashlib,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--first-evidence',type=pathlib.Path,required=True);p.add_argument('--evidence-root',type=pathlib.Path,required=True);a=p.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();first=json.load(open(a.first_evidence/'integration-plan.json'));second=json.load(open(a.evidence_root/'integration-plan.json'));results=[]
for one in first['items']:
 pid=one['productId'];two=next((x for x in second['items'] if x['productId']==pid),None);chosen={};sources={x['id']:dict(x) for x in one['addProductSources']};mappings={x['portId']:x for x in one['graphPortMappings']}
 for f in one['files']:chosen[f['destination']]={**f,'payload':'../'+f['payload']}
 if two:
  for f in two['files']:chosen[f['destination']]=dict(f)
  for s in two['addProductSources']:sources[s['id']]=dict(s)
  for x in two['graphPortMappings']:mappings[x['portId']]=x
 for repair in second['sourceMetadataRepairs']:
  if repair['productId']==pid:sources[repair['sourceId']].update(repair['set'])
 for f in chosen.values():
  payload=a.evidence_root/f['payload'];assert sha(payload)==f['sha256'];original=a.source_root/f['destination'];f['originalSha256']=sha(original) if original.is_file() else None
 model_path='web/platform/assets/'+pid+'/model.json';source=a.source_root/model_path;assert sha(source)==one['baseSha256'];final=json.load(open(a.evidence_root/chosen[model_path]['payload']));original=json.load(open(source));screen=final['presentation']['screen'];oldscreen=original['presentation']['screen'];front=lambda m:next(p for p in m['parts'] if p['name'] in ['front-cover','front-glass-frame'])['boundsMm'][1][2]
 results.append({'productId':pid,'originalModelSha256':one['baseSha256'],'round1ModelSha256':one['payloadSha256'],'finalModelSha256':chosen[model_path]['sha256'],'supersedesRound1':bool(two),'files':list(chosen.values()),'addProductSources':list(sources.values()),'addInterfaces':one['addInterfaces'],'graphPortMappings':list(mappings.values()),'screen':{'original':oldscreen,'final':screen,'originalCoverFrontZMm':front(original),'finalCoverFrontZMm':front(final),'originalFramebufferOffsetMm':oldscreen['positionMm'][2]-front(original),'finalFramebufferOffsetMm':screen['positionMm'][2]-front(final)},'mechanicalCalibrationComplete':False})
report={'schemaVersion':1,'brand':'CloudZao','mode':'apply directly to the original assembled snapshot; do not apply round1 first','supersedesCommit':'770087126d854d4a04ceb30d7a472183ea7f9e2c','round1EvidencePreserved':True,'items':results};(a.evidence_root/'supersedes-plan.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'targets':len(results),'payloadFiles':sum(len(x['files']) for x in results),'originalHashesVerified':True}))
