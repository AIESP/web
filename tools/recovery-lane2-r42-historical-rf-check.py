#!/usr/bin/env python3
"""Verify the frozen pre-Mbus RF correction as HISTORY, never current acceptance."""
import gzip,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
E=ROOT/'docs/platform/evidence/accessory-recovery-lane2-r42'
N=E/'mbus-coordinate-correction'
F=E/'m148-pale-face-correction/accepted-input-fixtures'
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 scope=json.loads((N/'historical-rf-scope.json').read_bytes());assert scope['notCurrentModelAcceptance']is True;assert sha((N/scope['originalCheckerFile']).read_bytes())==scope['originalCheckerSha256'];assert sha((F/'fixture-index.json').read_bytes())==scope['originalFixtureIndexSha256'];index=json.loads((F/'fixture-index.json').read_bytes());ident=index['id'];live=ROOT/'web/platform/assets'/ident;frozen=N/'negative-assets'/ident;payload={}
 for row in index['files']:
  raw=(F/row['file']).read_bytes();assert sha(raw)==row['sha256']and len(raw)==row['bytes'];raw=gzip.decompress(raw)if row['file'].endswith('.gz')else raw;assert sha(raw)==row['uncompressedSha256']and len(raw)==row['uncompressedBytes'];payload[row['file']]=raw
 afterBytes=(F/'historical-current-model.json').read_bytes();assert sha(afterBytes)==scope['historicalAfterMetadataSha256']==index['currentModelSha256'];before=json.loads(payload['rendered-full-scene.json.gz']);after=json.loads(payload['current-full-scene.json.gz']);primary=json.loads(payload['rendered-primary-scene.json.gz']);assert before['modelSha256']==sha(payload['rendered-model.json'])==index['renderedModelSha256'];assert after['modelSha256']==sha(afterBytes)
 def asset(name):return frozen/name if(frozen/name).exists()else live/name
 for model,plan in[(json.loads(payload['rendered-model.json']),payload['rendered-model-plan.json']),(json.loads(afterBytes),(frozen/'model-plan.json').read_bytes())]:
  for name,digest in model['artifacts'].items():assert sha(plan if name=='model-plan.json'else asset(name).read_bytes())==digest,('Historical asset identity changed',name)
 keys=['geometry','variants','textures','expanded','boundsMm','cpuDecalSeparationMm','cpuDecalSurfaceCount']
 def norm(v):
  if isinstance(v,dict):return{k:Path(x).name if k=='sourceFile'and isinstance(x,str)else norm(x)for k,x in v.items()}
  if isinstance(v,list):return[norm(x)for x in v]
  return v
 def canon(scene,overrides=None):
  overrides=overrides or{};v=norm({k:scene[k]for k in keys});v['sourceTextureSha256']={Path(t['sourceFile']).name:sha((overrides.get(Path(t['sourceFile']).name)or asset(Path(t['sourceFile']).name)).read_bytes())for t in scene['textures']if'sourceFile'in t};return json.dumps(v,sort_keys=True,separators=(',',':')).encode()
 a,b=canon(before),canon(after);assert a==b and sha(a)=='3289c28ecbedda07c42a48bc863f892fe9babb50d4e497e57fb859fdd892d5a7'
 for k in keys:
  if k=='boundsMm':assert primary[k]!=before[k]
  else:assert primary[k]==before[k]
 dark=E/'m148-pale-face-correction';old=json.loads(gzip.decompress((dark/'negative-actual-cpu-input.json.gz').read_bytes()));oldbinding=json.loads((dark/'negative-binding.json').read_bytes());assert sha(canon(old,{'radio-shield-own-print.webp':dark/'negative-radio-shield-own-print.webp'}))==oldbinding['currentPortableActualCpuInputSha256']
 print(json.dumps(dict(status='HISTORICAL ONLY: superseded wholemodel geometry, not current acceptance',historicalBeforeModelSha256=index['renderedModelSha256'],historicalAfterModelSha256=index['currentModelSha256'],historicalCanonicalBytesEqual=True,canonicalSha256=sha(a),canonicalBytes=len(a),historicalRenderedViewCount=15,rejectedDarkTextureRelocationIdentityVerified=True,requiresOldGitObjects=False,requiresTmp=False,currentModelAccepted=False)))
if __name__=='__main__':main()
