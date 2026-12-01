#!/usr/bin/env python3
"""Check the CloudZao payload against retained source geometry and nominal windows.
Numerical coherence is distinct from incomplete physical calibration.
"""
import argparse,gzip,hashlib,json,math,pathlib,struct
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--evidence-root',type=pathlib.Path,required=True);a=p.parse_args();root=a.evidence_root
sha=lambda path:hashlib.sha256(path.read_bytes()).hexdigest()
plan=json.load(open(root/'integration-plan.json'));results=[]
for entry in plan['items']:
 pid=entry['productId'];source=a.source_root/'web/platform/assets'/pid;folder=root/'payload/web/platform/assets'/pid;m=json.load(open(folder/'model.json'));old=json.load(open(source/'model.json'));assert sha(source/'model.json')==entry['baseSha256'];assert sha(folder/'model.json')==entry['payloadSha256']
 for f in entry['files']:assert sha(root/f['payload'])==f['sha256']
 binary=folder/m['binary'] if (folder/m['binary']).exists() else source/m['binary'];raw=binary.read_bytes();raw=gzip.decompress(raw) if m.get('binaryCompression')=='gzip' else raw
 geom=[]
 for part in m['parts']:
  values=list(struct.iter_unpack('<6f',raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24]));assert len(values)==part['vertexCount'];assert all(math.isfinite(v) for point in values for v in point)
  bounds=[[min(v[i] for v in values) for i in range(3)],[max(v[i] for v in values) for i in range(3)]];error=max(abs(bounds[j][i]-part['boundsMm'][j][i]) for j in range(2) for i in range(3));assert error<.0001;geom.append({'part':part['name'],'finite':True,'storedBoundsResidualMm':error})
 s=m['presentation']['screen'];old_s=old['presentation']['screen'];assert s['sizeMm']==old_s['sizeMm'],'Native framebuffer area must remain unchanged';front=next(q for q in m['parts'] if q['name'] in ['front-cover','front-glass-frame']);z=front['boundsMm'][1][2];offset=s['positionMm'][2]-z
 screen={'activeAreaUnchanged':True,'activeSizeMm':s['sizeMm'],'coverFrontZMm':z,'originalFramebufferZMm':old_s['positionMm'][2],'finalFramebufferZMm':s['positionMm'][2],'originalDepthOffsetMm':old_s['positionMm'][2]-z,'finalDepthOffsetMm':offset,'basis':'rendering tolerance on existing source-reconstructed/CAD cover; actual panel/cover stack remains unknown'}
 if pid.startswith('metalio'):
  x,y,_=s['positionMm'];w,h=s['sizeMm'];lo,hi=front['boundsMm'];margins=[x-w/2-lo[0],hi[0]-x-w/2,y-h/2-lo[1],hi[1]-y-h/2];assert min(margins)>1;assert abs(offset-.005)<1e-7;screen['continuousCadCoverMarginsMm']=margins
 else:
  nominal=(1.54 if pid.endswith('154') else 3.95)*25.4/math.sqrt(2);assert max(abs(v-nominal) for v in s['sizeMm'])<1e-9;back=next(p for p in m['derivedParts'] if p['id']=='display-backing')['geometry'];overlap=[(back['sizeMm'][i]-s['sizeMm'][i])/2 for i in range(2)];gap=s['positionMm'][2]-(back['centerMm'][2]+back['sizeMm'][2]/2);assert min(overlap)>.1999;assert abs(gap-.005)<1e-6;assert abs(offset+.01)<1e-6;screen.update(backingOverlapEachEdgeMm=overlap,framebufferToBackingGapMm=gap,nominalDiagonalInch=1.54 if pid.endswith('154') else 3.95)
 anchors=[];parents={x['name'] for x in m['parts']}|{x['id'] for x in m['derivedParts']};known={x['id'] for x in m['provenance']['sources']}
 for q in m.get('connectorAnchors',[]):
  assert q['parentPart'] in parents;assert all(x in known for x in q['sourceIds']);n,t=q['normal'],q['tangent'];assert abs(sum(x*x for x in n)-1)<1e-6;assert abs(sum(x*x for x in t)-1)<1e-6;assert abs(sum(x*y for x,y in zip(n,t)))<1e-6;assert q['allowConnections'] is False;anchors.append({'id':q['id'],'parentPart':q['parentPart'],'positionMm':q['positionMm'],'normal':n,'tangent':t,'orthonormal':True})
 results.append({'id':pid,'modelSha256':sha(folder/'model.json'),'geometrySha256':sha(binary),'parts':geom,'screen':screen,'anchors':anchors,'physicalCalibration':'draft','electrical':'not newly verified','protocol':'not newly verified','runtime':'not exercised by this model repair'})
report={'brand':'CloudZao','numericChecksPassed':True,'physicalCalibrationPassed':False,'items':results};(root/'numeric-checks.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'products':len(results),'numericChecksPassed':True,'physicalCalibrationPassed':False}))
