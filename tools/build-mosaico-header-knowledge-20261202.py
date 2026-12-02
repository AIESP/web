#!/usr/bin/env python3
"""Append one guarded ESP-Mosaico body/source update without replacing its index."""
from pathlib import Path
import argparse, copy, hashlib, json

PRODUCT='espressif-esp-mosaico'
def encode(value): return (json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
def sha(body): return hashlib.sha256(body).hexdigest()

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['root','before-knowledge','before-index','browser-report','output']:
        p.add_argument('--'+name,type=Path,required=True)
    p.add_argument('--updated-at',required=True)
    a=p.parse_args(); assert not a.output.exists()
    before_body=a.before_knowledge.read_bytes();before=json.loads(before_body);k=copy.deepcopy(before)
    assert k['id']==PRODUCT and len(k['facts'])==35 and len(k['sources'])==26
    model_path=a.root/'web/platform/assets'/PRODUCT/'model.json';model_body=model_path.read_bytes();m=json.loads(model_body)
    sidecar_body=(model_path.parent/'header-body-photo-plan.json').read_bytes();sidecar=json.loads(sidecar_body)
    assert m['artifacts']['header-body-photo-plan.json']==sha(sidecar_body)
    ui=json.loads(a.browser_report.read_text())
    assert ui['status']=='passed-bounded-ordinary-ui-no-guest' and ui['capture']['error']=='NO_FRAME'
    assert next(x for x in ui['binding']if x['path'].endswith('/model.json'))['sha256']==sha(model_body)
    sources=[]
    for source_id in ['header-distributor-listing','header-series-drawing']:
        source=copy.deepcopy(next(s for s in m['provenance']['sources']if s['id']==source_id))
        assert source_id not in {s['id']for s in k['sources']}
        if source['fetchedAt'].endswith('+00:00'):
            source['acquisitionTimestampOriginal']=source['fetchedAt']
            source['fetchedAt']=source['fetchedAt'].removesuffix('+00:00')+'Z'
            source['receiptTimeNote']='CanonicalUTC Z is the same instant as acquisitionTimestampOriginal; the original private request receipt and model provenance literal are retained.'
        sources.append(source)
    k['sources']+=sources
    k['assets'].append({'id':'header-series-drawing','sourceId':'header-series-drawing','role':'manufacturer-document','url':sources[1]['url']})
    k['facts'] += [
        {'id':'derived-header-bodies-after05','label':'两侧排母可见壳体深度校正','group':'derived-model-registration','basis':'image-measurement',
         'sourceIds':['base-front','guide-v12'],'method':'Fixed V1.2 Basefront photo30c08bac; source04 coplanar2.54mm grid matrix retained. Manual inner black-housing boundaries x277.5/650.5px over y208..508; fixed CAD mouthX±21.95mm. Rebuild and actual constructor checks are in fix/verify-mosaico-header-bodies-20261202 tools.',
         'uncertainty':'Shared6.2±.5mm is a conditional visual reconstruction.±1.5px edge range plus common mounting/photographic registration assumptions; not manufacturer tolerances or insertion-depth acceptance.',
         'value':{'depthBeforeMm':4,'depthAfterMm':6.2,'depthUncertaintyMm':.5,'rearResidualBeforeMm':[r['beforeRearResidualMm']for r in sidecar['features']],'rearResidualAfterMm':[r['afterRearResidualMm']for r in sidecar['features']],'mouthFramesChanged':False,'pinMappingChanged':False,'allowConnectionsChanged':False}},
        {'id':'header-series-220r-drawing','label':'取得的220R系列厂家图纸及适用边界','group':'hardware-source-conflict','basis':'official','sourceIds':['header-distributor-listing','header-series-drawing'],
         'value':{'manufacturer':'Ckmtw','drawingTitle':'220R-2*XP H=8.5mm','drawingDate':'2009-05-19','revision':'A','bodyDepthMm':8.5,'bodyDepthToleranceMm':.15,'bodyHeightMm':5,'bodyHeightToleranceMm':.15,'bodyLength20PinsMm':25.9,'bodyLengthToleranceMm':.3,'pitchMm':2.54,'PCBdrillMm':1.02,'PCBdrillToleranceMm':.05,'scope':'Genericseries sheet linked by supplier exactC124406 listing, byte-matched primary supplier download/mirror. Not a calibrated installed assembly;8.5mm depth is not adopted because it conflicts with the source-registered photographed body footprint.'}},
        {'id':'derived-model-binding-after05','label':'可见排母壳体校正资产绑定','group':'derived-model-registration','basis':'image-measurement','sourceIds':['base-front','guide-v12','header-series-drawing'],
         'method':'Guarded b141source04 model → two inward body-depth leaves plus source notes; production52862602 constructor compares four source frames at inspection0/.5/1/0, unchanged native meshes/screen. Ordinary browser received the exact after model and exercised four selections/16inspection samples/four resets without guest firmware.',
         'uncertainty':'All photo/assembly-depth and unmapped physicalpin1/mating/electrical/runtime limits are retained. Browser NO_FRAME is not execution.',
         'value':{'modelSha256':sha(model_body),'supersedesModelSha256':sidecar['beforeModelSha256'],'geometrySha256':sidecar['geometrySha256'],'headerPlanSha256':sha(sidecar_body),'factorySha256':next(x['sha256']for x in ui['binding']if x['path']=='./manufacturer-model.js'),'ordinaryPortSelections':4,'inspectionSamples':16,'ordinaryResets':4,'guestFirmwareExecuted':False,'mechanicalCalibrationComplete':False}},
    ]
    k['unknowns'].append({'id':'installed-header-series-depth-conflict','label':'装机排母与系列图的对应关系','basis':'unknown','sourceIds':['header-series-drawing','header-distributor-listing','base-front'],'value':None,'reason':'Supplier-linked generic220R H8.5mm drawing and the conditionally registered same-SKU photograph have incompatible visible body depth. Exact installed connector variant, 3D mounting datum, pin1 spatial ordering and physical insertion/mating remain unresolved; no libraryCAD transplant.'})
    k['collectionNotes'].append('after05仅补足同SKU照片中可见的两个排母黑壳后部；保持原35事实/26来源及其UTC前缀、四个口的局部架、所有针表与屏幕装配。新取得厂家系列图8.5mm与装机照片条件投影存在冲突，明确保留，不把孔位可见或NO_FRAME预览当插合/电气/固件验收。新来源UTC +00:00→Z仅规范等时表示，原字面以acquisitionTimestampOriginal保留。')
    k['updatedAt']=a.updated_at
    for key in ['facts','sources','assets','unknowns','collectionNotes']:
        assert k[key][:len(before[key])]==before[key],key
    for key in before:
        if key not in ['facts','sources','assets','unknowns','collectionNotes','updatedAt']:assert k[key]==before[key],key
    body=encode(k);out=a.output/'payload/web/platform/knowledge';out.mkdir(parents=True)
    (out/(PRODUCT+'.json')).write_bytes(body)
    idx=json.loads(a.before_index.read_text());entry=next(x for x in idx['entries']if x['id']==PRODUCT)
    plan={'schemaVersion':1,'productId':PRODUCT,'knowledgeFile':{'path':'web/platform/knowledge/'+PRODUCT+'.json','expectedBeforeSha256':sha(before_body),'afterSha256':sha(body),'afterBytes':len(body),'mode':420},'indexEntryDelta':{'id':PRODUCT,'expectedBeforeEntry':entry,'changes':[{'field':'updatedAt','before':entry['updatedAt'],'after':a.updated_at}]},'indexGlobalUpdatedAtPolicy':'max(existing, appended entry updatedAt), preserve every other entry byte/value and unrelated metadata','beforeCounts':{key:len(before[key])for key in ['facts','sources','assets','unknowns']},'afterCounts':{key:len(k[key])for key in ['facts','sources','assets','unknowns']},'preservedOriginalPrefixAndRuntimeIdentity':True,'noWholeIndexPayload':True}
    (a.output/'knowledge-change-plan.json').write_bytes(encode(plan))
    print(json.dumps({'knowledgeSha256':sha(body),'beforeCounts':plan['beforeCounts'],'afterCounts':plan['afterCounts']},indent=2))

if __name__=='__main__':main()
