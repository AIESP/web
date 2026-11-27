#!/usr/bin/env python3
"""Close actualThree rotor/lip views; whole assembly remains present off frame."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):"
if source.count(marker)!=1:raise RuntimeError('Renderer hook changed; inspect before reuse')
source=source.replace(marker,"    views += [('bearing-original-top','original',(0,0,1)),('bearing-gold-oblique','gold',(.5,-.7,1)),('bearing-purple-top','purple-clear',(0,0,1))]\n"+marker)
marker='        point_camera(camera,review_center,direction)'
if source.count(marker)!=1:raise RuntimeError('Camera hook changed; inspect before reuse')
source=source.replace(marker,"        if view.startswith('bearing-'):\n            review_center=Vector((0,0,.040));camera_data.ortho_scale=.020\n"+marker)
exec(compile(source,str(path),'exec'))
