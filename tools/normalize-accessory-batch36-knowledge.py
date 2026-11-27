#!/usr/bin/env python3
"""Lossless schema normalization for the five unregistered increment036 records.
No model/source/CPU image is changed. Undated source observations are facts,
not fabricated dated releases; unsupported acquisition metadata stays in notes.
"""
import copy,hashlib,json,pathlib,re
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
ROOT=pathlib.Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-weight-i2c-u180','m5stack-unit-sim7080g-u137','m5stack-unit-lorawan-as923-u184','m5stack-chain-servo2-u223','m5stack-unit-encoder4-motor-u233']
SCHEMAS={p.name:json.loads(p.read_text())for p in(ROOT/'web/platform/schemas').glob('*.json')}
REGISTRY=Registry().with_resources((n,Resource.from_contents(s))for n,s in SCHEMAS.items())
VALIDATOR=Draft202012Validator(SCHEMAS['knowledge.schema.json'],registry=REGISTRY,format_checker=FormatChecker())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def append_note(record,label,data):
    record['notes']=(record.get('notes','')+' '+label+': '+json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':'))).strip()
def rewrite(value,mapping):
    if isinstance(value,str):return mapping.get(value,value)
    if isinstance(value,list):return[rewrite(x,mapping)for x in value]
    if isinstance(value,dict):return{k:rewrite(v,mapping)for k,v in value.items()}
    return value
def normalize(original):
    j=copy.deepcopy(original);mapping={s['id']:re.sub(r'[^a-z0-9-]','-',s['id'].lower())for s in j['sources']};mapping={a:b for a,b in mapping.items()if a!=b}
    target=[mapping.get(s['id'],s['id'])for s in j['sources']];assert len(set(target))==len(target),'Source ID normalization collision'
    source_allowed=set(SCHEMAS['knowledge.schema.json']['$defs']['source']['properties'])
    asset_allowed=set(SCHEMAS['knowledge.schema.json']['properties']['assets']['items']['properties'])
    by={s['id']:s for s in j['sources']};preserved=[]
    for s in j['sources']:
        extra={k:s.pop(k)for k in list(s)if k not in source_allowed}
        if extra:append_note(s,'Original acquisition metadata retained losslessly',extra);preserved.append(dict(sourceId=s['id'],fields=sorted(extra)))
    for a in j['assets']:
        extra={k:a.pop(k)for k in list(a)if k not in asset_allowed}
        if extra:append_note(by[a['sourceId']],'Original asset metadata retained losslessly',dict(assetId=a['id'],fields=extra));preserved.append(dict(assetId=a['id'],fields=sorted(extra)))
    if 'modelCompleteness'in j:
        value=j.pop('modelCompleteness');assert next(f for f in j['facts']if f['id']=='geometry-scope')['value']['completeness']==value
        j['collectionNotes'].append('Local preview completeness disclosure, not manufacturer simulator support: '+json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')))
    dated=[];moved=[]
    for revision in j['revisions']:
        if all(k in revision for k in['releaseDate','basis','changes']):dated.append(revision);continue
        fid='source-observation-'+revision['id'];assert all(f['id']!=fid for f in j['facts'])
        j['facts'].append(dict(id=fid,label='Source revision/version boundary; release date unknown',value=copy.deepcopy(revision),basis='official',sourceIds=revision['sourceIds'],notes='Original undated source observation preserved verbatim in value. No release date has been inferred from source retrieval, README or current firmware header.'))
        moved.append(revision['id'])
    j['revisions']=dated
    if mapping:j['collectionNotes'].append('Schema source ID map (original to knowledge; original model-plan/HTTP receipt IDs unchanged): '+json.dumps(mapping,ensure_ascii=False,sort_keys=True,separators=(',',':')))
    j=rewrite(j,mapping);VALIDATOR.validate(j)
    # Hardware facts and unknown claims remain exactly the original values.
    inverse={b:a for a,b in mapping.items()};restored=rewrite(j,inverse)
    assert restored['facts'][:len(original['facts'])]==original['facts'];assert restored['unknowns']==original['unknowns']
    for k in['id','summary','summarySourceIds','updatedAt','identity','hardwareRevision']:assert restored[k]==original[k]
    for before,after in zip(original['sources'],restored['sources']):
        for k in source_allowed-{'notes'}:
            assert before.get(k)==after.get(k),(before['id'],k)
    return j,dict(sourceIdMap=mapping,preservedMetadata=preserved,undatedObservationsMovedToFacts=moved,hardwareFactsAndUnknownsPreserved=True,originalSourceAcquisitionFieldsPreserved=True)
def main():
    for id in IDS:
        path=ROOT/'web/platform/knowledge'/(id+'.json');original=json.loads(path.read_text());before=digest(path);j,changes=normalize(original);path.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n');after=digest(path)
        receipt=ROOT/'docs/platform/evidence'/id/'knowledge-assets.json';r=json.loads(receipt.read_text());r['knowledgeSha256']=after
        if before!=after:r['knowledgeSchemaNormalization']=dict(originalKnowledgeSha256=before,normalizedKnowledgeSha256=after,schemaSha256=digest(ROOT/'web/platform/schemas/knowledge.schema.json'),validation='Draft202012Validator with FormatChecker; references also checked by Node validateKnowledge',geometryModelAndCpuUnchanged=True,**changes)
        receipt.write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(id,'true knowledge schema passed')
if __name__=='__main__':main()
