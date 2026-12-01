#!/usr/bin/env python3
"""Source-bound declarations inventory. Never treats recorded poses as calibration."""
import argparse,collections,hashlib,importlib.util,json,subprocess
from pathlib import Path
P=argparse.ArgumentParser();P.add_argument('--source-root',type=Path,required=True);P.add_argument('--out',type=Path,required=True);a=P.parse_args();root=Path(__file__).resolve().parents[1];base=a.source_root/'web/platform';targets=json.loads((root/'docs/platform/evidence/ports-m5stack-20261201/targets.json').read_text());ids={x['id'] for x in targets}
spec=importlib.util.spec_from_file_location('todo',root/'tools/report-connector-calibration-todo.py');todo=importlib.util.module_from_spec(spec);spec.loader.exec_module(todo)
revision=subprocess.check_output(['git','-C',str(a.source_root),'rev-parse','HEAD'],text=True).strip();allrows=todo.inventory(a.source_root,revision,'https://github.com/AIESP/web');rows=[x for x in allrows['subjects'] if x['id'] in ids]
lookup={x['id']:x for fn in ['products.json','accessories.json'] for x in json.loads((base/'catalog'/fn).read_text())['items']}
for row in rows:
 item=lookup[row['id']];row['sources']=item.get('sources',[]);row['model']['renderingMode']='built-in-procedural' if row['id']=='m5stack-stopwatch' else 'declared-manufacturer-model' if row['model']['status']=='read' else 'missing-preview';row['missingPartsStatus']='not-physically-reviewed';row['wrongModelStatus']='not-physically-reviewed';row['mechanicalStatus']='pending-source-calibration';row['electricalStatus']='not-revalidated';row['protocolStatus']='not-revalidated';row['runtimeStatus']='outside-this-inventory';row['screenFit']={'status':'not-applicable' if not item.get('display') else 'pending-cad-and-photo-depth-edge-check'}
 path=row['model'].get('path');model=json.loads((a.source_root/path).read_text()) if path and (a.source_root/path).is_file() else None
 if model:
  row['model']['declaredArtifactChecks']=[{'path':str(Path(path).parent/name),'expected':expected,'actual':hashlib.sha256((a.source_root/Path(path).parent/name).read_bytes()).hexdigest() if (a.source_root/Path(path).parent/name).is_file() else None} for name,expected in model.get('artifacts',{}).items()]
  row['model']['artifactHashesMatch']=all(x['actual']==x['expected'] for x in row['model']['declaredArtifactChecks']);row['model']['limitations']=model.get('limitations',[])
  row['model']['sourceProvenance']=model.get('provenance',{}); row['screenFit']['recordedScreen']=model.get('presentation',{}).get('screen');row['screenFit']['recordedGlassSurfaces']=[x for x in model.get('derivedSurfaces',[]) if x.get('role')=='glass']
  rigid={}
  for group in model.get('presentation',{}).get('inspectionGroups',[]):
   for part in group['parts']:rigid.setdefault(part,[]).append(group['id'])
  servo={}
  for group in model.get('presentation',{}).get('servoJoints',[]):
   for part in group['parts']:servo.setdefault(part,[]).append(group['id'])
  records={pid:(pointer,p) for pointer,p,pid in todo.model_connector_records(model)}
  for port in row['ports']:
   rec=records.get(port['declaredId']);port['graphToModelMapping']='unverified-same-id-candidate' if rec and any(r['kind']!='source-model-record' for r in port['records']) else 'unresolved'
   port['mechanicalStatus']='pending';port['positionAndOrientationVerified']=False
   if rec:
    pointer,p=rec;port['recordedPose']={k:p[k] for k in todo.POSE_FIELDS if k in p};port['inspectionGroups']=rigid.get(port['declaredId'],[]);port['servoJoints']=servo.get(port['declaredId'],[]);port['rigidPartId']=p.get('rigidPartId');port['rigidBodyStatus']='unresolved' if not p.get('rigidPartId') else 'recorded-unverified'
 row['queuePriority']=0 if row['id']=='m5stack-k151' else 1 if row['model']['status']!='read' else 2 if not row['ports'] else 3
assert len(rows)==len(targets)==440,(len(rows),len(targets));rows.sort(key=lambda x:(x['queuePriority'],x['id']));counts=collections.Counter();
for row in rows:
 counts['subjects']+=1;counts['model-'+row['model']['status']]+=1;counts['candidatePorts']+=len(row['ports']);counts['withoutCandidatePorts']+=not row['ports'];counts['artifactHashMismatches']+=row['model'].get('artifactHashesMatch') is False
source_records={}
for row in rows:
 provenance=row['model'].get('sourceProvenance',{})
 for source in provenance.pop('sources',[]):
  key=hashlib.sha256(json.dumps(source,sort_keys=True).encode()).hexdigest();source_records[key]=source;provenance.setdefault('sourceRecordHashes',[]).append(key)
 if row['id']=='m5stack-k151':row['repair']={'status':'partial-payload','changePlan':'change-plan.json','sourceCheck':'stackchan-source-check.json','numericalCheck':'stackchan-numeric.json','browserCheck':'stackchan-browser.json','screenFit':'69 source-bound perimeter samples passed; hidden backing construction estimated','microSd':'new source-bound mouth anchor, exact hidden mating depth unverified','groveOrdinalMapping':'unresolved'}
out={'schemaVersion':1,'sourceRecords':source_records,'scope':'440 exact targets; declared port candidates and existing geometry/source records, not a complete physical denominator. No passed calibration inferred.','sourceRevision':revision,'summary':dict(counts),'items':rows};a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n');print(json.dumps(out['summary'],indent=2))
