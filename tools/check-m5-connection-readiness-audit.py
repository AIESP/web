#!/usr/bin/env python3
"""Offline consistency and retained source hash checks; no new electrical/pin1 acceptance."""
import csv,hashlib,json,pathlib
R=pathlib.Path(__file__).resolve().parents[1];P=R/'docs/platform/research/m5-published038-connection-readiness.json';d=json.loads(P.read_bytes());rows=d['rows'];assert d['snapshot']=='1c1b9c7b1d999f98f4dedb37074a6bcc361449db';assert len(rows)==len({r['id']for r in rows})==200;assert sum(r['inFrozenTargetScope']is True for r in rows)==194;assert all(r['newPhysicalRouteApprovedByThisAudit']is False for r in rows);assert d['summary']['newRoutesApproved']==0
u=next(r for r in rows if r['sku']=='U006');assert {v['id']for v in u['electricalDefinitionVariants']}=={'m5stack-unit-hub-u006','m5stack-unit-hub-u006:gpio'};assert u['electricalDefinitionId']=='m5stack-unit-hub-u006';assert len(list(csv.DictReader(P.with_suffix('.csv').open())))==200
assert sum(len(r['declaredPorts'])for r in rows)==499;assert sum(p['projectVisualGroveGate']for r in rows for p in r['declaredPorts'])==9;assert len(d['sourceResolutionSummary']['unresolvedReferences'])==13
E=R/'docs/platform/evidence/m5-u006-pin1-source-review';c=json.loads((E/'source-closure-checkpoint.json').read_bytes());assert c['sourceClosedNewOutputs']==0 and len(c['perOutput'])==3;assert all(p['allowConnections']is False and p['physicalPin1PadOrConductor']is None and p['localMinusXToPlusXPinOrder']is None for p in c['perOutput']);assert c['publicHardwareSearch']['treeSha']=='837fdeba5f389698e5e311e479f1b56339038779';count=0
for s in c['sources']:
 p=E/s.get('archiveName','missing')
 if p.is_file():assert hashlib.sha256(p.read_bytes()).hexdigest()==s['sha256']and p.stat().st_size==s['bytes'];count+=1
 if s.get('curatedProjection'):
  q=s['curatedProjection'];p=E/q['retainedProjection'];assert hashlib.sha256(p.read_bytes()).hexdigest()==q['projectionSha256']and p.stat().st_size==q['projectionBytes'];count+=1
assert c['historySearch']['status']=='incomplete';assert not any(c['changes'].values());print('PASS:200unique rows,194targets,2U006variants,13explicit unresolved refs,0newroutes,0/3newpin1closures,',count,'retained source/projection hashes')
