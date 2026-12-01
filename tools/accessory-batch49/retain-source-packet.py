#!/usr/bin/env python3
"""Compile selected immutable M135 references from an exact original-source cache.

No fetch, image resampling, receipt rewriting or catalog mutation. Public vendor
HTML/footers, redundant shop images and component manuals remain research-only.
Native Common boards are retained explicitly as rejected-as-target references.
"""
import argparse,hashlib,json,shutil,importlib.util
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--cache',type=Path,required=True);ap.add_argument('--sku',choices=['M135','K012-C-V12','A004-V3','A003-V3','M122'],default='M135');a=ap.parse_args();src=a.cache/a.sku;ids={'M135':'m5stack-module-gnss-m135','K012-C-V12':'m5stack-base-lan-poe-v12-k012c','A004-V3':'m5stack-faces-gamepad-v3-a004','A003-V3':'m5stack-faces-keyboard-v3-a003','M122':'m5stack-module-4in8out-m122'};out=ROOT/'web/platform/assets'/ids[a.sku];out.mkdir(parents=True,exist_ok=True);raw=json.loads((src/'manifest.json').read_text());props=set(json.loads((ROOT/'web/platform/schemas/knowledge.schema.json').read_text())['$defs']['source']['properties']);sources=[];retained=[];sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();keep={'manufacturer-photo','technical-image','schematic-image','dimensional-image','schematic','dimensional-drawing','repository-tree','license','manufacturer-cad-reference'}
for record in raw['sources']:
 s={k:v for k,v in record.items()if k in props};path=src/s['archiveName'];assert sha(path)==s['sha256']and path.stat().st_size==s['bytes']
 if s['kind']in keep and not s['id'].startswith(('shop-photo','aux-photo')) and not(a.sku=='M135'and s['id']in['photo-0','photo-1','photo-8']):
  shutil.copy2(path,out/path.name);retained.append(dict(file=path.name,sourceId=s['id'],sha256=s['sha256']))
 else:s['notes']='Original HTTP entity bytes and full receipt retained in source-recovery journal, not frozen display geometry dependency. Raw vendor HTML/footer, redundant shop photos and component manuals are not served by the model.'
 sources.append(s)
packet=dict(schemaVersion='1',sku=a.sku,sources=sources,retainedInputs=retained,officialTables=raw['tables'],technicalLinks=raw['technicalLinks'],sections=[x for x in raw['sections']if x.get('heading')in['Includes','Learn','Description']],cadInvestigation=json.loads((src/'cad-investigation.json').read_text()),scope='Fresh source-only checkpoint. No restored old model or CPU acceptance. Exact current official sources only; bounded native-CAD investigation.',acquisitionManifestSha256=sha(src/'manifest.json'),firmwareInvestigation=raw['firmwareInvestigation']);
if a.sku=='M135':
 spec=importlib.util.spec_from_file_location('m135_privacy',Path(__file__).with_name('privacy-m135.py'));privacy=importlib.util.module_from_spec(spec);spec.loader.exec_module(privacy);packet=privacy.process(src,out,packet)
p=out/'source-inputs.json';before=sha(p)if p.exists()else None;p.write_text(json.dumps(packet,ensure_ascii=False,indent=2)+'\n');print(a.sku,'source packet',len(packet['sources']),'source records,',len(packet['retainedInputs']),'retained original/safe inputs; previous packet byte-identical:',before==sha(p)if before else'new')
