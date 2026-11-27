#!/usr/bin/env python3
"""CPU closeups using the unchanged generic renderer with camera/view substitutions.

Camera crop changes framing only; actual mesh/UV and disclosed coplanar proxy
remain identical to the complete nine-view review. No browser/photo-fit claim.
"""
from pathlib import Path
import hashlib
source=Path(__file__).with_name('render-accessory-review.py').read_bytes()
assert hashlib.sha256(source).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279','Review and update explicit camera substitutions after renderer changes'
s=source.decode()
a="    minimum, maximum = [Vector(v)*.001 for v in [data['boundsMm']['min'], data['boundsMm']['max']]]"
b="""    focus={'m5stack-unit-watering-u101':[[-16,-9,4],[16,30,35]],'m5stack-unit-ultrasonic-i2c-u098-b1':[[-10,8,6],[10,28,17]],'m5stack-unit-mini-scales-u177':[[-12,-21,8],[12,-17,18]]}
    minimum, maximum = [Vector(v)*.001 for v in focus[data['id']]]"""
assert s.count(a)==1;s=s.replace(a,b)
a="    if data.get('expanded'):"
b="""    direction=(0,0,1) if data['id'].endswith('u098-b1') else (0,-1,.12)
    views=[('detail-original','original',direction),('detail-gold','gold',direction),('detail-purple','purple-clear',direction)]
    if False:"""
assert s.count(a)==1;s=s.replace(a,b)
exec(compile(s,str(Path(__file__).with_name('render-accessory-review.py')),'exec'))
