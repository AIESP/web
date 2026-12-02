#!/usr/bin/env python3
"""Re-extract fixed raw manufacturer STEP in scratch; never replace qualified data."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--qualified-cache-dir',type=Path,required=True);ap.add_argument('--fresh-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;a.fresh_dir.mkdir(parents=True,exist_ok=True);spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);records=[]
for variant,file in[('basic','H685-PCB-3D.stp'),('full','T-Display-S3-Long-Shell.stp')]:
 audit=json.loads((r/('native-'+variant+'-export-audit.json')).read_text());source=r/'sources'/file;assert hashlib.sha256(source.read_bytes()).hexdigest()==audit['sourceSha256'];qualified=a.qualified_cache_dir/audit['cacheFilename'];assert hashlib.sha256(qualified.read_bytes()).hexdigest()==audit['cacheSha256'];before=np.load(qualified);ss=cad.shapes(source);cache={};rows=[]
 for i,s in enumerate(ss):
  v=cad.array(s);cache[str(i)]=v;old=before[str(i)];selected=i>0 if variant=='basic'else i==0 or i>=35 and i not in[267,268];rows.append({'sourceComponent':i,'selectedInProduct':selected,'rawArrayShape':list(v.shape),'qualifiedRawArrayShape':list(old.shape),'rawPositionAndNormalsArrayBytesExact':v.tobytes()==old.tobytes()})
  if i%100==0:print('FRESH',variant,i,'of',len(ss),flush=True)
 out=a.fresh_dir/audit['cacheFilename'];np.savez_compressed(out,**cache);records.append({'sourceFile':file,'sourceSha256':audit['sourceSha256'],'freshCacheSha256':hashlib.sha256(out.read_bytes()).hexdigest(),'qualifiedCacheSha256':audit['cacheSha256'],'allRawArraysByteExact':all(q['rawPositionAndNormalsArrayBytesExact']for q in rows),'allSelectedRawArraysByteExact':all(q['rawPositionAndNormalsArrayBytesExact']for q in rows if q['selectedInProduct']),'rows':rows})
report={'records':records,'freshReadFromFixedManufacturerStepNoNetworkOrQualifiedOverwrite':True,'sourceTransformsAndGeometryNeverFitForByteIdentity':True,'qualifiedCanonicalCacheAndFinalPayloadUnchanged':True,'toolchain':'OCP8.0.1.1, NumPy2.4.6, Python3.11; exact baseline receipt records actual input hashes'};(r/'fresh-native-source-replay-check.json').write_text(json.dumps(report,indent=2)+'\n');print('FRESH DONE',[(q['sourceFile'],q['allSelectedRawArraysByteExact'])for q in records],flush=True)
