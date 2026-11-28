#!/usr/bin/env python3
"""Check portable final receipt closure; never relabel stale models or renders.

This verifies retained evidence against current files. It does not rerun Blender,
offline reconstruction, schema validation, guest execution or hardware tests.
"""
import argparse,gzip,hashlib,json
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]
ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('--repo',type=Path,default=ROOT)
ap.add_argument('--write',type=Path)
a=ap.parse_args();root=a.repo.resolve()
ev=root/'docs/platform/evidence/accessory-expansion-batch54/final'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
get=lambda p:json.loads(p.read_text())
entriesPath=root/'docs/platform/research/accessory-batch54-entries.json'
entries=get(entriesPath);assert len(entries)==5
ids={e['id']for e in entries};assert len(ids)==5
expectedViews={'M125':13,'M013-V11':15,'K012-B-V12':12,'M145':14,'M128':21}
reports={name:get(ev/name)for name in['three-assembly-check.json','whole-object3d-check.json','whole-uv-alpha-check.json','offline-byte-check.json','native-reference-review.json','packet-schema-check.json','contact-sheet-receipt.json','render-receipt.json','render-inputs/receipt.json','mbus-source-v-actual-mesh.json']}
assert reports['packet-schema-check.json']['entriesSha256']==sha(entriesPath)
assert reports['mbus-source-v-actual-mesh.json']['sourceMeasurementSha256']==sha(root/'docs/platform/research/accessory-batch54-mbus-source-register.json')
identity=get(ev/'mbus-unchanged-identity.json');assert {r['id']for r in identity['results']}==ids and all(r['identical']and r['beforeSha256']==r['afterSha256']for r in identity['results'])
detail=get(ev/'details/receipt.json');renderNames={r['file']:r['sha256']for c in reports['contact-sheet-receipt.json']['models']for r in c['renders']}
for d in detail['images']:
    path=ev/'details'/d['file'];assert sha(path)==d['sha256']
    assert hashlib.sha256(Image.open(path).convert('RGBA').tobytes()).hexdigest()==d['decodedRgbaSha256']
    assert renderNames[d['sourcePng']]==d['sourcePngSha256']
out=[]
for e in entries:
    id=e['id'];folder=root/'web/platform/assets'/id;digest=sha(folder/'model.json');model=get(folder/'model.json')
    assert model['connectorAnchors']['allowConnections']is False
    for filename,value in model['artifacts'].items():assert sha(folder/filename)==value
    rows={}
    for name,data in reports.items():
        key='models'if'models'in data else'results'
        assert {x['id']for x in data[key]}==ids,(name,'Missing/duplicate model')
        selected=[r for r in data[key]if r['id']==id];assert len(selected)==1
        rows[name]=selected[0];assert selected[0]['modelSha256']==digest,(id,name,'Stale receipt')
    assert rows['packet-schema-check.json']['knowledgeSha256']==sha(root/'web/platform/knowledge'/(id+'.json'))
    assert all(c['status']=='passed'for c in rows['whole-uv-alpha-check.json']['checks'])
    assert all(c['status']=='passed'for c in rows['mbus-source-v-actual-mesh.json']['checks'])
    foreign=rows['whole-object3d-check.json'];assert foreign['wholeLiveRoot']
    assert all(r['foreignNegative']['expectedRejected']and r['foreignNegative']['actualSecondInstance']for r in foreign['rays'])
    offline=rows['offline-byte-check.json'];assert {p.name for p in folder.iterdir()if p.is_file()}=={f['file']for f in offline['files']}
    for f in offline['files']:assert sha(folder/f['file'])==f['sha256']and (folder/f['file']).stat().st_size==f['bytes']
    inputs=rows['render-inputs/receipt.json'];path=ev/'render-inputs'/inputs['file'];assert sha(path)==inputs['gzipSha256'];raw=gzip.decompress(path.read_bytes())
    assert hashlib.sha256(raw).hexdigest()==inputs['normalizedActualRenderInputsSha256'];scene=json.loads(raw)
    assert scene['modelSha256']==digest and scene['sourceModelFile']=='$REPO/web/platform/assets/'+id+'/model.json'
    contact=rows['contact-sheet-receipt.json'];assert sha(ev/contact['contactSheet'])==contact['contactSheetSha256']
    assert len(contact['renders'])==expectedViews[e['sku']]
    assert {r['file']for r in contact['renders']}==set(rows['render-receipt.json']['renders'])
    for p in contact['referencePhotos']:assert sha(folder/p['file'])==p['sha256']
    out.append(dict(id=id,sku=e['sku'],modelSha256=digest,files=offline['fileCount'],cpuViews=len(contact['renders']),checks=len(rows['whole-uv-alpha-check.json']['checks']),receiptClosure='passed'))
review=get(root/'docs/platform/research/accessory-batch54-review.json')
for name,digest in review['evidence']['toolSha256'].items():assert sha(root/name)==digest,('Changed review tool',name)
report=dict(schemaVersion='1',scope=__doc__,models=out,files=sum(r['files']for r in out),cpuViews=sum(r['cpuViews']for r in out),checks=sum(r['checks']for r in out))
if a.write:a.write.parent.mkdir(parents=True,exist_ok=True);a.write.write_text(json.dumps(report,indent=2)+'\n')
print('Current',len(out),'models,',report['files'],'files,',report['cpuViews'],'CPUviews,',report['checks'],'checks and full normalized input receipts close without stale bindings')
