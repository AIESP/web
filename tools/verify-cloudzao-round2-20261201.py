#!/usr/bin/env python3
import argparse,gzip,hashlib,json,math,pathlib,struct
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--first-evidence',type=pathlib.Path,required=True);p.add_argument('--evidence-root',type=pathlib.Path,required=True);a=p.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();report=[]
for e in json.load(open(a.evidence_root/'integration-plan.json'))['items']:
 pid=e['productId'];base=a.first_evidence/'payload/web/platform/assets'/pid/'model.json';assert sha(base)==e['baseModelSha256'];folder=a.evidence_root/'payload/web/platform/assets'/pid;m=json.load(open(folder/'model.json'));old=json.load(open(base));assert old['presentation']['screen']['sizeMm']==m['presentation']['screen']['sizeMm']
 for f in e['files']:assert sha(a.evidence_root/f['payload'])==f['sha256']
 binary=folder/m['binary'];binary=binary if binary.exists() else a.source_root/'web/platform/assets'/pid/m['binary'];raw=binary.read_bytes();raw=gzip.decompress(raw) if m.get('binaryCompression')=='gzip' else raw
 parts=[]
 for q in m['parts']:
  v=list(struct.iter_unpack('<6f',raw[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]));assert len(v)==q['vertexCount'];assert all(math.isfinite(x) for p in v for x in p);bounds=[[min(p[i] for p in v) for i in range(3)],[max(p[i] for p in v) for i in range(3)]];error=max(abs(bounds[j][i]-q['boundsMm'][j][i]) for j in range(2) for i in range(3));assert error<.0001;parts.append({'name':q['name'],'finite':True,'boundsResidualMm':error})
 anchors=[]
 for q in m.get('connectorAnchors',[]):
  assert q['parentPart'] in {p['name'] for p in m['parts']}|{p['id'] for p in m['derivedParts']};assert abs(sum(x*x for x in q['normal'])-1)<1e-6;assert abs(sum(x*x for x in q['tangent'])-1)<1e-6;assert abs(sum(x*y for x,y in zip(q['normal'],q['tangent'])))<1e-6;anchors.append(q)
 screen=m['presentation']['screen'];front=next(p for p in m['parts'] if p['name'] in ['front-cover','front-glass-frame']);offset=screen['positionMm'][2]-front['boundsMm'][1][2]
 if pid.endswith('154'):
  assert not any(p['name'].startswith('debug-') for p in m['parts']);assert m['presentation']['bodySizeMm']==[35.7,42.8,22];assert abs(offset+.01)<1e-5;back=next(p for p in m['derivedParts'] if p['id']=='display-backing')['geometry'];assert min((back['sizeMm'][i]-screen['sizeMm'][i])/2 for i in range(2))>.1999
 report.append({'id':pid,'modelSha256':sha(folder/'model.json'),'geometrySha256':sha(binary),'parts':parts,'anchors':anchors,'screenActiveSizeUnchanged':True,'framebufferCoverOffsetMm':offset,'physicalCalibrationComplete':False})
value={'items':report,'numericChecksPassed':True,'physicalCalibrationComplete':False};(a.evidence_root/'numeric-checks.json').write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'products':len(report),'numericChecksPassed':True,'physicalCalibrationComplete':False}))
