#!/usr/bin/env python3
"""OriginalT-Deck only; no Plus/Pro/GNSS/case identity transferred from overview prose."""
import argparse,hashlib,json,shutil
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--preflight-root',type=Path,required=True);ap.add_argument('--source-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;s=r/'sources';s.mkdir(parents=True,exist_ok=True);sha=lambda b:hashlib.sha256(b).hexdigest();dump=lambda p,j:p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n');pid='lilygo-t-deck';assert sha((a.preflight_root/'freeze.json').read_bytes())=='9420967151b70a8de7116c874d81b8efcf2b32e343778a5021b9fd422d82c17d';package=json.loads((a.preflight_root/'targets'/pid/'source-package.json').read_text());receipts=[]
for q in package['sourceReceipts']:
 if q['status']!='fetched':continue
 body=(a.preflight_root/q['bodyPath']).read_bytes();assert sha(body)==q['sha256']and len(body)==q['bytes'];old=q.get('historicalSourceReceipt');name=old['archiveName']if old else q['archiveName'];assert Path(name).name==name;entry={k:q[k]for k in['url','resolvedUrl','sha256','bytes','mediaType','fetchedAt']if k in q};entry.update(id=old['id']if old else'deck-stage28-'+q['sourceId'],title=old.get('title',q['sourceId'])if old else q['sourceId'],kind=old.get('kind','manufacturer-document')if old else'manufacturer-document',status='fetched',archiveName=name,file=name,preflightSourceAlias=q['sourceId'])
 if old:assert old['sha256']==sha(body)and old['bytes']==len(body);entry['fetchedAt']=old['fetchedAt'];entry['identityScope']='Historical archive identity preserved; fixedpreflight recovery is not a new originalacquisition.'
 (s/name).write_bytes(body);receipts.append(entry)
platform=a.source_root/'web/platform'
for kind,folder in[('model','assets'),('build-check','assets'),('knowledge','knowledge')]:
 p=platform/folder/(pid+'/'+kind+'.json'if folder=='assets'else pid+'.json')
 if p.is_file():shutil.copy2(p,s/('original-'+kind+'.json'))
 else:assert kind=='build-check';dump(s/'original-build-check-absence.json',{'productId':pid,'originalBuildCheckExists':False,'expectedBeforeForNewCheck':None,'noHistoricalCheckOrRuntimeValidationInvented':True})
m=json.loads((s/'original-model.json').read_text());product=next(p for p in json.loads((platform/'catalog/products.json').read_text())['items']if p['id']==pid);assert sha((s/'original-model.json').read_bytes())==package['baseline']['currentModelSha256'];dump(s/'original-product.json',product)
# The baseline reference photographs are explicit sameSKU manufacturer inputs,
# not a promise that old projected surfaces or nativepart assignments are correct.
for q in m['provenance']['sources']:
 if q['id']in{p['id']for p in receipts}:continue
 source=platform/'assets'/pid/q['file'];body=source.read_bytes();assert sha(body)==q['sha256']and len(body)==q['bytes'];(s/q['file']).write_bytes(body);e={k:v for k,v in q.items()if k not in['evidencePath']};e.update(status='fetched',archiveName=q['file'],file=q['file']);receipts.append(e)
extras=json.loads((r/'extra-source-receipts.json').read_text())if(r/'extra-source-receipts.json').exists()else[]
extras+=json.loads((r/'vendor-reference-receipts.json').read_text())if(r/'vendor-reference-receipts.json').exists()else[]
for q in extras:
 assert q['id']not in{p['id']for p in receipts};body=(s/q['file']).read_bytes();assert sha(body)==q['sha256']and len(body)==q['bytes'];receipts.append(q)
dump(s/'receipts.json',receipts);groups={}
for q in receipts:groups.setdefault(q['sha256'],[]).append({'sourceId':q['id'],'archiveName':q['archiveName'],'fetchedAt':q['fetchedAt'],'url':q['url']})
dump(r/'source-body-identities.json',{'sourceReceiptRecords':len(receipts),'distinctOriginalBodySha256Count':len(groups),'bodyGroups':[{'sha256':key,'records':value}for key,value in groups.items()],'originalHistoricAndPreflightReceiptInstantsKeptDistinct':True,'thisSourcePreparationPerformedNoHttp':True,'duplicateContentNotCountedAsAdditionalDistinctCADOrPhoto':True});dump(r/'source-revision-scope-negative.json',{'targetId':pid,'targetSku':product['sku'],'targetHardwareRevision':product['hardwareRevision'],'wholeFamilyOverviewNotTargetEvidence':'CurrentWiki original overview containsMIA-M10Q/2000mAh/nontouch text, but originalpinimage/fixedrepo are separateexactoriginalboard source. No Plus/Pro/V2 case/GNSS/battery or false nontouch assertion transferred.','nativeSourceStepMayBeMechanicalEnvelopeOnly':True,'baselineProjectedKeyboardAndTrackballPhotosNotPhysicalKeycapProof':True,'allNativePartsSourceFrameAndVisiblePortMouthsNeedInspection':True,'sourcePreparationNotCompletedRepair':True,'failedFetchesPreserved':[q for q in package['sourceReceipts']if q['status']!='fetched']});print('OriginalDeck',len(receipts),'source receipts/',len(groups),'distinct bodyhashes; independent28work, no modelrepair count yet')
