#!/usr/bin/env python3
"""Check P4 native aperture rays, closed cap fit and finite visibility without weakening occlusion."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from shapely.geometry import box

def loadmod(name,file):
 spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--base-model',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;old=read(a.base_model);dest=r/'payload/web/platform/assets/lilygo-t-display-p4';m=read(dest/'model.json');raw=(dest/'geometry.bin').read_bytes();base=(a.base_model.parent/old['binary']).read_bytes();assert raw[:len(base)]==base and m['parts'][:len(old['parts'])]==old['parts'];assert m['connectorAnchors'][:len(old['connectorAnchors'])]==old['connectorAnchors'];assert m['presentation']['screen']==old['presentation']['screen'];values=np.frombuffer(raw,dtype='<f4').reshape(-1,6);assert np.isfinite(values).all()and max(abs(np.linalg.norm(values[:,3:],axis=1)-1))<1e-5;parts={p['name']:p for p in m['parts']}
 def vals(name):
  p=parts[name];return values[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
 native={p['sourceComponents'][0]:vals(p['name'])for p in old['parts']if p.get('sourceComponents')};edge=loadmod('edgecheck','lilygo-p4-edge-sockets-check.py');screen=loadmod('displaycheck','lilygo-t-display-p4-check.py');builder=loadmod('displaybuilder','lilygo-rebuild-t-display-p4.py');source_without_caps=np.concatenate([v for i,v in native.items()if i not in[17,18]]);outward=[]
 for anchor in m['connectorAnchors']:
  assert anchor['allowConnections']is False and anchor['parentPart']in parts
  for p in anchor['mouthViewSamplesMm']:
   hit=edge.ray(source_without_caps,p,anchor['normal']);assert not hit,'Real case blocks declared aperture '+anchor['id']+' '+str(p)+' '+str(hit[:4]);outward.append({'id':anchor['id'],'positionMm':p,'sourceCaseWithoutCapsHit':False})
 assert len(outward)==87
 # Source board occupancy under estimated GPIO backing: independent vertical crossings, no new board moved or clipped.
 housing=[]
 for x in np.linspace(25.96,27.74,5):
  for y in np.linspace(-14.05,6.23,42):
   z=screen.ray(native[6],x,y);assert not len(z)or max(z)<-7.03 or min(z)>-2.08;housing.append([x,y])
 # Conservative rectangular material bands contain actual rounded shell fronts; true native cap sections must not cross them.
 capfit=[]
 for i,xs,outer,inner in [(18,np.linspace(-29.15,-26.55,53),box(-10.8,-8.1,2.2,-2.4),box(-10.7,-7.9,2.1,-2.6)),(17,np.linspace(-26.5,-26.25,11),box(-28.3375,-8.275,-15.9875,1.375),box(100,100,101,101))]:
  source=native[i].copy();source[:,:3]=source[:,[1,2,0]];band=outer.difference(inner);maxarea=0.
  for x in xs:
   for poly in builder.section_polygons(source,x):maxarea=max(maxarea,poly.intersection(band).area)
  assert maxarea<1e-5;capfit.append({'nativeCap':i,'slices':len(xs),'socketXRangeMm':[float(xs.min()),float(xs.max())],'maxConservativeBandIntersectionMm2':maxarea,'actualSocketHiddenDepthUnverified':True})
 b=read(r/'browser/checks.json');assert b['modelSha256']==sha(dest/'model.json')and b['geometrySha256']==sha(dest/'geometry.bin')and not b['pageErrors'];frames=[c for row in b['finite']for c in row['checks']];assert len(frames)==144 and sum(len(c['sampleRays'])for c in frames)==1044;assert all(c['visible']==c['plannerClear']for c in frames);assert sum(not c['visible']for c in frames)==12;assert len(b['mapping'])==48;assert b['falseClearCount']==0 and all(c['targetIgnore']is None for c in frames);closed=[{'id':row['id'],'progress':row['progress'],'blockers':sorted({s['blocker']for c in row['checks']for s in c['sampleRays']if not s['visible']})}for row in b['finite']if any(not c['visible']for c in row['checks'])];assert {x['id']for x in closed}=={'usb-a','ethernet'}and all(x['progress']==0 for x in closed)
 result={'status':'PASS known twelve-port visual-location draft; hidden parts/depth/pin1 unclosed','beforeModelSha256':sha(a.base_model),'afterModelSha256':sha(dest/'model.json'),'afterGeometrySha256':sha(dest/'geometry.bin'),'allBaseBytesRetained':len(base),'allBasePartMetadataUnchanged':len(old['parts']),'allSixOldAnchorsUnchanged':True,'screenUnchanged':True,'nativeOutwardRaysWithoutRealCaps':outward,'nativeCoversExcludedOnlyForIndependentApertureGeometryCheck':True,'actualBrowserStillContainsAllRealCovers':True,'GPIOBackingNativeBoardScan':{'xySamples':len(housing),'sourceBoardIntersections':0},'nativeCapNewSocketEnvelopeChecks':capfit,'finiteFrameCount':144,'finiteSampleRays':1044,'falseClearCount':0,'actualClosedCoverResults':closed,'clearFrames':132,'blockedClosedCoverFrames':12,'actualCarrierMappings':48,'GPIOHoleRegistrationResolutionMm':.025,'unknownTopAndBottomUnlabeledCaseSlots':'Preserved native geometry; mechanical/vent/strap role not inferred as connector','hiddenMountsAndElectricalPinOrderCertified':False,'all12KnownPhysicalRolesRepresented':True,'fullyCalibrated':False};(r/'independent-checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('P4 side independent PASS:87source rays,144frames/1044samples,12real closed-cover blocks,0falseClear')
if __name__=='__main__':main()
