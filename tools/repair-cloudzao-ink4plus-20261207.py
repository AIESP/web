#!/usr/bin/env python3
"""Guarded metadata repair; source root stays read-only, output must be new."""
import argparse,copy,hashlib,json
from pathlib import Path

p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
assert not a.output.exists(), 'Output must be new'
pid='metalio-ink4-plus';base=Path('web/platform/assets')/pid
sha=lambda b:hashlib.sha256(b).hexdigest()
guards={'model.json':'606f788df1c326f9e7535f116ca0f79068f21c9f9d52298c28bfa1b7ba2a5f45','model-plan.json':'babc286e09e3634a1ac18a5730a3076b21f8270f3578d6beea0b00b95e30a624'}
original={}
for name,h in guards.items():
 raw=(a.source_root/base/name).read_bytes();assert sha(raw)==h, 'Before hash changed: '+name;original[name]=json.loads(raw)
m=copy.deepcopy(original['model.json']);plan=copy.deepcopy(original['model-plan.json'])
port=next(q for q in m['connectorAnchors'] if q['id']=='microsd');assert port['parentPart']=='cad-detail-7'
assert next(q for q in m['parts'] if q['name']=='cad-detail-7')['sourceComponent']==7
assert sum(q['name']=='shell-rim' for q in m['parts'])==1
assert not any('cad-detail-7' in g['parts'] for g in m['presentation']['inspectionGroups'])
sources=['manufacturer-cad','plus-hands-on-0667','plus-hands-on-0659']
port['parentPart']='shell-rim'
port['basis']='Manufacturer CAD outer tray face and shell opening, cross-identified by same-SKU closed/ejected-tray photographs; visible entrance frame only'
port['notes']='Fixed shell entrance observation frame, not the removable tray face or hidden SD socket. Existing mouth position/normal/tangent preserved; its 0.02mm display offset from the native outer-face extremum is not a measured clearance. Real contact socket carrier, pin1, mating and insertion depth remain unknown.'
group={'id':'card-tray-face','parts':['cad-detail-7'],'offsetMm':[0,-6,0],'sourceIds':sources,'notes':'Only the manufacturer CAD outer tray face is present. Same-SKU ejected-tray photo supports withdrawal along the bottom outward axis -Y; 6mm is an authored inspection separation, not measured tray travel or engagement. Complete tray, latch and hidden SD contact socket geometry remain unknown. Restore original CAD pose exactly at zero.'}
m['presentation']['inspectionGroups'].append(group)
recipe={'baselineModelSha256':guards['model.json'],'baselinePlanSha256':guards['model-plan.json'],'scope':'Separate removable outer tray face from fixed-shell entrance observation frame','graphPortId':'microsd','modelAnchorId':'microsd','oldParentPart':'cad-detail-7','newParentPart':'shell-rim','preservedAnchorFields':['positionMm','normal','tangent','allowConnections','sourceIds'],'inspectionGroup':group,'sourceIds':sources,'replay':'Run the adjacent repair.py against the two guarded current baseline files. Historical model-plan producer fields are retained; this is an incremental metadata recipe.','physicalSocketCarrier':'unknown','physicalInsertionDepthMm':None,'physicalTrayTravelMm':None,'mechanicalCalibration':'draft','electricalProtocolRuntime':'unchanged and not reverified'}
plan['trayEntranceCarrierRepair']=recipe
out=a.output/'payload'/base;out.mkdir(parents=True)
files=[]
for name,value in [('model.json',m),('model-plan.json',plan)]:
 raw=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode();(out/name).write_bytes(raw)
 files.append({'path':str(base/name),'beforeSha256':guards[name],'payload':str(Path('payload')/base/name),'sha256':sha(raw),'bytes':len(raw)})
before=copy.deepcopy(original['model.json']);after=copy.deepcopy(m)
before['connectorAnchors']=after['connectorAnchors'];before['presentation']['inspectionGroups']=after['presentation']['inspectionGroups'];assert before==after
assert all(m[k]==original['model.json'][k] for k in ['parts','binary','artifacts','derivedParts','sourceTransform','dimensions'])
assert m['presentation']['screen']==original['model.json']['presentation']['screen']
report={'schemaVersion':1,'kind':'source-bound-visible-entrance-carrier-repair','productId':pid,'hardwareRevision':'unspecified by retained manufacturer CAD','formalCandidateCommit':'9bfed30348b06daf3aa2806cbad1becd0300f66a','files':files,'recipe':recipe,'nativeGeometryChanged':False,'catalogKnowledgeOrPermissionChanged':False,'sourceBodiesCopied':0,'fullProductAccepted':False}
(a.output/'change-plan.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'files':len(files),'payloadBytes':sum(x['bytes']for x in files),'status':'reviewable draft metadata repair'}))
