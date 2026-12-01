#!/usr/bin/env python3
"""Compare actual fresh portable Cycles frames against retained current M147 pixels."""
import argparse,hashlib,json,pathlib
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--replay',required=True,type=pathlib.Path);a=p.parse_args()
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-asr-m147';D=R/'docs/platform/evidence'/ID/'final'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
binding=json.loads((D/'portable-render-binding.json').read_text());cpu=json.loads((D/'cpu-review.json').read_text());receipt=json.loads((a.replay/'render-receipt.json').read_text());model=sha(R/'web/platform/assets'/ID/'model.json')
assert binding['modelSha256']==cpu['modelSha256']==receipt['models'][0]['modelSha256']==model
assert binding['archiveSha256']==sha(D/'portable-render-inputs.tar.gz')
frames=[]
for name in receipt['models'][0]['renders']:
 original=D/'cpu'/name;replayed=a.replay/name
 with Image.open(original)as x,Image.open(replayed)as y:
  assert x.size==y.size;assert x.convert('RGBA').tobytes()==y.convert('RGBA').tobytes(),name
  frames.append(dict(frame=name,pixels=list(x.size),decodedRGBAByteIdentical=True,decodedRGBASha256=hashlib.sha256(x.convert('RGBA').tobytes()).hexdigest(),originalContainerSha256=sha(original),replayContainerSha256=sha(replayed)))
assert {f['frame']for f in frames}=={ID+'-viewer-focus-unknown.png',ID+'-usb-extpins-detail.png',ID+'-microphone-detail.png',ID+'-dual-dip-expanded-detail.png'}
d=dict(modelSha256=model,archiveSha256=binding['archiveSha256'],archiveBytes=binding['archiveBytes'],completeMeshCount=85,preparedPngCount=11,frames=frames,method='Fresh empty extraction of retained complete scene; no --prepare or replacement meshes. Actual Blender 4.3.2 Cycles CPU,2threads,640px/12samples. Compare every decoded RGBA byte for UNKNOWN, sourcecalibrated USB/8P recess actual microphone aperture and expanded-DIP inspection. Container metadata may differ. No WebGL/physical-fit/guest acceptance.',replayRenderReceipt=receipt)
(D/'portable-pixel-replay.json').write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n');print(json.dumps({k:v for k,v in d.items()if k!='replayRenderReceipt'}))
