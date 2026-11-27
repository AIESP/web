#!/usr/bin/env python3
"""CPU review wrapper: standard views plus actual opposite-end aperture views.
Use through Blender with the same CLI as render-accessory-review.py.
The source tool is hash-pinned and only the camera-view list is extended;
meshes, world matrices, UVs and materials remain actual Three output.
"""
from pathlib import Path
import hashlib
original=Path(__file__).with_name('render-accessory-review.py')
assert hashlib.sha256(original.read_bytes()).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279'
source=original.read_text();needle='    if args.views:\n';assert source.count(needle)==1
source=source.replace(needle,"    views += [('original-opposite-oblique','original',(.7,.9,.8)),('original-opposite-port','original',(0,1,0))]\n    if not data.get('expanded'): views += [('original-back-oblique','original',(.8,-1,-.8)),('purple-back-oblique','purple-clear',(.8,-1,-.8))]\n    if data['id'].endswith('a180'):\n        views=[(name,state,(0,-1,0) if name=='original-front' else (0,1,0) if name in ['original-back','gold-back','purple-back'] else (.7,-1,.6) if name in ['gold-oblique','purple-oblique'] else direction) for name,state,direction in views]\n    if args.views and 'unknown-face' in args.views.split(','): views += [('unknown-face','expanded' if data.get('expanded') else 'original',(0,-1,.15) if data['id'].endswith('a180') else (0,0,1))]\n    if args.views and 'unknown-touch-back' in args.views.split(',') and data['id'].endswith('a180'): views += [('unknown-touch-back','expanded',(0,1,-.6))]\n"+needle)
exec(compile(source,str(original),'exec'),{'__name__':'__main__','__file__':str(original)})
