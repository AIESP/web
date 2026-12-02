#!/usr/bin/env python3
"""Verify immutable next10 input, preserve identities and acquire source-specific Supreme additions."""
import argparse,datetime,hashlib,json,shutil,urllib.request,urllib.error,zipfile
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--preflight-root',type=Path,required=True);ap.add_argument('--source-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;src=r/'sources';src.mkdir(parents=True,exist_ok=True);sha=lambda b:hashlib.sha256(b).hexdigest();write=lambda p,d:p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n');package=a.preflight_root/'targets/lilygo-t-beam-supreme/source-package.json';p=json.loads(package.read_text());assert sha((a.preflight_root/'freeze.json').read_bytes())=='9420967151b70a8de7116c874d81b8efcf2b32e343778a5021b9fd422d82c17d';freeze=json.loads((a.preflight_root/'freeze.json').read_text());pid=p['id'];old=json.loads((a.source_root/'web/platform/knowledge'/f'{pid}.json').read_text());oldby={q['id']:q for q in old['sources']};receipts=[];fail=[]
for q in p['sourceReceipts']:
 if q['status']!='fetched':fail.append(q);continue
 data=(a.preflight_root/q['bodyPath']).read_bytes();assert sha(data)==q['sha256']and len(data)==q['bytes'];sid=q['sourceId'];historic=q.get('historicalSourceReceipt');entry={k:q[k]for k in['url','resolvedUrl','sha256','bytes','mediaType','fetchedAt']if k in q}
 if historic:
  assert historic['sha256']==q['sha256']and historic['bytes']==q['bytes'];name=historic.get('archiveName',q['archiveName']);entry.update(id=sid,kind=historic['kind'],fetchedAt=historic['fetchedAt'],title=historic.get('title',sid));entry['identityScope']='Historical original record restored from byte-identical independently fetched preflight; no new fetch time substituted.'
 else:
  name=q['archiveName'];entry.update(id='supreme-stage24-'+sid,kind='manufacturer-cad'if sid=='document-linked-cad-0'else'manufacturer-document',title=sid)
 assert Path(name).name==name;dest=src/name;dest.write_bytes(data);entry.update(status='fetched',file=name,archiveName=name);receipts.append(entry)
for source,name in [('model','model'),('knowledge','knowledge'),('build-check','build-check')]:
 path=a.source_root/('web/platform/knowledge/'+pid+'.json'if source=='knowledge'else'web/platform/assets/'+pid+'/'+source+'.json');shutil.copy2(path,src/f'original-{name}.json')
