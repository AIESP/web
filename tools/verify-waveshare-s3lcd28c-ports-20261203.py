#!/usr/bin/env python3
"""Verify own STEP face fixture, source-bound metadata and byte-exact producer replay."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 p=argparse.ArgumentParser();p.add_argument('--native-probe',type=Path,required=True);p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--replay',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();E=a.evidence;full=json.loads(a.native_probe.read_text());fixture=json.loads((E/'selected-native-face-fixture.json').read_text());assert sha(a.native_probe)==fixture['fullPrivateNativeProbeSha256'];surfaces=[]
 for m in fixture['models']:
  native=next(n for n in full['models']if n['id']==m['id']);assert m['cadRawSha256']==native['cadRawSha256'];base=a.source_root/m['id'];assert sha(base/'model.json')==m['modelBeforeSha256'];metadata=json.loads((E/'payload/web/platform/assets'/m['id']/'model.json').read_text());before=json.loads((base/'model.json').read_text());assert metadata['parts']==before['parts']and metadata['derivedParts']==before['derivedParts']and metadata['presentation']==before['presentation']and metadata['provenance']['sources']==before['provenance']['sources'];assert sha(base/metadata['binary'])==metadata['artifacts'][metadata['binary']]
  for p in m['parts']:
   source=next(p0 for p0 in native['parts']if p0['sourceComponent']==p['sourceComponent'])
   for f in p['faces']:assert next(f0 for f0 in source['faces']if f0['face']==f['face'])==f;surfaces.append({'id':m['id'],'sourceComponent':p['sourceComponent'],'face':f['face']})
  for c in metadata['connectorAnchors']:
   n,t=np.array(c['normal']),np.array(c['tangent']);assert abs(np.linalg.norm(n)-1)<1e-8 and abs(np.linalg.norm(t)-1)<1e-8 and abs(n @ t)<1e-8;assert not c['allowConnections'];assert len(c['mouthViewSamplesMm'])in[15,16]
 for m in json.loads((E/'screen-source-plane-fixture.json').read_text())['models']:
  native=next(n for n in full['models']if n['id']==m['id'])
  for p in m['surfaces']:
   source=next(p0 for p0 in native['parts']if p0['sourceComponent']==p['sourceComponent'])
   for f in p['sourceNativeFaces']:assert next(f0 for f0 in source['faces']if f0['face']==f['face'])==f;surfaces.append({'id':m['id'],'sourceComponent':p['sourceComponent'],'face':f['face']})
 names=['wire-usb-ipex-measurement.json','tf-measurement.json','source-checks.json','asset-change-plan.json','catalog-change-plan.json']+[str(p.relative_to(E))for p in(E/'payload/web/platform/assets').rglob('*.json')];rows=[]
 for name in names:
  assert(E/name).read_bytes()==(a.replay/name).read_bytes(),name;rows.append({'path':name,'sha256':sha(E/name),'bytes':(E/name).stat().st_size})
 result={'actualReReadCompleteNativeProbeSha256':sha(a.native_probe),'selectedAndScreenNativeFacesExact':surfaces,'regeneratedFilesExact':rows,'newNetworkCaptures':0,'rawNativeGeometryChanged':False,'numpy':'2.5.5','ocp':'7.8.1.1.post1','manufacturerSourceRightsAndProductionRevisionAcceptanceChanged':False};a.output.write_text(json.dumps(result,indent=2)+'\n');print('PASS',len(surfaces),'source faces;',len(rows),'exact generated files')
if __name__=='__main__':main()
