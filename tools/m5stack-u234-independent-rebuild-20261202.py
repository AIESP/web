#!/usr/bin/env python3
"""Rebuild own U23418files in new scratch using pinned before and originalsource bytes."""
import argparse,json,hashlib,subprocess,tempfile,shutil
from pathlib import Path
p=argparse.ArgumentParser()
for k in ['before','profile','captures','evidence','mesh-python','image-python']:p.add_argument('--'+k,type=Path,required=True)
a=p.parse_args();E=a.evidence.absolute();T=Path(__file__).absolute().parent;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory(prefix='u234-rebuild-')as tmp:
 S=Path(tmp);N=S/'evidence';(N/'sources').mkdir(parents=True);shutil.copy2(E/'sources/u234-all-source-receipts.json',N/'sources/u234-all-source-receipts.json');cmds=[]
 def run(name,args,image=False):
  r=subprocess.run([str((a.image_python if image else a.mesh_python).absolute()),str(T/('m5stack-u234-'+name+'-20261202.py')),*map(str,args)],check=True,capture_output=True,text=True);cmds.append({'tool':'tools/m5stack-u234-'+name+'-20261202.py','status':r.returncode})
 run('sensor-bake',['--captures',a.captures.absolute(),'--out',S/'sensors'])
 run('ports',['--before',a.before.absolute(),'--profile',a.profile.absolute(),'--evidence',N,'--captures',a.captures.absolute(),'--sensors',S/'sensors'])
 for name in ['visible-surfaces','lower-window-observations','end-observation','m5-observation','conform-m5']:
  args=['--evidence',N]
  if name!='conform-m5':args+=['--captures',a.captures.absolute()]
  run(name,args,image=name=='m5-observation')
 run('native-check',['--before',a.before.absolute(),'--evidence',N]);run('final-metadata',['--evidence',N])
 d=json.loads((E/'u234-change-plan-draft.json').read_bytes());rows=[]
 for f in d['finalAssets']:
  x=N/f['source'];y=E/f['source'];assert x.read_bytes()==y.read_bytes(),f['path'];rows.append({'path':f['path'],'sha256':sha(x),'bytes':x.stat().st_size,'independentBytesEqual':True})
 result={'itemId':d['itemId'],'modelSha256':sha(E/'payload-u234/platform/assets/m5stack-chain-env-u234/model.json'),'freshProducerReplayNotPayloadCopy':True,'files':rows,'commands':cmds,'status':'PASS18_INDEPENDENT_BYTE_EXACT','scope':'New scratch from pinnedbefore andoriginalsource, samegenerator/library versions. Not newphysicalmeasurement.'};(E/'u234-independent-rebuild-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':len(rows),'allByteExact':True}))
