#!/usr/bin/env python3
"""Context-recovered bounded source/reference CAD audit; requires new originals."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--entries',type=Path,required=True);ap.add_argument('--write',type=Path,required=True);a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
spec=importlib.util.spec_from_file_location('native_reader',ROOT/'tools/onboard-lane-01.py');reader=importlib.util.module_from_spec(spec);spec.loader.exec_module(reader);models=[]
for entry in json.loads(a.entries.read_text()):
    folder=ROOT/'web/platform/assets'/entry['id'];meta=json.loads((folder/'model.json').read_text());plan=json.loads((folder/'model-plan.json').read_text());tree=json.loads((folder/'hardware-tree.json').read_text())
    assert tree['sha']=='18de3bb3087ea617c38642ba3eedd10dc9f17cbf';assert tree['truncated'] is False and len(tree['tree'])==996
    models.append(dict(id=entry['id'],sku=entry['sku'],modelSha256=sha(folder/'model.json'),frozenTreeSha256=sha(folder/'hardware-tree.json'),revision=tree['sha'],entries=len(tree['tree']),truncated=False,wholeSkuNativeGeometryUsed=False,investigation='ExactSKU docs/links, complete pinned official tree and linked footprint candidates; bounded investigation must be repeated against reacquired source originals. No unrelatedUnit substituted.',displayGeometry='Explicit retained source dimensions/photos and estimated parametricgeometry; not wholeSKU manufacturer nativefidelity.',referenceCad=[]))
    assert not any(p['kind'] in ['step-components','stl-component'] for p in plan['geometry'])
    if entry['sku']!='M128':continue
    expected={'nc5mah.stp':('D-NC5MAH',4816),'nc5fah.stp':('D-NC5FAH',5438),'nc3mah.stp':('SOLID',123263),'nc3fah.stp':('D-NC3FAH1',4014)}
    sources={s['archiveName']:s for s in meta['provenance']['sources'] if s.get('archiveName')}
    for filename,(name,triangles) in expected.items():
        path=folder/filename;source=sources[filename];assert sha(path)==source['sha256'] and path.stat().st_size==source['bytes'];meshes=reader.load_parts(path);styles=reader.read_step_styles(path);assert len(meshes)==len(styles)==1;assert styles[0]['stepTopology']=='solid' and styles[0]['sourceName']==name
        # Deterministic historical triangulation count is a comparison diagnostic,
        # not authority to discard a valid new source or hide a loader change.
        assert len(meshes[0].faces)==triangles,'Historical native reference triangulation changed; inspect rather than relabel old evidence'
        models[-1]['referenceCad'].append(dict(file=filename,sourceId=source['id'],url=source['url'],resolvedUrl=source.get('resolvedUrl'),fetchedAt=source['fetchedAt'],sha256=sha(path),bytes=path.stat().st_size,solidCount=1,openShellCount=0,standaloneSurfaceCount=0,sourceName=name,nativeStyle=styles[0],tessellation=dict(vertices=len(meshes[0].vertices),triangles=len(meshes[0].faces),boundsMm=meshes[0].bounds.tolist(),watertight=bool(meshes[0].is_watertight)),disposition='Retained full reference only; not instantiated as production geometry.',rejectionReason='Default exactSKU photoZWEE vs schematicNeutrikBOM/PUSH/face, physicalequivalenceunverified.' if filename.startswith('nc5') else 'Supplied3pin supplier/sizeunverified; NC3FAH download internallyFAH1, no successorvariant/mating assumption.'))
    models[-1]['configurationBoundary']='Default5pin upperDC vs dimensionaldrawing3pin lowerDC kept separate; supplied3pin detachedestimatedlayout, notacceptedmating.'
a.write.parent.mkdir(parents=True,exist_ok=True);a.write.write_text(json.dumps(dict(schemaVersion='1',method='Read-only complete frozen tree and every solid/style of4 retained supplier STEP references; no healing/substitution. Native colors are source hints, not materialmeasurements. Newsource/run only; no old receipt reuse.',results=models),indent=2)+'\n');print('Five native investigations and four full supplier-reference STEP audits passed')
