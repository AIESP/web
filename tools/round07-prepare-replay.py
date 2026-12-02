#!/usr/bin/env python3
"""Prepare fixed historical tools/metadata in a new caller-owned tree; execute nothing."""
import argparse,gzip,hashlib,json,pathlib,re,subprocess
p=argparse.ArgumentParser();p.add_argument('--index',required=True);p.add_argument('--published-root',required=True);p.add_argument('--source-root',required=True);p.add_argument('--output',required=True);p.add_argument('--origin');p.add_argument('--session');a=p.parse_args();pub=pathlib.Path(a.published_root).resolve();src=pathlib.Path(a.source_root).resolve();out=pathlib.Path(a.output).resolve()
if out==src or out==pub or out.exists():raise SystemExit('output must be a new isolated directory')
if any(x in str(out)for x in [chr(34),chr(39),'\\','{','}',chr(10)]):raise SystemExit('output path contains unsupported quote/control characters')
if a.session and not re.fullmatch('[a-zA-Z0-9_-]+',a.session):raise SystemExit('invalid caller session label')
ip=pathlib.Path(a.index);raw=ip.read_bytes();d=json.loads(gzip.decompress(raw)if ip.suffix=='.gz'else raw);h=lambda b:hashlib.sha256(b).hexdigest();out.mkdir(parents=True);checks=[]
def target(name):
 q=pathlib.PurePosixPath(name)
 if q.is_absolute()or'..'in q.parts:raise SystemExit('unsafe output path')
 t=out/name;t.parent.mkdir(parents=True,exist_ok=True);return t
for t in d['tools']:
 if t.get('publicPath'):
  data=(pub/t['publicPath']).read_bytes()
  if h(data)!=t['sanitizedSha256']:raise SystemExit('public tool hash mismatch')
 else:
  data=subprocess.check_output(['git','show',t['providedByBaselineGitCommit']+':'+t['originalPath']],cwd=src)
  if h(data)!=t['baselineExactSha256']:raise SystemExit('baseline tool hash mismatch')
 text=data.decode()
 if '<caller-origin>'in text and not a.origin:raise SystemExit('--origin required for this stage')
 text=text.replace('<caller-source-root>',str(out)).replace('<private-package-root>',str(out/'caller-inputs')).replace('<caller-home>',str(out/'caller-inputs'))
 if a.origin:text=text.replace('<caller-origin>',a.origin.rstrip('/'))
 if a.session:text=text.replace('<caller-playwright-session>',a.session)
 data=text.encode();target(t['originalPath']).write_bytes(data);checks.append({'path':t['originalPath'],'preparedSha256':h(data)})
for f in d['historicalMetadataFixtures']:
 rp=pub/f['recipePath'];raw=rp.read_bytes()
 if h(raw)!=f['recipeSha256']:raise SystemExit('recipe hash mismatch')
 r=json.loads(gzip.decompress(raw));b=(src/r['beforePublishedPath']).read_bytes()
 if h(b)!=r['beforeSha256']:raise SystemExit('canonical final metadata mismatch')
 decoded=b''.join(b[c['copyBeforeBytes'][0]:c['copyBeforeBytes'][1]]if'copyBeforeBytes'in c else c['insertUtf8'].encode()for c in r['chunks'])
 if h(decoded)!=r['afterDecodedSha256']:raise SystemExit('historical metadata decoded mismatch')
 enc=r['encoding'];data=decoded
 if enc['kind']=='gzip':z=gzip.compress(decoded,compresslevel=enc['compressionLevel'],mtime=0);data=bytes.fromhex(enc['headerHex'])+z[10:]
 if h(data)!=r['afterSha256']:raise SystemExit('historical metadata stored mismatch (check pinned zlib)')
 target(f['targetEvidencePath']).write_bytes(data);checks.append({'path':f['targetEvidencePath'],'historicalSha256':h(data)})
for f in d.get('evidenceFiles',[]):
 data=(pub/f['publicPath']).read_bytes()
 if h(data)!=f['publicSha256']:raise SystemExit('evidence public hash mismatch')
 if f['transport']=='gunzip':data=gzip.decompress(data)
 target(f['targetEvidencePath']).write_bytes(data)
for f in d.get('fileFixtures',[]):
 data=(pub/f['publicPath']).read_bytes()
 if h(data)!=f['sha256']:raise SystemExit('fixture stored hash mismatch')
 if f['transport']=='gzip-original-utf8':data=gzip.decompress(data)
 if h(data)!=f['sourceOriginalSha256']:raise SystemExit('fixture decoded/original hash mismatch')
 target(f['targetEvidencePath']).write_bytes(data);checks.append({'path':f['targetEvidencePath'],'sourceOriginalSha256':h(data)})
(out/'PREPARED-ONLY.json').write_text(json.dumps({'stage':d['stage'],'files':checks,'executed':False,'inputsStillRequired':['Licensed manufacturer/raw/CAD/native geometry, and private qualified cache if choosing that non-public path.','Use caller-owned Playwright wrapper session and close it; no browser is launched by preparation.'],'historicalGpuReceiptsNotResigned':True},indent=2)+'\n');print(json.dumps({'stage':d['stage'],'preparedFiles':len(checks),'executed':False}))
