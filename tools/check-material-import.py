#!/usr/bin/env python3
"""Compare an explicit legacy checkout with a fresh material workspace.

Read-only apart from --out. No old Git objects are fetched or imported. Core
migration overlays require retained originalSha256. Intentional material updates
retain a complete migrationSource receipt; later additions are identified.
"""
import argparse, hashlib, importlib.util, json, re, subprocess
from pathlib import Path

def sha(data): return hashlib.sha256(data).hexdigest()

def audit_mapping(original, layout, entries):
    covered=set(); mapped=set(); overlays=[]; new_core=[]; material_overlays=[]; new_material=[]
    receipt=lambda entry:{key:entry[key]for key in ('sha256','bytes','mode')}
    for entry in layout['coreFiles']:
        name=entry['path']
        if name in mapped:raise ValueError('Duplicated import mapping: '+name)
        mapped.add(name)
        if name not in original:
            if not entry.get('addedAfterImport'):raise ValueError('Unexplained new core receipt: '+name)
            new_core.append(name);continue
        before=original[name]
        if entry.get('addedAfterImport') or entry.get('originalSha256',entry['sha256'])!=before['sha256']:
            raise ValueError('Original core provenance differs: '+name)
        if receipt(entry)!=receipt(before):
            overlays.append({'path':name,'originalSha256':before['sha256'],'currentSha256':entry['sha256']})
        covered.add(name)
    current_paths=set()
    for entry,_ in entries:
        name=entry['path'];before=original.get(name)
        if name in current_paths or name in mapped:raise ValueError('Duplicated import mapping: '+name)
        current_paths.add(name)
        if before is None:
            if not entry.get('addedAfterImport') or 'migrationSource' in entry or not entry.get('updateProvenance'):
                raise ValueError('Unexplained new material receipt: '+name)
            new_material.append({'path':name,'current':receipt(entry),'provenance':entry['updateProvenance']})
            continue
        imported=entry.get('migrationSource',receipt(entry))
        if entry.get('addedAfterImport') or imported!=receipt(before):
            raise ValueError('Original material provenance differs: '+name)
        if receipt(entry)!=receipt(before):
            if not entry.get('updateProvenance'):raise ValueError('Material overlay needs provenance: '+name)
            material_overlays.append({'path':name,'original':receipt(before),'current':receipt(entry),
                                      'provenance':entry['updateProvenance']})
        covered.add(name)
    if covered!=set(original):raise ValueError('Legacy paths missing from import mapping')
    return overlays,new_core,material_overlays,new_material

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-root',type=Path,required=True)
    parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[1])
    parser.add_argument('--out',type=Path)
    args=parser.parse_args(); root=args.root.resolve(); source=args.source_root.resolve()
    spec=importlib.util.spec_from_file_location('materials',root/'tools/material-workspace.py')
    materials=importlib.util.module_from_spec(spec); spec.loader.exec_module(materials)
    revision,records=materials.tracked_snapshot(source)
    original={row['path']:row for row in records}
    layout,entries=materials.load_workspace(root,'full')
    if revision!=layout['sourceCommit']: raise ValueError('Legacy checkout does not match the recorded source snapshot')
    overlays,new_core,material_overlays,new_material=audit_mapping(original,layout,entries)
    verification=materials.verify(root,'full')
    roots=subprocess.check_output(['git','-C',str(root),'rev-list','--max-parents=0','HEAD'],text=True).split()
    old_object=subprocess.run(['git','-C',str(root),'cat-file','-e',revision+'^{commit}'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    if old_object.returncode==0: raise ValueError('Legacy commit object unexpectedly exists in new Git database')
    history=layout.get('historyPolicy',{'mode':'fresh-snapshot'})
    if history['mode']=='upstream-fork':
        base,tip=history['upstreamBaseCommit'],history['upstreamTipAtMigration']
        if not all(re.fullmatch(r'[a-f0-9]{40}',ref)for ref in (base,tip)):raise ValueError('Invalid pinned upstream revision')
        def commits(where,ref):return set(subprocess.check_output(['git','-C',str(where),'rev-list',ref],text=True).split())
        official=commits(root,tip);current=commits(root,'HEAD')
        if base not in official or base not in current:raise ValueError('The real upstream baseline is not retained')
        legacy_specific=commits(source,revision)-official
        if current&legacy_specific:raise ValueError('Old fork-specific commit history was imported')
        official_roots=subprocess.check_output(['git','-C',str(root),'rev-list','--max-parents=0',tip],text=True).split()
        if set(roots)!=set(official_roots):raise ValueError('Fork must retain the official upstream roots')
    elif history['mode']!='fresh-snapshot':raise ValueError('Unknown Git history policy')
    canonical=json.dumps(sorted(records,key=lambda row:row['path']),ensure_ascii=False,separators=(',',':')).encode()
    result={'schemaVersion':1,'legacyRepository':layout.get('legacySource',{}).get('repository'),
            'legacyRevision':revision,'legacyRevisionScope':'Local source snapshot; old remote availability is not asserted.',
            'sourceFiles':len(records),'sourceBytes':sum(row['bytes']for row in records),
            'sourceManifestSha256':sha(canonical),'allLegacyPathsMappedExactlyOnce':True,
            'materialBytesAndModesUnchanged':not material_overlays and not new_material,
            'originalMaterialIdentitiesVerified':True,'materialOverlays':material_overlays,
            'addedMaterialFiles':new_material,'materialFiles':len(entries),'coreOverlays':overlays,
            'addedCoreFiles':new_core,'freshGitRoots':roots,'gitHistoryPolicy':history,'legacyCommitObjectPresent':False,
            'workspaceVerification':verification}
    if args.out:
        args.out.parent.mkdir(parents=True,exist_ok=True)
        args.out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'sourceFiles':result['sourceFiles'],'materialFiles':len(entries),
                      'coreOverlays':len(overlays),'materialOverlays':len(material_overlays),
                      'addedMaterialFiles':len(new_material),'materialBytesAndModesUnchanged':result['materialBytesAndModesUnchanged'],
                      'allLegacyPathsMappedExactlyOnce':True,
                      'legacyCommitObjectPresent':False,'sourceManifestSha256':result['sourceManifestSha256']}))

if __name__=='__main__': main()