catalog=json.loads((a.source_root/'web/platform/catalog/products.json').read_text());write(src/'original-product.json',next(q for q in catalog['items']if q['id']==pid));write(r/'source-preflight-binding.json',{'preflightFreeze':freeze,'packageSha256':sha(package.read_bytes()),'preflightReadOnly':True,'historicalIdentitiesReusedWithoutChangingOriginalAcquisitionInstants':True});previous={q['id']:q for q in json.loads((src/'receipts.json').read_text())}if(src/'receipts.json').exists()else{}
def fetch(sid,url,name,kind='manufacturer-document'):
 if sid in previous:
  q=previous[sid];data=(src/q['file']).read_bytes();assert sha(data)==q['sha256']and len(data)==q['bytes'];receipts.append(q);print('RETAINED',sid,flush=True);return
 request=urllib.request.Request(url,headers={'User-Agent':'AIESP-source-evidence/1.0'})
 try:
  with urllib.request.urlopen(request,timeout=45)as response:data=response.read();resolved=response.url;media=response.headers.get_content_type()
  instant=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z');(src/name).write_bytes(data);q={'id':sid,'title':sid,'kind':kind,'url':url,'resolvedUrl':resolved,'status':'fetched','fetchedAt':instant,'sha256':sha(data),'bytes':len(data),'mediaType':media,'file':name,'archiveName':name};receipts.append(q);print('FETCHED',sid,len(data),q['sha256'],flush=True)
 except Exception as e:fail.append({'id':sid,'url':url,'attemptedAt':datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z'),'status':'failed','error':str(e)});print('FAILED',sid,str(e),flush=True)
rev='5f537f1783933eae79723478c80b69d8c1530b99';base='https://raw.githubusercontent.com/Xinyuan-LilyGO/LilyGo-LoRa-Series/'+rev+'/'
for name in ['T-Beam-S3-Core.pdf','T-Beam-S3-Supreme-V3.0.pdf','T-Beam-S3-Supreme-V3.1.pdf']:fetch('supreme-stage24-'+name.removesuffix('.pdf').lower(),base+'schematic/T-Beam-S3-Supreme/'+name,name)
fetch('supreme-stage24-bracket-native','https://raw.githubusercontent.com/Xinyuan-LilyGO/LilyGo-LoRa-Series/83dd32ad95fe6a19c67065f4d33bbb72004d3360/dimensions/T-Beam-Supreme-Bracket.zip','T-Beam-Supreme-Bracket.zip','manufacturer-cad')
fetch('supreme-stage24-bracket-commit','https://api.github.com/repos/Xinyuan-LilyGO/LilyGo-LoRa-Series/commits/83dd32ad95fe6a19c67065f4d33bbb72004d3360','manufacturer-bracket-commit.json')
fetch('supreme-stage24-lotes-m2-drawing','https://datasheet.lcsc.com/datasheet/pdf/3d829983dfb56b8e57195a1e083d9b49.pdf?productCode=C841663','LOTES-APCI0161-P001A.pdf')
fetch('supreme-stage24-rokland-case-assembly','https://rokland.com/support/manuals/cases/T-Beam%20Supreme%20Case%20Assembly%20Guide.pdf','Rokland-T-Beam-Supreme-Case-Assembly-Guide.pdf','independent-assembly-photo-guide')
# Restore two pre-existing functional source bodies under their genuine old archive names/identities.
restore_file=r/'historical-functional-source-restoration.json';restored=json.loads(restore_file.read_text())if restore_file.exists()else[];restoredby={q['sourceId']:q for q in restored}
for sid in['lora-utilities','lora-boards']:
 oldrow=oldby[sid];name=oldrow['archiveName'];assert Path(name).name==name;dest=src/name
 if dest.exists():data=dest.read_bytes()
 else:
  with urllib.request.urlopen(urllib.request.Request(oldrow['url'],headers={'User-Agent':'AIESP-source-evidence/1.0'}),timeout=45)as response:data=response.read();resolved=response.url
  assert sha(data)==oldrow['sha256']and len(data)==oldrow['bytes'];dest.write_bytes(data);restoredby[sid]={'sourceId':sid,'archiveName':name,'sha256':sha(data),'bytes':len(data),'originalReceipt':oldrow,'restoredAt':datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z'),'restoredUrl':resolved,'originalAcquisitionIdentityUnchanged':True,'notANewKnowledgeSourceId':True}
 assert sha(data)==oldrow['sha256']and len(data)==oldrow['bytes'];entry={**oldrow,'file':name};receipts.append(entry)
write(restore_file,list(restoredby.values()))
write(src/'receipts.json',sorted(receipts,key=lambda q:q['id']));write(r/'source-fetch-negative.json',fail);members=[]
for name in ['T-Beam-Supreme-Bracket.zip','T-Beam-S3-Supreme-M2-footprint.zip']:
 file=src/name
 if not file.exists():continue
 with zipfile.ZipFile(file)as z:
  for q in z.infolist():
   if q.is_dir():continue
   path=Path(q.filename);assert not path.is_absolute()and'..'not in path.parts;data=z.read(q);dest=src/'extracted'/name.removesuffix('.zip')/path;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(data);members.append({'container':name,'containerSha256':sha(file.read_bytes()),'containerBytes':file.stat().st_size,'member':q.filename,'file':str(dest.relative_to(src)),'sha256':sha(data),'bytes':len(data),'additionalFetch':False})
write(r/'source-archive-members.json',members);print('SOURCES',len(receipts),'members',len(members),flush=True)
