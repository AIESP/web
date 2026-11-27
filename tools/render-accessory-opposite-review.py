#!/usr/bin/env python3
"""Add explicit opposite-edge views without changing the shared CPU renderer.

blender --background --threads 2 --python tools/render-accessory-opposite-review.py -- --input SCENES --output RENDERS --views opposite-original,opposite-gold,opposite-purple
"""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py')
source=path.read_text()
marker="    if data.get('expanded'):"
if source.count(marker)!=1:raise RuntimeError('Review renderer view hook changed; inspect it before reusing this wrapper.')
source=source.replace(marker,"    views += [('opposite-original','original',(.5,.7,.65)),('opposite-gold','gold',(.5,.7,.65)),('opposite-purple','purple-clear',(.5,.7,.65))]\n"+marker)
exec(compile(source,str(path),'exec'))
