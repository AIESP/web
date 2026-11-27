#!/usr/bin/env python3
"""CPU review wrapper: standard views plus actual opposite-end aperture views.
Use through Blender with the same CLI as render-accessory-review.py.
The source tool is hash-pinned and only the camera-view list is extended;
meshes, world matrices, UVs and materials remain actual Three output.
"""
from pathlib import Path
import hashlib
original=Path(__file__).with_name('render-accessory-review.py')
assert hashlib.sha256(original.read_bytes()).hexdigest()=='a3caa6392dca96bb62340b81fe745e14779555426f0d4e93bd6c141bc83382b7'
source=original.read_text();needle='    if args.views:\n';assert source.count(needle)==1
source=source.replace(needle,"    views += [('original-opposite-oblique','original',(.7,.9,.8)),('original-opposite-port','original',(0,1,0))]\n    if not data.get('expanded'): views += [('original-back-oblique','original',(0,1,-1) if data['id'].endswith('btc-a011b') else (.8,-1,-.8)),('purple-back-oblique','purple-clear',(0,1,-1) if data['id'].endswith('btc-a011b') else (.8,-1,-.8))]\n    if args.views and 'unknown-face' in args.views.split(','): views += [('unknown-face','expanded' if data.get('expanded') else 'original',(0,-1,.35) if data['id'].endswith('btc-a011b') else (.8,-1,-.8) if data.get('expanded') else (0,0,1))]\n"+needle)
exec(compile(source,str(original),'exec'),{'__name__':'__main__','__file__':str(original)})
