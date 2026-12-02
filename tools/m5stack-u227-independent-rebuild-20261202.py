#!/usr/bin/env python3
"""Rebuild every U227 afterasset from pinned before and original captures in a fresh scratch."""
import argparse,json,hashlib,subprocess,tempfile,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--profile',type=Path,required=True);p.add_argument('--captures',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--mesh-python',type=Path,required=True);p.add_argument('--image-python',type=Path,required=True);a=p.parse_args();E=a.evidence.resolve();T=Path(__file__).resolve().parent;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory(prefix='u227-independent-')as tmp:
 S=Path(tmp);N=S/'evidence';(N/'sources').mkdir(parents=True);shutil.copy2(E/'sources/u227-source-receipts.json',N/'sources/u227-source-receipts.json');commands=[]
 def run(name,args,image=False):
  r=subprocess.run([str((a.image_python if image else a.mesh_python).absolute()),str(T/name),*map(str,args)],check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True);commands.append({'tool':'tools/'+name,'status':r.returncode})
 run('m5stack-u227-lower-frame-20261202.py',['--before',a.before.resolve(),'--out',S/'frame'])
 run('m5stack-u227-cap-bake-20261202.py',['--before',a.before.resolve(),'--out',S/'cap'])
 run('m5stack-u227-source-faces-20261202.py',['--captures',a.captures.resolve(),'--out',S/'faces'],image=True)
 run('m5stack-u227-ports-20261202.py',['--before',a.before.resolve(),'--profile',a.profile.resolve(),'--evidence',N,'--captures',a.captures.resolve(),'--cap',S/'cap','--faces',S/'faces','--lower-frame',S/'frame'])
 for stage in ['visible-surfaces','slot-material','conform-m5','lower-window-observations','final-metadata']:
  args=['--evidence',N]
  if stage in ['visible-surfaces','slot-material','lower-window-observations']:args+=['--captures',a.captures.resolve()]
  run('m5stack-u227-'+stage+'-20261202.py',args)
 d=json.loads((E/'u227-change-plan-draft.json').read_bytes());rows=[]
 for f in d['finalAssets']:
  x=N/f['source'];y=E/f['source'];same=x.read_bytes()==y.read_bytes();rows.append({'path':f['path'],'sha256':sha(x),'bytes':x.stat().st_size,'independentBytesEqual':same});assert same,f['path']
 result={'itemId':d['itemId'],'status':'PASS_ALL19_AFTERASSETS_FRESH_PRODUCER_BYTE_EXACT','modelSha256':sha(E/'payload-u227/platform/assets/m5stack-chain-switch-u227/model.json'),'separateFreshDirectory':True,'samePayloadCopyNotUsedAsRebuild':True,'commands':commands,'files':rows,'limits':'Same fixedsource bytes and generator versions independently replayed, not an independent physicalmeasurement. No private scratch path retained.'};(E/'u227-independent-rebuild-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':len(rows),'allByteExact':True}))
