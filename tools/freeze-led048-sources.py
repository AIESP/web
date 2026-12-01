#!/usr/bin/env python3
"""Freeze exactA093/A093-B/A093-C public source archives; no model/CPU credit.
Caller-supplied checkpoint and CAD review, immutable originalHTTP identity retained.
"""
import argparse,datetime,gzip,hashlib,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
IDS={'A093':'m5stack-unit-rgb-led-strip-a093','A093-B':'m5stack-unit-rgb-led-strip-a093-b','A093-C':'m5stack-unit-rgb-led-strip-a093-c'}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def put(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--checkpoint',type=Path,required=True);ap.add_argument('--cad-review',type=Path,required=True);a=ap.parse_args();manifest=json.load(open(a.checkpoint/'checkpoint-manifest.json'));host=json.load(open(a.checkpoint/'host-source-stage.json'));origin=json.load(open(a.cad_review/'reused-fixed-tree-origin.json'))['originalRequest'];treeBytes=gzip.decompress((a.cad_review/'manufacturer-tree.json.gz').read_bytes());assert hashlib.sha256(treeBytes).hexdigest()==origin['sha256'];tree=json.loads(treeBytes);assert len(tree['tree'])==1002 and not tree['truncated'];rows=[]
 for sku,id in IDS.items():
  out=ROOT/'web/platform/assets'/id;out.mkdir(parents=True,exist_ok=True);sources=[];retained={};archives={}
  def keep(file):retained[file.name]=sha(file)
  for source in manifest['sources']:
   if source['id']=='official-docs'and source['url']!='https://docs.m5stack.com/en/products/sku/'+sku:continue
   source=dict(source);source['skuScope']=sku if source['id']=='official-docs'else'sharedA093familyreference; no exactvariantcoilpose'
   candidates=[r for r in manifest['archives']if r['sourceId']==source['id']and(r.get('sku',sku)==sku)];assert len(candidates)==1,(source['id'],sku);archive=candidates[0];file=a.checkpoint/archive['file'];assert sha(file)==archive['sha256'];name='official-docs-excerpt.json'if source['id']=='official-docs'else Path(archive['file']).name;shutil.copyfile(file,out/name);keep(out/name);sources.append(source)
   if archive['sha256']!=source['sha256']:archives[source['id']]={'file':name,'sha256':archive['sha256'],'originalHttpSha256':source['sha256'],'originalBytes':source['bytes'],'method':archive['method']}
  for row in host['records']:
   if'source'not in row:continue
   source=row['source'];archive=row['archive'];file=a.checkpoint/archive['file'];assert sha(file)==archive['sha256'];shutil.copyfile(file,out/file.name);keep(out/file.name);sources.append(source)
   if archive['sha256']!=source['sha256']:archives[source['id']]={**archive,'file':file.name}
  (out/'manufacturer-tree.json').write_bytes(treeBytes);keep(out/'manufacturer-tree.json');shutil.copyfile(a.cad_review/'reused-fixed-tree-origin.json',out/'manufacturer-tree-origin.json');keep(out/'manufacturer-tree-origin.json');request={**origin,'id':'manufacturer-tree','title':'M5Stack manufacturer completefixed98fmechanical/PCB source tree, reused originalHTTP identity','kind':'repository-tree','archiveName':'manufacturer-tree.json','acquisitionTimestampOriginal':origin['fetchedAt'],'fetchedAt':datetime.datetime.fromisoformat(origin['fetchedAt']).astimezone(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'notes':'ExactoriginalHTTP JSONbytes reused fromprotectedbb97source. UTCnormalizedtoseconds withacquisitionTimestampOriginal preserved; not a newHTTPrequest.'};sources.append(request)
  for name in['hardware-head-observation.json','sdk-discovery.json']:
   shutil.copyfile(a.checkpoint/name,out/name);keep(out/name)
  for name in['exact-variant.json','image-assignment.json']:
   shutil.copyfile(a.checkpoint/sku/name,out/name);keep(out/name)
  variant=json.load(open(out/'exact-variant.json'))['exactVariant'];length,count={'A093':(500,30),'A093-B':(1000,60),'A093-C':(2000,120)}[sku];own=[r['path']for r in tree['tree']if r['path'].startswith('Products/'+sku+'_')or r['path'].startswith('Products/'+sku+'/')];assert not own
  plan={'schemaVersion':'1','id':id,'sku':sku,'stage':'source-only; no model/knowledge/candidate/CPU/guest completion claim','frozenAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'sources':sources,'sourceArchives':archives,'retainedInputs':retained,'exactStorefrontVariant':variant,'knownNominal':{'activeStripLengthMm':length,'LEDCount':count,'boardWidthMm':10,'packageFamily':'5050 RGB','chip':'SK6812','voltage':5},'manufacturerCADSearch':{'commit':'98f478a296bf1cd28f1adf86e13a711c9ebe02fa','treeEntries':1002,'truncated':False,'exactSkuPaths':own,'currentHeadObservationFile':'hardware-head-observation.json','scope':'No exactA093familymechanical/PCBdirectory ininspectedfixedcomplete tree. OtherU003/LED-namedCAD not inherited. No fulltargetCAD foundintheseinspectedprimarysources.'},'photoScope':'Shopify featured_image null/no variantphoto binding. Sharedfamilyunlitfront/endpointphoto usedonlyboundedvisiblegeometry; A093packagecrop30LED0.5m is not B/Cexactcoilshape. No factoryroll/routing/thickness/physicalpin1certification.','powerConflict':{'docs':'5V@2A/m','shop':'±18W/m','status':'Bothsourceclaimsretained, not hostportloadapproval'},'next':'Boundedstraightinspectionmodel withactualpartfocusforlongstrip/UNKNOWN; originalphotoUV/alpha, strictKB/actualThree/foreignnegative/currentCPU. Input/outputbehavior unimplemented; no U003guestinheritance.'};put(out/'source-plan.json',plan);rows.append({'sku':sku,'id':id,'sources':len(sources),'retainedFiles':len(retained),'variantId':variant['id'],'stage':'source-only'})
 put(ROOT/'docs/platform/evidence/led048-source-stage/source-checkpoint.json',{'schemaVersion':'1','items':rows,'primaryCredit':0,'currentBaseCommit':'9110fbb3614594c79d23c9ab2c6dc45d699f2946','scope':'3source-only exactSKU records;Source056twoexistingprotectedready handledseparately, not re-counted. No sharedcatalog/index writes.'});print(json.dumps(rows))
if __name__=='__main__':main()
