#!/usr/bin/env python3
"""Rebuild only two photo-supported header bodies; preserve source hole frames."""
from pathlib import Path
import argparse
import copy
import hashlib
import json
import math

PRODUCT = 'espressif-esp-mosaico'
PHOTO_SHA = '30c08bace0355cc6153e91133a70ceeed04ce7811898f27d7677dd0eeed1594f'
DRAWING_SHA = '9aaf464aa81271f10be0ff7ae8dce64d20964e03e05e67b2758d779f11cd3dba'
NEW_DEPTH = 6.2

def sha(body):
    return hashlib.sha256(body).hexdigest()

def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--photo', type=Path, required=True)
    parser.add_argument('--drawing', type=Path, required=True)
    parser.add_argument('--drawing-receipt', type=Path, required=True)
    parser.add_argument('--listing-receipt', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    assert not args.output.exists(), 'Output must be new'
    asset = args.root / 'web/platform/assets' / PRODUCT
    original = (asset / 'model.json').read_bytes()
    model = json.loads(original)
    before = copy.deepcopy(model)
    binary_sha = sha((asset / 'geometry.bin').read_bytes())
    assert sha(args.photo.read_bytes()) == PHOTO_SHA
    assert sha(args.drawing.read_bytes()) == DRAWING_SHA
    drawing = json.loads(args.drawing_receipt.read_text())
    assert drawing['sha256'] == DRAWING_SHA and drawing['status'] == 'fetched'
    assert drawing['id'] == 'header-series-drawing'
    listing = json.loads(args.listing_receipt.read_text())
    assert listing['status'] == 'fetched' and listing['id'] == 'jlc-product'
    assert listing['url'] == 'https://jlcpcb.com/partdetail/125681-B_2200R20PB120/C124406'
    public_listing = {k: listing[k] for k in ['url', 'resolvedUrl', 'fetchedAt', 'mediaType', 'bytes', 'sha256', 'status']}
    public_listing.update(id='header-distributor-listing', title='Exact B-2200R20P-B120/C124406 supplier listing', kind='manufacturer-document', archiveName='header-distributor-listing.html', notes='Supplier attribution and PDF link only. Current-price/stock and generated session/ephemeral URL values are not model facts. Original HTML is a private review input, not mirrored into the runtime assets.')
    registration = json.loads((asset / 'visible-pcb-plan.json').read_text())['photoRegistrationMatrices']['base-front']
    assert len(registration) == 9 and abs(registration[0] - 0.08458878181291295) < 1e-14
    def photo_x(x, y):
        h = registration
        return (h[0] * x + h[1] * y + h[2]) / (h[6] * x + h[7] * y + h[8])
    # Manual image features are fixed before constructing the candidate. The
    # inner vertical black/plated-lead boundary is identifiable on each side.
    features = [
        dict(id='module-left', sign=-1, outerX=206.5, innerX=277.5, yRange=[208, 508]),
        dict(id='module-right', sign=1, outerX=720.5, innerX=650.5, yRange=[208, 508]),
    ]
    rows = []
    for feature in features:
        part = next(p for p in model['derivedParts'] if p['id'] == feature['id'])
        assert part['connectorType'] == '2.54mm-female-header'
        geometry = part['geometry']
        assert geometry['depthMm'] == 4 and geometry['rows'] == 2 and geometry['cols'] == 10
        assert geometry['pitchMm'] == 2.54 and abs(geometry['centerMm'][0]) == 21.95
        x = photo_x(feature['innerX'], sum(feature['yRange']) / 2)
        sign = feature['sign']
        mouth = geometry['centerMm'][0]
        old_back, new_back = mouth - sign * 4, mouth - sign * NEW_DEPTH
        rows.append({**feature, 'manualEdgeHalfRangePx': 1.5, 'photoInnerBoundaryModelXmm': x,
                     'photoOuterBoundaryModelXmm': photo_x(feature['outerX'], sum(feature['yRange']) / 2),
                     'mouthXmmUnchanged': mouth, 'beforeDepthMm': 4, 'afterDepthMm': NEW_DEPTH,
                     'beforeRearXmm': old_back, 'afterRearXmm': new_back,
                     'beforeRearResidualMm': abs(old_back - x), 'afterRearResidualMm': abs(new_back - x),
                     'conditionalDepthFromFixedMouthMm': abs(mouth - x)})
        geometry['depthMm'] = NEW_DEPTH
        part['sourceIds'] += ['base-front', drawing['id']]
        part['notes'] += ' After05: black housing rear boundary corrected from4mm to6.2mm conditional visible-depth estimate using fixed V1.2 Basefront photo and existing2.54mm grid registration. Independent edge residual improves from>2mm to<.15mm; declared uncertainty±.5mm includes image-edge and registration assumptions. Hole centers, mouth plane, recess, dimensions across the face, and BaseBoard carrier are unchanged. Ckmtw generic220R H8.5mm drawing is now obtained through exact C124406 listing, but its8.5mm body depth conflicts with this photographed assembly and is not substituted. This is not an insertion-depth, supplier-SKU or manufacturing calibration.'
    assert max(r['afterRearResidualMm'] for r in rows) < .15
    assert min(r['beforeRearResidualMm'] for r in rows) > 2
    old_limit = next(x for x in model['limitations'] if 'exact connector drawing, recess depth' in x)
    new_limit = old_limit.replace('exact connector drawing, recess depth, physical pin1 and mating stop remain unverified.', 'a supplier-linked generic220R H8.5mm series drawing is now recorded but conflicts with the photographed housing depth. Body depth uses an explicit6.2±.5mm conditional photo estimate. Exact installed connector identity, recess, physical pin1 and mating stop remain unverified.')
    model['limitations'][model['limitations'].index(old_limit)] = new_limit
    assert not {drawing['id'], public_listing['id']} & {s['id'] for s in model['provenance']['sources']}
    model['provenance']['sources'] += [public_listing, drawing]
    # All unaffected logical values must be byte-for-value identical, including
    # native part data, geometry artifact receipts, anchors and inspection groups.
    restored = copy.deepcopy(model)
    for name in ['module-left', 'module-right']:
        i = next(i for i, p in enumerate(restored['derivedParts']) if p['id'] == name)
        restored['derivedParts'][i] = copy.deepcopy(before['derivedParts'][i])
    restored['limitations'] = before['limitations']
    restored['provenance']['sources'] = before['provenance']['sources']
    assert restored == before
    review = {
        'schemaVersion': 1, 'productId': PRODUCT,
        'status': 'conditional-photo-visible-housing-correction-not-mating-calibration',
        'sourcePhoto': {'sourceId': 'base-front', 'sha256': PHOTO_SHA, 'pixels': [927, 619]},
        'registration': {'matrix': registration, 'units': 'mm', 'method': 'Existing source04 conditional2.54mm coplanar solder-grid and four common mounting-datum assumption; not manufacturer boardCAD.'},
        'features': rows, 'chosenSharedDepthMm': NEW_DEPTH,
        'declaredDepthUncertaintyMm': .5,
        'uncertaintyBasis': 'Manual inner-boundary edge range±1.5px (~.127mm) plus photo/grid and source-to-shell assembly registration assumptions.±.5mm is a visual reconstruction bound, not manufacturer tolerance.',
        'originalFrontMouthPlanesAndNormalsUnchanged': True,
        'seriesDrawingConflict': {'sourceId': drawing['id'], 'sha256': DRAWING_SHA,
            'manufacturer': 'Ckmtw', 'title': '220R-2*XP H=8.5mm', 'drawingDate': '2009-05-19', 'revision': 'A',
            'nominalBodyDepthMm': 8.5, 'bodyDepthToleranceMm': .15,
            'nominalBodyHeightMm': 5, 'bodyHeightToleranceMm': .15,
            'nominal20PinBodyLengthMm': 25.9, 'bodyLengthToleranceMm': .3,
            'pitchMm': 2.54, 'PCBdrillMm': 1.02, 'PCBdrillToleranceMm': .05,
            'decision': 'Exact supplier listing links the generic series sheet. Its8.5mm projected body is not compatible with the source-registered same-SKU visible black housing rear. No height/lead/pin1/3Dpose transplant; keep conflict explicit.'},
        'unchanged': ['All6retained part records including5manufacturer-CAD parts/23732source triangles; geometry.bin unchanged', 'All641derivedIDs/count', 'Both20-cavity face grids/rotations/positions/width/height', 'Four graph interfaces and original logical pins', 'Existingbackpads anchor and28samples', 'All display/cover/framebuffer geometry and inspection grouping', 'Electrical/runtime/allowConnections state'],
        'beforeModelSha256': sha(original), 'geometrySha256': binary_sha,
        'limits': ['No boardCAD or exact installed connector drawing was established.', 'The black housing body depth is a visible photo estimate, not the electrical contact insertion depth.', 'Internal layers, mating stop, exact pin1 spatial mapping, tolerances and runtime remain unverified.'],
    }
    payload = args.output / 'payload/web/platform/assets' / PRODUCT
    payload.mkdir(parents=True)
    review_body = encode(review)
    model['artifacts']['header-body-photo-plan.json'] = sha(review_body)
    after = encode(model)
    files = {'model.json': after, 'header-body-photo-plan.json': review_body}
    for name, body in files.items():
        (payload / name).write_bytes(body)
    plan = {'schemaVersion': 1, 'productId': PRODUCT, 'status': 'AFTER_CURRENT_SOURCE04_FUTURE_BATCH_ONLY',
            'files': [{'path': f'web/platform/assets/{PRODUCT}/{name}', 'expectedBeforeSha256': sha((asset / name).read_bytes()) if (asset / name).exists() else None,
                       'afterSha256': sha(body), 'afterBytes': len(body), 'mode': 420} for name, body in files.items()],
            'scope': 'Two visible header body depths, sourceIds/notes, source conflict and precise provenance. No connector frame/camera/pin/renderer changes.'}
    (args.output / 'change-plan.json').write_bytes(encode(plan))
    (args.output / 'numeric-results.json').write_bytes(encode({**review, 'afterModelSha256': sha(after)}))
    print(json.dumps({'before': sha(original), 'after': sha(after), 'geometry': binary_sha, 'ports': rows}, indent=2))

if __name__ == '__main__':
    main()
