#!/usr/bin/env python3
"""Bind a complete archived scene to five actual independent CPU replay frames."""
import argparse, hashlib, json, pathlib, tarfile
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('--input', type=pathlib.Path, required=True)
p.add_argument('--replay', type=pathlib.Path, required=True)
p.add_argument('--output', type=pathlib.Path, required=True)
a = p.parse_args()
R = pathlib.Path(__file__).resolve().parents[1]
ID = 'm5stack-module-lora1262-m149'
E = R/'docs/platform/evidence'/ID/'final'
sha = lambda b: hashlib.sha256(b).hexdigest()
load = lambda f: json.loads(f.read_text())
binding = load(E/'portable-render-binding.json')
archive = E/binding['archiveFile']
model = R/'web/platform/assets'/ID/'model.json'
assert sha(model.read_bytes()) == binding['modelSha256']
assert sha(archive.read_bytes()) == binding['archiveSha256']
assert archive.stat().st_size == binding['archiveBytes']
with tarfile.open(archive) as tar:
    assert set(tar.getnames()) == set(binding['archiveEntryHashes'])
    for name, digest in binding['archiveEntryHashes'].items():
        assert sha(tar.extractfile(name).read()) == digest
        assert sha((a.input/name).read_bytes()) == digest
scene = load(a.input/(ID+'.json'))
assert scene['modelSha256'] == binding['modelSha256']
assert len(scene['geometry']) == binding['completeMeshCount'] == 100
assert len(scene['textures']) == binding['preparedPngCount'] == 14
payload = json.dumps({k:scene[k] for k in binding['completeRenderKeys']},separators=(',',':')).encode()
assert sha(payload) == binding['literalRenderPayloadSha256']
views = ['name-paper-detail','antenna-868-detail','dc-battery-detail',
         'viewer-focus-unknown-main','viewer-focus-unknown-stamp']
receipt = load(a.replay/'render-receipt.json')
assert len(receipt['models']) == 1
assert receipt['models'][0]['modelSha256'] == binding['modelSha256']
names = {ID+'-'+view+'.png' for view in views}
assert set(receipt['models'][0]['renders']) == names
assert {f.name for f in a.replay.glob('*.png')} == names
original = load(E/'cpu-review.json')
rows = []
for name in sorted(names):
    with Image.open(a.replay/name) as image:
        image.load()
        dimensions = list(image.size)
        pixels = image.convert('RGBA').tobytes()
    expected = next(r for r in original['files'] if r['file'] == 'cpu/'+name)
    with Image.open(E/expected['file']) as image:
        assert dimensions == list(image.size)
        assert pixels == image.convert('RGBA').tobytes()
    assert sha(pixels) == expected['decodedRGBASha256']
    rows.append(dict(file=name,dimensions=dimensions,replayPngSha256=sha((a.replay/name).read_bytes()),
                     referencePngSha256=expected['sha256'],decodedRGBASha256=sha(pixels),allDecodedPixelsEqual=True))
record = dict(modelSha256=binding['modelSha256'],archiveSha256=binding['archiveSha256'],
              completeMeshes=100,preparedPngs=14,allArchiveAndExtractedInputHashesMatch=True,
              rendererSha256=sha((R/'tools/render-stack058-m149-detail.py').read_bytes()),
              baseRendererSha256=sha((R/'tools/render-accessory-review.py').read_bytes()),
              verifierSha256=sha(pathlib.Path(__file__).read_bytes()),
              freshIndependentReplayFrames=5,sourcePreparation=False,network=False,
              files=rows,actualRenderReceipt=receipt,
              scope='Real complete archived scene replay. Decoded RGBA equality; CPU approximation only, no browser GPU, guest, RF, mating or calibrated photo-fit acceptance.')
a.output.write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps({k:record[k] for k in ['modelSha256','archiveSha256','freshIndependentReplayFrames']}))
