#!/usr/bin/env python3
"""Rebuild all three U165 outputs from own pinned before/captures, never copying final payload."""
import argparse,json,hashlib,subprocess,tempfile,shutil
from pathlib import Path
p=argparse.ArgumentParser()
for k in ['before','profile','before-catalog','captures','evidence','mesh-python','image-python']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--input-plan',type=Path);a=p.parse_args();E=a.evidence.absolute();tools=Path(__file__).absolute().parent;H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=json.loads((a.input_plan or E/'u165-change-plan-draft.json').read_bytes());rows=[]
with tempfile.TemporaryDirectory(prefix='u165-rebuild-')as t:
 N=Path(t);(N/'sources').mkdir();shutil.copy2(E/'sources/u165-source-receipts.json',N/'sources/u165-source-receipts.json')
 common=['--evidence',str(N)];before=['--before',str(a.before.absolute())]
 stages=[(a.mesh_python,'body-source-repair',before+['--profile',str(a.profile.absolute()),'--before-catalog',str(a.before_catalog.absolute()),'--captures',str(a.captures.absolute())]),(a.mesh_python,'included-cable',before),(a.mesh_python,'included-power-plug',[]),(a.image_python,'final-metadata',['--before-catalog',str(a.before_catalog.absolute())])]
 for python,stage,args in stages:subprocess.run([str(python.absolute()),str(tools/('m5stack-u165-'+stage+'-20261203.py')),*common,*args],check=True,capture_output=True)
 for f in d['finalAssets']:
  q=N/f['source'];assert q.read_bytes()==(E/f['source']).read_bytes(),f['path'];rows.append({'path':f['path'],'sha256':H(q),'bytes':q.stat().st_size,'independentBytesEqual':True})
 for n in ['u165-body-source-check.json','u165-included-power-plug-source-check.json']:assert(N/n).read_bytes()==(E/n).read_bytes(),n
result={'itemId':d['itemId'],'modelSha256':H(E/'payload-u165/platform/assets/m5stack-unit-8servos-u165/model.json'),'status':'PASS3_INDEPENDENT_FRESH_BYTE_EXACT','newAssetsRebuiltNotCopied':True,'files':rows,'sourceGeometryRecipeByteExact':True,'stages':4,'scope':'Independentdeterministicproducer replay fromownfixedbefore16actualcaptures. Notindependentnewphotogrammetry/hiddenCAD/industrialmating/electricalexecution.'};(E/'u165-independent-rebuild-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':3,'byteExact':True}))
