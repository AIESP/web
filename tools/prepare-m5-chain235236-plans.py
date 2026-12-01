#!/usr/bin/env python3
"""Offline exact-SKU source plans and rigid native-shell extraction.

This checkpoint is deliberately not a catalog candidate or finished model.
Source-visible electronics, support, labels and the included Bridge still need
independent construction and review before either SKU can count as processed.
"""
import argparse, hashlib, json
from pathlib import Path
import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[1]
PREP = ROOT / 'docs/platform/research/m5-chain235236-source-preparation'
REVISION = '98f478a296bf1cd28f1adf86e13a711c9ebe02fa'
PRODUCTS = {
    'U235': ('m5stack-chain-imu-u235', 'Chain_IMU.stl', 'LSM6DS3TR-C'),
    'U236': ('m5stack-chain-dlight-u236', 'Chain_DLight.stl', 'LTR-308ALS-01'),
}

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')

def prepare(sku, output):
    product, native_name, sensor = PRODUCTS[sku]
    asset = ROOT / 'web/platform/assets' / product
    assert not (asset / 'model.json').exists(), 'Stage-one preparation must not replace a later reviewed product plan'
    receipts = json.loads((PREP / 'retained-source-inputs.json').read_text())['sources']
    discovery = json.loads((PREP / 'discovery-source-receipts.json').read_text())
    sources = []
    for row in receipts:
        if row.get('sku') not in [None, sku]:
            continue
        record = dict(row)
        record['id'] = row['id'].removeprefix(sku + '-')
        record['archiveName'] = row['archiveName']
        assert sha(asset / record['archiveName']) == record['sha256'], record['id']
        if row.get('gitBlob'):
            data = (asset / record['archiveName']).read_bytes()
            assert hashlib.sha1(('blob ' + str(len(data)) + '\0').encode() + data).hexdigest() == row['gitBlob']
        previous = next((item for item in sources if item['id'] == record['id']), None)
        if previous is not None:
            assert previous == record, 'Conflicting source identity: ' + record['id']
        else:
            sources.append(record)
    doc = dict(next(row for row in discovery if row['id'] == sku + '-doc'))
    doc.update(id='official-docs', title=sku + ' official documentation',
               retention='HTTP identity retained; whole HTML not mirrored. Facts below are a derived summary.')
    sources.append(doc)
    assert len({row['id'] for row in sources}) == len(sources), 'Ambiguous source identities'
    original = trimesh.load(asset / native_name).split(only_watertight=False)
    assert len(original) == 4 and [len(x.faces) for x in original] == [3044, 3044, 800, 800]
    assert all(x.is_watertight for x in original)
    # Chosen XY origin is the lower component's measured midpoint. Rz(pi)
    # places the name recess at +Y and the RGB side paper at -Y. No scaling.
    center = original[0].bounds.mean(axis=0)
    matrix = np.diag([-1., -1., 1., 1.])
    matrix[:3, 3] = [center[0], center[1], -original[0].bounds[0, 2]]
    assert np.allclose(matrix[:3, :3].T @ matrix[:3, :3], np.eye(3))
    assert np.linalg.det(matrix[:3, :3]) == 1
    duplicates = []
    for installed, duplicate in [(0, 1), (2, 3)]:
        a, b = original[installed], original[duplicate]
        delta = b.bounds.mean(axis=0) - a.bounds.mean(axis=0)
        # The exported layout copies use the same triangle ordering. Preserve
        # its winding and compare all raw triangle coordinates after translation.
        error = float(np.max(np.abs(a.triangles - (b.triangles - delta))))
        assert error < .0001, (installed, duplicate, error)
        duplicates.append(dict(installed=installed, omitted=duplicate,
                               translationMm=delta.tolist(), maximumTriangleErrorMm=error,
                               toleranceMm=.0001, passed=True))
    output = output / product
    output.mkdir(parents=True, exist_ok=True)
    installed_meshes, records, buffers, offset = [], [], [], 0
    for index, name in [(0, 'shell-lower'), (2, 'shell-upper')]:
        mesh = original[index].copy()
        mesh.apply_transform(matrix)
        values = np.concatenate([mesh.vertices[mesh.faces], mesh.vertex_normals[mesh.faces]], axis=2).reshape(-1, 6).astype('<f4')
        records.append(dict(name=name, role='shell', color='#d3d5d1', basis='manufacturer-cad',
                            sourceIds=['manufacturer-cad'], sourceSku=sku, sourceComponent=index,
                            byteOffset=offset, vertexCount=len(values), boundsMm=mesh.bounds.tolist()))
        buffers.append(values.tobytes())
        offset += values.nbytes
        installed_meshes.append(mesh)
    bounds = np.vstack([mesh.bounds for mesh in installed_meshes])
    size = bounds.max(axis=0) - bounds.min(axis=0)
    assert np.all(np.abs(size - [24, 24, 16]) < .01), size
    limits = [
        'STAGE 1 ONLY: exact-SKU shell triangles extracted; not registered or counted as completed adaptation.',
        'Missing source-visible sensor/PCB appearance, RGB, labels and connector construction; no finished commercial exterior claim.',
        'Included quantity-one functional Chain Bridge is not modeled yet; no complete kit claim.',
        'PCB outline, layer stack, thickness and hidden assembly coordinates are unknown; schematic is not layout evidence.',
        'No UART firmware execution, sensor response, RGB behavior, electrical compatibility or local pin1/mating acceptance.',
        'Official source CAD and photos remain distinct: matching source files do not establish undisclosed internal electronics.',
    ]
    facts = dict(mcu='STM32G031G8U6', sensor=sensor, supplyV=5,
                 exteriorNominalMm=[24, 24, 16], external=dict(protocol='directional Chain UART',
                 baud=115200, dataBits=8, parity='none', stopBits=1, connectors=2, connector='HY2.0-4P'),
                 internal=dict(protocol='I2C', sda='PA12', scl='PA11', interrupt='PA1', externalRoute=False),
                 uartPins=dict(UART1=dict(tx='PB6', rx='PB7'), UART2=dict(tx='PA2', rx='PA3')),
                 rgb=dict(model='WS2812C-2020', pin='PA8'), includes=[dict(item=sku, quantity=1), dict(item='Chain Bridge', quantity=1)],
                 sourceIds=['official-docs', 'schematic'])
    if sku == 'U235':
        facts.update(accelerationRangesG=[2, 4, 8, 16], gyroscopeRangesDps=[125, 250, 500, 1000, 2000],
                     currentMa=dict(white100Percent=22.23, standby=8.5), weightG=5.5)
    else:
        facts.update(gains=[1, 3, 6, 9, 18], resolutionBits=[16, 17, 18, 19, 20],
                     correspondingConversionMs=[25, 50, 100, 200, 400], measurementPeriodsMs=[50, 100, 500, 1000, 2000],
                     currentMa=dict(white100Percent=21.71, standby=8.44), weightG=5.4,
                     illuminanceScope='Documentation output range 0–2,516,580 lx and datasheet mode-dependent sensing range are separate; not a single guaranteed accuracy/saturation range.')
    plan = dict(schemaVersion='1', id=product, sku=sku, stage='native-shell checkpoint; unfinished',
                sources=sources, retainedSources=[dict(file=s['archiveName'], sha256=s['sha256']) for s in sources if 'archiveName' in s],
                sourceNominalMm=[24, 24, 16], facts=facts, nativeFile=native_name,
                sourceTransform=dict(matrixRows=matrix.tolist(), scale=1, kind='rigid Rz(pi) and translation'),
                nativeComponentCount=4, installed=[0, 2], omittedPrintCopies=duplicates,
                nativeMeasuredBoundsMm=size.tolist(), limitations=limits)
    write(asset / 'model-plan.json', plan)
    (output / 'geometry.bin').write_bytes(b''.join(buffers))
    model = dict(schemaVersion='1', id=product, unit='mm', binary='geometry.bin', strideFloats=6,
                 parts=records, derivedParts=[], dimensions=dict(width=24, height=24, depth=16, unit='mm', sourceId='dimensions'),
                 presentation=dict(bodySizeMm=[24, 24, 16]), sourceTransform=plan['sourceTransform'],
                 provenance=dict(repository='https://github.com/m5stack/M5_Hardware', commit=REVISION, sources=sources),
                 limitations=limits, artifacts={'geometry.bin': sha(output / 'geometry.bin')})
    write(output / 'model.json', model)
    return dict(sku=sku, geometrySha256=sha(output / 'geometry.bin'), modelSha256=sha(output / 'model.json'),
                sourceCadSha256=sha(asset / native_name), nativeTriangleCount=sum(len(m.faces) for m in installed_meshes),
                rigidTransform=matrix.tolist(), measuredAssemblyMm=size.tolist(), omittedCopies=duplicates,
                readyForCatalog=False, primaryCredit=0, newCredit=0)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    assert not args.output.resolve().is_relative_to(ROOT / 'web'), 'Stage output must stay outside web'
    rows = [prepare(sku, args.output) for sku in PRODUCTS]
    write(PREP / 'native-shell-checkpoint.json', dict(schemaVersion=1, products=rows))
    print(json.dumps(rows))
