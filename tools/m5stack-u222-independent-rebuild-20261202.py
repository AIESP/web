#!/usr/bin/env python3
"""Rebuild all five U222 outputs from own pinned before/captures, never copying final payload."""
import argparse,json,hashlib,subprocess,tempfile,shutil
from pathlib import Path
p=argparse.ArgumentParser()
for k in ['before','profile','before-catalog','captures','evidence','mesh-python','image-python']:p.add_argument('--'+k,type=Path,required=True)
p.add_argument('--input-plan',type=Path);a=p.parse_args();E=a.evidence.absolute();tools=Path(__file__).absolute().parent;H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=json.loads((a.input_plan or E/'u222-change-plan-draft.json').read_bytes());rows=[]
with tempfile.TemporaryDirectory(prefix='u222-rebuild-')as t:
 N=Path(t);(N/'sources').mkdir();shutil.copy2(E/'sources/u222-source-receipts.json',N/'sources/u222-source-receipts.json')
 common=['--evidence',str(N)];before=['--before',str(a.before.absolute())]
 stages=[(a.mesh_python,'case-rebuild',before+['--profile',str(a.profile.absolute()),'--before-catalog',str(a.before_catalog.absolute()),'--captures',str(a.captures.absolute())]),(a.mesh_python,'port-inventory',before),(a.mesh_python,'included-cable',before),(a.image_python,'source-colour',['--captures',str(a.captures.absolute())]),(a.image_python,'final-metadata',['--before-catalog',str(a.before_catalog.absolute())])]
 for python,stage,args in stages:subprocess.run([str(python.absolute()),str(tools/('m5stack-u222-'+stage+'-20261202.py')),*common,*args],check=True,capture_output=True)
 for f in d['finalAssets']:
  q=N/f['source'];assert q.read_bytes()==(E/f['source']).read_bytes(),f['path'];rows.append({'path':f['path'],'sha256':H(q),'bytes':q.stat().st_size,'independentBytesEqual':True})
 for n in ['u222-case-rebuild-source-check.json','u222-source-colour-check.json']:assert(N/n).read_bytes()==(E/n).read_bytes(),n
result={'itemId':d['itemId'],'modelSha256':H(E/'payload-u222/platform/assets/m5stack-unit-8servos2-i2c-u222/model.json'),'status':'PASS5_INDEPENDENT_FRESH_BYTE_EXACT','newAssetsRebuiltNotCopied':True,'files':rows,'sourceGeometryRecipeByteExact':True,'stages':5,'scope':'Independentdeterministicproducer replay fromownfixedbefore14actualcaptures. Notindependentnewphotogrammetry/hiddenCAD/industrialmating/electricalexecution.'};(E/'u222-independent-rebuild-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':5,'byteExact':True}))
