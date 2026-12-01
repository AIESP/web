#!/usr/bin/env python3
"""Reproduce the LILYGO source-bound port/model inventory; never infer calibration."""
import argparse, collections, gzip, hashlib, importlib.util, json, math, struct, subprocess
from pathlib import Path

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--source-root',type=Path,required=True); ap.add_argument('--output',type=Path,required=True); args=ap.parse_args()
    here=Path(__file__).resolve().parents[1]; out=args.output; out.mkdir(parents=True,exist_ok=True)
    targets=json.loads((here/'docs/platform/evidence/ports-lilygo-20261201/targets.json').read_text())
    spec=importlib.util.spec_from_file_location('todo',here/'tools/report-connector-calibration-todo.py'); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    source_revision=subprocess.check_output(['git','-C',str(args.source_root),'rev-parse','HEAD'],text=True).strip();original=mod.inventory(args.source_root,source_revision,'https://github.com/AIESP/web'); indexed={x['id']:x for x in original['subjects']}; rows=[]
    for target in targets:
        item=indexed[target['id']]; path=args.source_root/item['model']['path']; model=json.loads(path.read_text()); root=path.parent
        assets={}
        for name,expected in model.get('artifacts',{}).items():
            p=root/name; actual=sha(p) if p.is_file() else None
            assets[name]={'status':'matches' if actual==expected else 'missing' if actual is None else 'mismatch','expectedSha256':expected,'actualSha256':actual}
        binary=root/model['binary']; raw=binary.read_bytes(); raw=gzip.decompress(raw) if model.get('binaryCompression')=='gzip' else raw
        count=len(raw)//4; finite=all(math.isfinite(x[0]) for x in struct.iter_unpack('<f',raw))
        part_names={p['name'] for p in model['parts']}|{p['id'] for p in model.get('derivedParts',[]) if 'id' in p}
        for port in item['ports']:
            port.update(graphPortId=port['declaredId'],modelAnchorId=None,carrierRigidBody=None,positionMm=None,outwardNormal=None,physicalIdentityStatus='not-independently-confirmed')
            for ref in port['records']:
                if ref['kind']=='source-model-record':
                    v=model
                    for tok in ref['pointer'].split('/')[1:]: v=v[int(tok)] if isinstance(v,list) else v[tok]
                    port.update(modelAnchorId=v.get('id'),positionMm=v.get('geometry',{}).get('centerMm'),rotation=v.get('geometry',{}).get('rotation'),sourceIds=v.get('sourceIds',[]))
            port['confidence']={k:'unverified' for k in ('mechanical','electrical','protocol','runtime')}
        screen=model.get('presentation',{}).get('screen'); note=(screen or {}).get('notes','')
        display_status='not-declared' if screen is None else 'separate-debug-panel' if any(s in note.lower() for s in ['separate','until cad','not been calibrated']) else 'source-aligned-needs-depth-and-edges-review'
        row={**item,'sourceModel':{'provenanceKind':model.get('provenance',{}).get('kind'),'sourceRecords':model.get('provenance',{}).get('sources',[]),'partIds':sorted(part_names),'finiteFloat32':finite,'float32Count':count,'assetBindings':assets},'geometryStatus':'present-finite' if finite else 'invalid','modelCorrectness':'not-independently-verified','missingModel':False,'missingParts':'not-fully-assessed','screenAssembly':{'status':display_status,'screen':screen,'coverGlass':'not-independently-confirmed','shellAperture':'not-independently-confirmed','depthDifferenceMm':None,'edgeCoverageMm':None,'frontSideObliqueEvidence':'pending'},'queueStatus':'needs-manufacturer-physical-inventory-and-calibration'}
        rows.append(row)
    result={'schemaVersion':1,'sourceRepository':'https://github.com/AIESP/web','sourceRevision':source_revision,'inputCatalogBindings':{name:original['inputs']['web/platform/catalog/'+name]for name in ['products.json','accessories.json','accessory-connections.json']},'scope':'127 exact targets; declarations and hash checks are not physical-port denominator or calibration proof','summary':{'targets':len(rows),'provenanceKinds':dict(collections.Counter(x['sourceModel']['provenanceKind'] for x in rows)),'modelsMissing':sum(x['missingModel'] for x in rows),'modelsFinite':sum(x['sourceModel']['finiteFloat32'] for x in rows),'candidatePorts':sum(len(x['ports']) for x in rows),'screenAssembly':dict(collections.Counter(x['screenAssembly']['status'] for x in rows)),'assetBindingFailures':sum(v['status']!='matches' for x in rows for v in x['sourceModel']['assetBindings'].values())},'subjects':rows}
    (out/'inventory.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n'); print(json.dumps(result['summary'],ensure_ascii=False))
if __name__=='__main__': main()
