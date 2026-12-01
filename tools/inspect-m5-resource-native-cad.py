#!/usr/bin/env python3
"""Inspect exact U020 source components and duplicate print copies; no model export."""
import argparse
import gzip
import hashlib
import itertools
import json
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
import trimesh

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--stl', type=Path, required=True)
parser.add_argument('--tree', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
if args.output.exists():
    parser.error('Refuse to replace previous inspection evidence')
body = args.stl.read_bytes()
tree = json.loads(gzip.decompress(args.tree.read_bytes()))
assert tree['sha'] == '98f478a296bf1cd28f1adf86e13a711c9ebe02fa'
assert tree['truncated'] is False and len(tree['tree']) == 1002
path = 'Products/U020_Unit_3.96/Structures/Unit_3.96.stl'
entry = next(row for row in tree['tree'] if row['path'] == path)
blob = hashlib.sha1(b'blob ' + str(len(body)).encode() + b'\0' + body).hexdigest()
assert blob == entry['sha']
mesh = trimesh.load(args.stl, process=True)
parts = mesh.split(only_watertight=False)
assert len(parts) == 4 and len(mesh.faces) == 6432
assert sum(len(part.faces) for part in parts) == len(mesh.faces)
records = [dict(componentIndex=i, faces=len(part.faces), boundsMm=part.bounds.tolist(),
                extentsMm=part.extents.tolist(), watertight=bool(part.is_watertight))
           for i, part in enumerate(parts)]
duplicates = []
for source, target in [(1, 0), (2, 3)]:
    a, b = parts[source], parts[target]
    assert len(a.faces) == len(b.faces)
    translation = b.bounds[0] - a.bounds[0]
    triangles = a.triangles + translation
    distances, mapping = cKDTree(b.triangles.mean(axis=1)).query(triangles.mean(axis=1))
    errors = []
    for tri, index in zip(triangles, mapping):
        errors.append(min(float(np.max(np.linalg.norm(tri - b.triangles[index][list(order)], axis=1)))
                          for order in itertools.permutations(range(3))))
    maximum = max(errors)
    unique = len(set(mapping.tolist())) == len(mapping)
    duplicates.append(dict(sourceComponent=source, targetComponent=target,
                           translationMm=translation.tolist(), rotation='identity', scale=1,
                           allSourceTriangles=len(mapping), oneToOneTriangleMatch=unique,
                           maxTriangleCornerErrorMm=maximum,
                           maxCentroidErrorMm=float(np.max(distances)),
                           equalWithinSourceFloatTolerance=bool(unique and maximum < .0001)))
report = dict(schemaVersion='1', sku='U020', sourcePath=path, sourceCommit=tree['sha'],
              sourceSha256=hashlib.sha256(body).hexdigest(), sourceGitBlobSha1=blob,
              producerSha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              sourceFaces=len(mesh.faces), components=records, duplicateCopyChecks=duplicates,
              collocatedSourceComponents=[0, 3],
              collocatedSourceBoundsMm=np.array([np.minimum(parts[0].bounds[0],parts[3].bounds[0]),
                                                np.maximum(parts[0].bounds[1],parts[3].bounds[1])]).tolist(),
              scope='Source geometry only. 0/3 are collocated in the original file. Matching print duplicates do not prove material identity, commercial completeness, PCB layout, mating fit or a finished model. No source triangles rescaled or exported.',
              processedCount=0, newCatalogCount=0,
              software=dict(trimesh=trimesh.__version__, numpy=np.__version__))
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(dict(sourceFaces=len(mesh.faces), duplicateChecks=duplicates, newModels=0)))
