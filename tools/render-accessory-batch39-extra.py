#!/usr/bin/env python3
"""Source-backed low connector views of actual Three meshes, no browser claim.

blender --background --threads2 --python tools/render-accessory-batch39-extra.py
 -- --input SCENES --output RENDERS --views connector-original,connector-gold,connector-purple
"""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):"
if source.count(marker)!=1:raise RuntimeError('Shared renderer hook changed; inspect before reuse')
source=source.replace(marker,"    direction=(-1,-.3,-.15)if'roller485-lite'in data['id']else(.15,-.5,-1)if'neco-u163'in data['id']else(.1,1,.15)\n    views += [('connector-original','original',direction),('connector-gold','gold',direction),('connector-purple','purple-clear',direction)]\n"+marker)
exec(compile(source,str(path),'exec'))
