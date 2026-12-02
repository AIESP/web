#!/usr/bin/env python3
"""Read-only scope/source/catalog checks for the C5 estimated case candidate."""
import argparse,copy,gzip,hashlib,json
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();e=a.evidence;cp=json.loads((e/'catalog-change-plan.json').read_text());catalogPath=a.source_root/'web/platform/catalog/products.json';catalog=json.loads(catalogPath.read_text());rows=[]
 for r in cp['products']:
  original=copy.deepcopy(next(p for p in catalog['items']if p['id']==r['id']));before=copy.deepcopy(original);before['model']=r['beforeModel'];before['interfaces']=cp['reviewProductInterfaces'][r['id']];before['sources']=cp['reviewProductSources'][r['id']];after=copy.deepcopy(before);after['model']=r['afterModel'];expected=copy.deepcopy(before);expected['model']['provenance']='official-cad-internal+photo-estimated-case';assert after==expected;assert after['controls']==original['controls'];rows.append({'id':r['id'],'onlyNewCatalogLeaf':'model.provenance','previousFrozenInterfaceAndSourceChainRetained':True,'controlsAndElectricalMetadataUnchanged':True,'existingControls':original['controls']})
 before=copy.deepcopy(catalog);after=copy.deepcopy(catalog)
 for r in cp['products']:
  ix=next(i for i,p in enumerate(catalog['items'])if p['id']==r['id']);before['items'][ix]['model']=r['beforeModel'];before['items'][ix]['interfaces']=cp['reviewProductInterfaces'][r['id']];before['items'][ix]['sources']=cp['reviewProductSources'][r['id']];after['items'][ix]=copy.deepcopy(before['items'][ix]);after['items'][ix]['model']=r['afterModel']
 schemaPath=a.source_root/'web/platform/schemas/catalog.schema.json';v=Draft202012Validator(json.loads(schemaPath.read_text()),format_checker=FormatChecker());errors=lambda j:sorted((list(x.absolute_path),x.message)for x in v.iter_errors(j));be=errors(before);ae=errors(after);assert be==ae and not ae,(be,ae)
 assets=json.loads((e/'asset-change-plan.json').read_text());assetRows=[]
 for f in assets['files']:
  p=e/f['payload'];assert sha(p)==f['outputSha256']and p.stat().st_size==f['bytes'];assetRows.append({'path':f['path'],'sha256':sha(p),'bytes':p.stat().st_size,'inputSha256':f['inputSha256']})
 for r in json.loads((e/'source-checks.json').read_text())['models']:
  d=e/'payload/web/platform/assets'/r['id'];m=json.loads((d/'model.json').read_text());old=json.loads((e/'before'/(r['id']+'.json')).read_text());plan=json.loads((d/'model-plan.json').read_text());assert sha(d/'model-plan.json')==m['artifacts']['model-plan.json'];assert m['provenance']['sources'][:len(old['provenance']['sources'])]==old['provenance']['sources'];assert plan['sources']==m['provenance']['sources'];assert m['connectorAnchors']==old['connectorAnchors'];assert m['presentation']['screen']==old['presentation']['screen'];assert m['artifacts'][m['binary']]==old['artifacts'][old['binary']];assert len(r['proof']['nativeMaterialCorrections'])==16
  for s in r['newActualManufacturerCaptures']:
   p=d/s['file'];b=gzip.decompress(p.read_bytes())if p.suffix=='.gz'else p.read_bytes();assert len(b)==s['bytes']and hashlib.sha256(b).hexdigest()==s['sha256'];assert s['fetchedAt'].endswith('Z')and s['status']==200
  ids={s['id']for s in plan['sources']}
  assert all(set(p['sourceIds'])<=ids for p in m['derivedParts']);assert all(p['role']=='shell'for p in m['derivedParts']if p['id']in r['proof']['newShellPartIds']);assert all(p.get('role')and p['role']!='shell'for p in m['parts']);assert all(p['role']!='shell'for p in m['derivedParts']if p['id']in r['proof']['newNonShellPartIds'])
 write(e/'catalog-preservation-checks.json',{'actualReadOnlyCatalogSha256':sha(catalogPath),'actualSchemaSha256':sha(schemaPath),'previousChainStagedPrivatelyForBothSides':True,'beforeStrictErrors':be,'afterStrictErrors':ae,'products':rows,'assets':assetRows,'sourceOriginalBytesTimesAndPrefixExact':True,'allDerivedPartSourceIdsResolve':True,'allNativeRolesExplicitAndNoNativeShellTintTargets':True,'centralWrites':False});print(json.dumps({'strictCatalogBefore':len(be),'after':len(ae),'assets':len(assetRows),'products':len(rows)}))
if __name__=='__main__':main()
