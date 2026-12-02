#!/usr/bin/env python3
"""Rebuild allthree U223newassets frompinnedbefore+originalcaptures in independentfresh scratch."""
import argparse,json,hashlib,subprocess,tempfile,shutil
from pathlib import Path
p=argparse.ArgumentParser()
for k in ['before','profile','before-catalog','captures','evidence','mesh-python','image-python']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--input-plan',type=Path)
a=p.parse_args();E=a.evidence.absolute();T=Path(__file__).absolute().parent;H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();commands=[]
with tempfile.TemporaryDirectory(prefix='u223-rebuild-')as t:
 N=Path(t)/'evidence';(N/'sources').mkdir(parents=True);shutil.copy2(E/'sources/u223-source-receipts.json',N/'sources/u223-source-receipts.json')
 def run(stage,args,image=False):
  name='m5stack-u223-'+stage+'-20261202.py';r=subprocess.run([str((a.image_python if image else a.mesh_python).absolute()),str(T/name),*map(str,args)],capture_output=True,text=True,check=True);commands.append({'tool':'tools/'+name,'status':r.returncode})
 run('port-inventory-draft',['--before',a.before.absolute(),'--profile',a.profile.absolute(),'--evidence',N])
 run('included-cable',['--before',a.before.absolute(),'--evidence',N]);run('visible-pcb-colour',['--captures',a.captures.absolute(),'--evidence',N],True);run('cap-native-colour',['--before',a.before.absolute(),'--evidence',N]);run('final-metadata',['--before-catalog',a.before_catalog.absolute(),'--evidence',N])
 d=json.loads((a.input_plan or E/'u223-change-plan.json').read_bytes());rows=[]
 for f in d['finalAssets']:
  x=N/f['source'];y=E/f['source'];assert x.read_bytes()==y.read_bytes(),f['path'];rows.append({'path':f['path'],'sha256':H(x),'bytes':x.stat().st_size,'independentBytesEqual':True})
 assert(N/'u223-cap-native-colour-source-check.json').read_bytes()==(E/'u223-cap-native-colour-source-check.json').read_bytes()
 result={'itemId':d['itemId'],'modelSha256':H(E/'payload-u223/platform/assets/m5stack-chain-servo2-u223/model.json'),'status':'PASS3_INDEPENDENT_FRESH_BYTE_EXACT','newAssetsRebuiltNotCopied':True,'beforeIsPinnedProjectGeometryNotManufacturerCAD':True,'files':rows,'commands':commands,'nativeColourSourceCheckByteExact':True,'scope':'Freshsource-derived repair replay, not independentphotomeasurement, trueflex/mating or firmwarevalidation.'};(E/'u223-independent-rebuild-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':len(rows),'byteExact':True}))
