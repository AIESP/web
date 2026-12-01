#!/usr/bin/env python3
"""Prepare exact A016 technical inputs from a hash-locked historical source packet.
Raw packaging identifiers, unrelated contact panels, hands and controller labels
are omitted. Original acquisition identities and derivative pixel crops stay explicit.
"""
import argparse,hashlib,json,pathlib,shutil,datetime
from PIL import Image

sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def enc(j):return (json.dumps(j,ensure_ascii=False,indent=2)+'\n').encode()
def main():
    p=argparse.ArgumentParser();p.add_argument('--source',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();s=a.source;o=a.output;o.mkdir(parents=True,exist_ok=True)
    assert not list(o.iterdir()),'Use an empty output folder'
    initial=json.loads((s/'initial-request-receipts.json').read_text())['requests'];media=json.loads((s/'linked-asset-request-receipts.json').read_text())['requests'];requests={r['id']:r for r in initial+media}
    table=next(q for q in json.loads((s/'minimal-table-extracts.json').read_text())if q['sku']=='A016');raw=requests['A016-docs'];b=enc({'sku':'A016','technicalTables':table['tables'],'rawAcquisition':raw,'derivation':'Exact retained technical-table excerpt only; original full HTTP remains outside this packet. The MBus table does not certify a physical30pin socket or local pogo pin order.'});(o/'official-docs-extract.json').write_bytes(b)
    sources=[{'id':'official-docs','title':'Exact A016 official technical-table excerpt','url':raw['url'],'resolvedUrl':raw['finalUrl'],'kind':'product-documentation-extract','status':'fetched','fetchedAt':raw['fetchedAt'].replace('+00:00','Z'),'archiveName':'official-docs-extract.json','mediaType':'application/json','bytes':len(b),'sha256':sha(o/'official-docs-extract.json'),'notes':json.dumps({'rawAcquisition':raw,'retainedArtifactIsDerived':True})}];derivations=[]
    selected=[('A016-doc-asset-01','photo-0','reference-photo-0.webp',None),('A016-doc-asset-02','photo-1','reference-photo-1.webp',None),('A016-doc-asset-07','photo-2','reference-photo-2.webp',None),('A016-doc-asset-05','photo-3','reference-photo-3.png',[230,365,700,700]),('A016-doc-asset-08','dimensions','dimensions.png',None),('A016-doc-asset-04','package-technical-card','package-technical-card.png',[300,240,700,420])]
    retained=json.loads((s/'retained-source-inputs.json').read_text())['files'];byId={q['sourceId']:q for q in retained}
    for originalId,id,name,crop in selected:
        r=requests[originalId];q=byId[originalId];original=s/q['file'];assert sha(original)==q['sha256']
        if crop:
            image=Image.open(original).convert('RGBA');image.crop(crop).save(o/name)
            reason='Keep only charger itself; remove unrelated controller marking/hands.' if id=='photo-3' else 'Keep only product name/technical size and weight; omit complete serial/trace-code/contact panel.'
            derivations.append({'sourceId':id,'originalSourceId':originalId,'originalAcquisition':r,'file':name,'originalSha256':q['sha256'],'retainedSha256':sha(o/name),'cropXYXY':crop,'method':'Original-pixel rectangular crop; no regenerated letters or product texture.','reason':reason})
        else:shutil.copyfile(original,o/name)
        sources.append({'id':id,'title':'Exact A016 '+id,'url':r['url'],'resolvedUrl':r['finalUrl'],'kind':'dimension-image'if id=='dimensions'else'product-photo','status':'fetched','fetchedAt':r['fetchedAt'].replace('+00:00','Z'),'archiveName':name,'sha256':sha(o/name),'bytes':(o/name).stat().st_size,'mediaType':'image/png'if name.endswith('.png')else'image/webp','notes':json.dumps({'originalSourceId':originalId,'originalAcquisition':r,'retainedArtifactIsDerived':bool(crop),'cropXYXY':crop},ensure_ascii=False)})
    report={'schemaVersion':'1','sku':'A016','sources':sources,'derivations':derivations,'sourcePacketCommit':'bb97fbb306d6dd1c365c22492681392205aec842','sourcePacketRecoveredBy':'full Gitblob identity of retained source file, not reconstructed historical whole-tree aliases','cadSearch':{'repository':'https://github.com/m5stack/M5_Hardware','commit':'98f478a296bf1cd28f1adf86e13a711c9ebe02fa','completeTreeEntries':1002,'exactA016CadFound':False,'exactA016EmbeddedStepFound':False,'relatedBottom3NotBorrowed':True},'sourcesNotNewlyFetched':'Original2026-11-27 acquisition UTC retained; source reuse, not a fresh HTTP claim.','rawFullHtmlOrPackagingRetained':False,'newModelOrCompletionCredit':0}
    (o/'retained-sources.json').write_bytes(enc(report));print(json.dumps({'retainedFiles':len(sources),'originalBodiesChecked':len(selected),'derivedCrops':len(derivations),'sourceOnly':True}))
if __name__=='__main__':main()
