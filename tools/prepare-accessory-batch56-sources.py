#!/usr/bin/env python3
"""Freeze exact-SKU tail056 input evidence only; no model/registration claim.
Website product articles and source licensing are separate public derivatives;
original URL/time/byte/SHA receipts remain unchanged. Failed attempts retained.
"""
from pathlib import Path
import json,hashlib,re,shutil,datetime
ROOT=Path(__file__).resolve().parents[1]
SKUS={'K026-B':'m5stack-base26-proto-k026b','M130':'m5stack-module-rs232f-m130'}
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def put(p,x):p.parent.mkdir(exist_ok=True,parents=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def main():
 for sku,id in SKUS.items():
  src=ROOT/'research/batch56-inputs'/id;out=ROOT/'web/platform/assets'/id;out.mkdir(parents=True,exist_ok=True);sources=[];archives={};inputs={};failed=[]
  for f in sorted(src.glob('*.receipt.json')):
   s=json.load(open(f))
   if s['status']!='fetched':failed.append(s);continue
   original=src/s['archiveName'];assert original.exists()and sha(original)==s['sha256']and original.stat().st_size==s['bytes'];sources.append(s)
   if original.suffix=='.html':
    assert s['id']=='official-docs';a=json.load(open(src/'article.json'));name='official-docs-excerpt.json';put(out/name,{'originalAcquisition':s,'article':{k:v for k,v in a.items()if k!='sourceReceipt'},'scope':'Product article text/table/links/images only; unrelated site footer/navigation omitted. Separate derivative SHA, original HTTP receipt unchanged.'});archives[s['id']]={'file':name,'sha256':sha(out/name),'originalHttpSha256':s['sha256'],'originalBytes':s['bytes'],'method':'Verbatim parsed product-article excerpt, no source facts replaced'}
   elif original.name.startswith('LICENSE'):
    b=original.read_text();b='\n'.join(line.rstrip(' \t\r')for line in b.splitlines())+'\n';b=re.sub(r'\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b','[public-contact-omitted]',b,flags=re.I);(out/original.name).write_text(b);name=original.name
    if sha(out/name)!=s['sha256']:archives[s['id']]={'file':name,'sha256':sha(out/name),'originalHttpSha256':s['sha256'],'originalBytes':s['bytes'],'method':'Public license derivative canonical whitespace/public contact removal, original acquisition retained'}
   else:name=original.name;shutil.copyfile(original,out/name)
   inputs[name]=sha(out/name)
  for f in src.glob('failure-log-*.json'):failed+=json.load(open(f))
  product=json.load(open(src/'shop-product.json'))['product'];variants=[v['id']for v in product['variants']if v.get('sku')==sku];assert variants
  assessment={'K026-B':{'manufacturerCad':'No exact K026-B path in complete current1002entry tree. OlderK026Base26_Main.stl/.stp are related candidates only, not a v1.1full assembly.','sourceCadMeasuredMm':[54,54,27],'sourceCadSingleComponent':True,'mainCaseGeometry':'Original source is floor+four corner pillars, side panels absent. Own documentation disassembled photograph confirms four removable panels must be modeled separately. Do not pretend Main.stl is a whole enclosure.','dimensionalScope':'Official prose case26mm excluding bus header; table54x54x28. CADrim26/pegs27 and ownsidephoto shows longer complete pin projection. Fullassembly envelope requires separate bounded photo measurement; never squash CAD/header to28.','functionalIncludedGapsToResolve':['RS485-to-TTL daughterboard is an included functional optional-solder resource, not an already installed MCU/hub','two looseHY2.0-4P sockets','HT3.96-4P mating terminal','20P2.54header overall5.32mm'],'stockAssembly':'SourcePCB has orange fixed HT3.96header. CustomGrove sockets are optional/unpopulated; no default I2C/UART assignment or installed Grove geometry without evidence.','ownDocPhotographs':'linked-8frontPCB/linked-9side/linked-10disassembled panels/linked-11DINrailclip are successfully fetched official alternatives to failed storefront photos. New source IDs/receipts distinct; no silent photo-7replacement.'},'M130':{'manufacturerCad':'Exact M130 absent from complete current1002entry pinned tree; no suitable full target engineering CAD.','independentSharedDrawing':'Own official document links M130-M131-232moudle.pdf; source dims54x63.23x19.7,R5,44mount pitch,25/36port landmarks. Shared dimension sheet does not justify copying maleM131gender/pinmap.','actualTarget':'M130femaleDB9 confirmed by own source photos;9hollow female contacts, passthrough/cross switch plus separate UART selectors.','sourcePower':'TD301D232H+F0505S-2WR3;DC5521input9–24centerpositive,4P terminal roles/ISOreturn and GPIO routes need schematic/printed-label cross-check. No accidental Grove/Qwiic compatibility.','includedFunctionalMate':'HT3.96-4P plug included; photograph7shows installed state and photo2separate. Either model a source-supported mate with separate body/full-envelope scope or explicitly firstpartial; never drop asconsumable.','documentConflict':'Rawtable63x54x19.7 versus drawing63.23longaxis; canonical plane should follow actual frontphotoDB9−Y. Schematic Mbus numbering/names differs from current table/tool; preserve raw and do not certify localpin1.'}}[sku]
  put(out/'source-plan.json',{'schemaVersion':'1','sku':sku,'id':id,'stage':'source-evidence-only; no finished model or candidate entry','frozenAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'storefrontExactSkuVariantIds':variants,'sources':sources,'sourceArchives':archives,'retainedInputs':inputs,'failedAcquisitions':failed,'assessment':assessment,'simulationSupport':'unavailable','next':'Source-reviewed prepare/rebuild geometry plan, knowledge, actualThree/negative port instances, source support, offline reproduction and CPU states still required before completion.'})
  print(json.dumps({'sku':sku,'retainedInputs':len(inputs),'sourceReferences':len(sources),'failedAttempts':len(failed),'stage':'source-only'}),flush=True)
if __name__=='__main__':main()
