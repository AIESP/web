#!/usr/bin/env python3
"""Fresh3asset after-after rebuild from exact3944 loader, never copy currentafter as rebuild."""
import argparse,json,hashlib,subprocess,tempfile
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--mesh-python',type=Path,required=True);a=p.parse_args();E=a.evidence.absolute();T=Path(__file__).absolute().parent;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=json.loads((E/'u234-native-funnel-after-draft.json').read_bytes());rows=[]
with tempfile.TemporaryDirectory(prefix='u234-funnel-after-rebuild-')as tmp:
 N=Path(tmp)
 for tool in ['funnel-source-check','native-funnel-after']:
  subprocess.run([str(a.mesh_python.absolute()),str(T/('m5stack-u234-'+tool+'-20261202.py')),'--before',str(a.before.absolute()),'--evidence',str(N)],check=True,capture_output=True,text=True)
 assert sha(N/'u234-native-funnel-source-check.json')==sha(E/'u234-native-funnel-source-check.json')
 for r in d['finalAssets']:
  x=N/r['source'];y=E/r['source'];assert x.read_bytes()==y.read_bytes(),r['path'];rows.append({'path':r['path'],'sha256':sha(x),'bytes':x.stat().st_size,'freshIndependentBytesEqual':True})
 result={'itemId':d['itemId'],'afterPatchOf':d['afterPatchOf'],'modelSha256':rows[0]['sha256'],'sourceProofRecomputedByteEqual':True,'freshSourceGeometryProducerNotCopiedPayload':True,'files':rows,'runtimeLibraryScope':'Samefixedgenerator/mesh/PILversions; independentfreshdirectory replay, not a newphysicalmeasurement.'};(E/'u234-native-funnel-after-rebuild-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'assets':len(rows),'allByteExact':True}))
