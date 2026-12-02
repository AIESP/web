#!/usr/bin/env python3
"""Replay U236 six actual producer stages in new scratch; never copy final payload."""
import argparse,subprocess,tempfile,hashlib,json,shutil
from pathlib import Path
p=argparse.ArgumentParser()
for k in ['before','profile','before-catalog','captures','evidence','mesh-python','image-python']:p.add_argument('--'+k,type=Path,required=True)
a=p.parse_args();E=a.evidence.absolute();T=Path(__file__).absolute().parent;H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();commands=[]
with tempfile.TemporaryDirectory(prefix='u236-rebuild-')as t:
 N=Path(t)/'evidence';(N/'sources').mkdir(parents=True);shutil.copy2(E/'sources/u236-source-receipts.json',N/'sources/u236-source-receipts.json')
 def run(stage,args,image=False):
  name='m5stack-u236-'+stage+'-20261202.py';r=subprocess.run([str((a.image_python if image else a.mesh_python).absolute()),str(T/name),*map(str,args)],check=True,capture_output=True,text=True);commands.append({'tool':'tools/'+name,'status':r.returncode})
 run('port-carrier-draft',['--before',a.before.absolute(),'--profile',a.profile.absolute(),'--evidence',N])
 run('visible-observations',['--before',a.before.absolute(),'--captures',a.captures.absolute(),'--evidence',N],True)
 run('m5-observation',['--captures',a.captures.absolute(),'--evidence',N],True)
 run('conform-m5',['--evidence',N]);run('native-check',['--before',a.before.absolute(),'--evidence',N]);run('final-metadata',['--evidence',N,'--before-catalog',a.before_catalog.absolute()])
 plan=json.loads((E/'u236-change-plan-draft.json').read_bytes());rows=[]
 for f in plan['finalAssets']:
  rebuilt=N/f['source'];current=E/f['source'];assert rebuilt.read_bytes()==current.read_bytes(),f['path'];rows.append({'path':f['path'],'bytes':rebuilt.stat().st_size,'sha256':H(rebuilt),'independentBytesEqual':True})
 assert(N/'u236-native-source-check.json').read_bytes()==(E/'u236-native-source-check.json').read_bytes()
 data={'itemId':plan['itemId'],'modelSha256':H(E/'payload-u236/platform/assets/m5stack-chain-dlight-u236/model.json'),'status':'PASS5_INDEPENDENT_FRESH_BYTE_EXACT','freshScratchFromPinnedBeforeAndOriginalRawSourceNotPayloadCopy':True,'files':rows,'commands':commands,'sourceNativeProofByteExact':True,'scope':'Byte reproducibility of authored source-derived geometry/metadata, not new measurement/firmware or rendererfix.'};(E/'u236-independent-rebuild-check.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':len(rows),'allByteExact':True}))
