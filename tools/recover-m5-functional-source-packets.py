#!/usr/bin/env python3
"""Verify preserved package bytes and replay only their source patches locally.

This makes an isolated materialization from an EMPTY scratch Git repository. It
does not reconstruct or claim any historical full repository tree/commit, and
does not modify the parent's Sites checkouts or main. No network is used.
"""
import argparse,datetime,gzip,hashlib,json,pathlib,re,subprocess
SHA=lambda b:hashlib.sha256(b).hexdigest()
def blob(b):return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
def read(p):return json.loads(p.read_bytes())
def write(p,x):p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def run(*args,cwd):return subprocess.run(args,cwd=cwd,check=True,capture_output=True,text=True)
p=argparse.ArgumentParser();p.add_argument('--recovery-root',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();r=a.recovery_root.resolve();out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
if any(out.iterdir()):raise SystemExit('Output must be empty; do not replace an existing recovery')
paths=[
 ('part7','rebuild-stage6-20261127','resources-three-source-bb97fbb306d6'),
 ('part6','rebuild-stage3-20261127','new-chain-source-5927fda52b58'),
 ('part6','rebuild-stage3-20261127','new-chain-native-stage1-5d97a45b745e'),
 ('part7','rebuild-stage4-20261127','new-chain-firmware-protocol-9fe008688108'),
 ('part7','rebuild-stage4-20261127','new-chain-source-plan-guard-2951bfc54c09')]
run('git','init','-q',cwd=out);packages=[];expected={};allowedPrefixes=('docs/platform/research/m5-functional-resource-source-preparation/','docs/platform/research/m5-chain235236-source-preparation/','web/platform/assets/m5stack-chain-imu-u235/','web/platform/assets/m5stack-chain-dlight-u236/','tools/fetch-m5-functional-resource-sources.py','tools/inspect-m5-resource-native-cad.py','tools/fetch-m5-chain235236.py','tools/prepare-m5-chain235236-plans.py','tools/fetch-m5-chain235236-firmware-sources.py','tools/retain-m5-chain235236-firmware-facts.py')
for part,stage,name in paths:
 folder=r/part/'.sites-checkout/source-checkpoints'/stage;record=folder/(name+'.json');meta=read(record);manifest=read(folder/'manifest.json');entries=manifest.get('packages',manifest.get('packets',[]));entry=next(x for x in entries if x['record']==record.name);assert SHA(record.read_bytes())==entry.get('sha256',entry.get('recordSha256')),(name,'record-manifest-hash')
 compressed=b''
 for item in meta['parts']:
  b=(folder/item['file']).read_bytes();assert SHA(b)==item['sha256'] and len(b)==item['bytes'];compressed+=b
 assert len(compressed)==meta['gzipBytes'] and SHA(compressed)==meta['gzipSha256'];raw=gzip.decompress(compressed);assert len(raw)==meta['rawBytes'] and SHA(raw)==meta['rawSha256']
 header=None;files=[]
 for line in raw.decode().splitlines():
  if line.startswith('diff --git '):
   m=re.fullmatch(r'diff --git a/(.+) b/(.+)',line);assert m and m[1]==m[2];header=m[2];assert header.startswith(allowedPrefixes),(name,'unexpected-path',header);files.append(header)
  elif line.startswith('index '):
   m=re.match(r'index ([0-9a-f]{40})\.\.([0-9a-f]{40})',line);assert m,(name,'need-full-index',line);expected[header]=m[2]
 patch=out/(name+'.verified.patch');patch.write_bytes(raw)
 run('git','apply','--check','--index',str(patch),cwd=out);run('git','apply','--index',str(patch),cwd=out);patch.unlink()
 packages.append({'label':name,'preservedRecord':str(record.relative_to(r)),'recordSha256':SHA(record.read_bytes()),'gzipSha256':SHA(compressed),'rawPatchSha256':SHA(raw),'historicalSourceCommit':meta['sourceCommit'],'historicalSourceTree':meta['sourceTree'],'files':files,'packageVerification':'manifest record + gzip parts + concatenation + raw decompressed patch SHA/bytes passed','patchApplication':'git apply --check --index then git apply --index into empty isolated source-only scratch repository; NOT historical full-tree recreation'})
files=[]
for name,oid in expected.items():
 q=out/name;b=q.read_bytes();assert blob(b)==oid,(name,'final-gitblob-mismatch');files.append({'file':name,'bytes':len(b),'sha256':SHA(b),'gitBlobSha1':oid})
report={'schemaVersion':'1','localRecoveryVerifiedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceHttpTimesUnchanged':True,'httpRequests':0,'packages':packages,'restoredFileCount':len(files),'files':files,'completionCredit':0,'modelCredit':0,'scope':'Verified preserved package replay and exact final source blob identity only, not model/electrical/guest/visual acceptance. Historical commit/tree IDs are provenance, not fabricated aliases of this scratch materialization.'};write(out.parent/'functional-source-recovery-check.json',report);print('Restored',len(files),'exact source files from',len(packages),'verified packages, no network, no model credit')
