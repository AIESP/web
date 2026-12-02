#!/usr/bin/env python3
"""Rebuild A154 newsource metadata/image from pinned ownbefore and originalcaptures in freshscratch."""
import argparse,json,hashlib,subprocess,tempfile,shutil
from pathlib import Path
p=argparse.ArgumentParser()
for k in ['before','profile','before-catalog','captures','evidence']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--input-plan',type=Path);a=p.parse_args();E=a.evidence.absolute();tool=Path(__file__).absolute().with_name('m5stack-a154-source-repair-20261202.py');H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=json.loads((a.input_plan or E/'a154-change-plan-draft.json').read_bytes());rows=[]
with tempfile.TemporaryDirectory(prefix='a154-rebuild-')as t:
 N=Path(t);(N/'sources').mkdir();shutil.copy2(E/'sources/a154-source-receipts.json',N/'sources/a154-source-receipts.json');subprocess.run([__import__('sys').executable,str(tool),'--before',str(a.before.absolute()),'--profile',str(a.profile.absolute()),'--before-catalog',str(a.before_catalog.absolute()),'--captures',str(a.captures.absolute()),'--evidence',str(N)],check=True,capture_output=True)
 for f in d['finalAssets']:
  q=N/f['source'];assert q.read_bytes()==(E/f['source']).read_bytes(),f['path'];rows.append({'path':f['path'],'sha256':H(q),'bytes':q.stat().st_size,'independentBytesEqual':True})
 assert(N/'a154-source-geometry-check.json').read_bytes()==(E/'a154-source-geometry-check.json').read_bytes()
result={'itemId':d['itemId'],'modelSha256':H(E/'payload-a154/platform/assets/m5stack-chain-return-a154/model.json'),'status':'PASS3_INDEPENDENT_FRESH_BYTE_EXACT','newAssetsRebuiltNotCopied':True,'files':rows,'sourceGeometryRecipeByteExact':True,'scope':'Independentproducerreplay fromfixedbefore26actualcaptures; notindependentnewphotogrammetry, hiddenmating, physicalembossdepth or electricalexecution.'};(E/'a154-independent-rebuild-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':3,'byteExact':True}))
