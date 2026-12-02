#!/usr/bin/env python3
"""Keep V1.2 source identities and explicit V1.1 CAD/optional-OLED negatives separate."""
import argparse,hashlib,json,shutil
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--preflight-root',type=Path,required=True);ap.add_argument('--source-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;s=r/'sources';s.mkdir(parents=True,exist_ok=True);pid='lilygo-t-beam-v1-2';sha=lambda b:hashlib.sha256(b).hexdigest();dump=lambda p,j:p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n');assert sha((a.preflight_root/'freeze.json').read_bytes())=='9420967151b70a8de7116c874d81b8efcf2b32e343778a5021b9fd422d82c17d';p=json.loads((a.preflight_root/'targets'/pid/'source-package.json').read_text());receipts=[]
for q in p['sourceReceipts']:
 if q['status']!='fetched':continue
 b=(a.preflight_root/q['bodyPath']).read_bytes();assert sha(b)==q['sha256']and len(b)==q['bytes'];h=q.get('historicalSourceReceipt');name=h['archiveName']if h else q['archiveName'];assert Path(name).name==name;e={k:q[k]for k in['url','resolvedUrl','sha256','bytes','mediaType','fetchedAt']if k in q};e.update(id=h['id']if h else'beam12-stage27-'+q['sourceId'],archiveName=name,file=name,status='fetched',kind=h.get('kind','manufacturer-document')if h else'manufacturer-document',title=h.get('title',q['sourceId'])if h else q['sourceId'],preflightSourceAlias=q['sourceId'])
 if h:assert h['sha256']==sha(b)and h['bytes']==len(b);e['fetchedAt']=h['fetchedAt'];e['identityScope']='Original historical download instant/hash/bytes preserved, fixed preflight recovery not a new historical acquisition.'
 (s/name).write_bytes(b);receipts.append(e)
for q in p['CADMemberReceipts']:
 b=(a.preflight_root/q['bodyPath']).read_bytes();assert sha(b)==q['sha256']and len(b)==q['bytes'];(s/Path(q['member']).name).write_bytes(b)
platform=a.source_root/'web/platform'
for kind,folder in [('model','assets'),('build-check','assets'),('knowledge','knowledge')]:
 path=platform/folder/(pid+'/'+kind+'.json'if folder=='assets'else pid+'.json')
 if path.is_file():shutil.copy2(path,s/('original-'+kind+'.json'))
 else:assert kind=='build-check';dump(s/'original-build-check-absence.json',{'productId':pid,'originalBuildCheckExists':False,'expectedBeforeForNewBuildCheck':None,'noInventedHistoricalCheckOrRuntimeValidation':True})
product=next(q for q in json.loads((platform/'catalog/products.json').read_text())['items']if q['id']==pid);dump(s/'original-product.json',product);extras=json.loads((r/'extra-source-receipts.json').read_text())if(r/'extra-source-receipts.json').exists()else[]
for q in extras:
 b=(s/q['archiveName']).read_bytes();assert sha(b)==q['sha256']and len(b)==q['bytes'];receipts.append(q)
dump(s/'receipts.json',receipts);dump(r/'source-archive-members.json',p['CADMemberReceipts']);step=(s/'T-Beam-V1X-PCB.stp').read_text(errors='replace');assert "PRODUCT('T22_GPS_V1-1-PCB'"in step;dump(r/'source-revision-and-optional-part-negative.json',{'cadFilenameDoesNotOverrideActualProductName':'T22_GPS_V1-1-PCB','cadNotPromotedToWholeV12Assembly':True,'exactV12PhotoMarker':'TBeam-AXP2101-V1.2 / 20230508 visible in current source front','frontRadioMark923MHzVersusCatalog868915':'No RFfrequency/BOM or fullproduction inference from the923marked visual reference; source frequency identity preserved, only independently qualified mechanical commonalities eligible.','obliquePhoto433470AndOptionalOled':'Different source variant and optional fittedOLED, not default bareV1.2 catalog product. Display remains null; do not add fake live-screen panel.','wikiPinImageActuallyV11':'Not used to transfer V1.1 pad/function census blindly.','nativePcbOutlineAndMountPatternNeedIndependentV12PhotoQualification':True,'actualSourceBuildCheckAbsent':True,'failedFetchesKept':[q for q in p['sourceReceipts']if q['status']!='fetched']});print('V1.2 sources',len(receipts),'actual archives; V1.1CAD, radio variants and optionalOLED explicitly separate; no oldcheck invented')
