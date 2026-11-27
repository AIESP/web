#!/usr/bin/env python3
"""Batch25 CPU closeups using the unchanged generic renderer with camera/view substitutions.

Camera crop changes framing only; actual mesh/UV and disclosed coplanar proxy
remain identical to the complete nine-view review. No browser/photo-fit claim.
"""
from pathlib import Path
import hashlib
source=Path(__file__).with_name('render-accessory-review.py').read_bytes()
assert hashlib.sha256(source).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279','Review and update explicit camera substitutions after renderer changes'
s=source.decode()
a="    minimum, maximum = [Vector(v)*.001 for v in [data['boundsMm']['min'], data['boundsMm']['max']]]"
b="""    focus={'m5stack-unit-ncir-u028':[[-8,0,3],[8,16,10]],'m5stack-unit-buzzer-u132':[[-12,-12,0],[12,12,8]],'m5stack-unit-qrcode-u173':[[-14,6,4],[14,33,19]]}
    minimum, maximum = [Vector(v)*.001 for v in focus[data['id']]]"""
assert s.count(a)==1;s=s.replace(a,b)
a="    if data.get('expanded'):"
b="""    direction=(0,1,1.5) if data['id'].endswith('u173') else (0,0,1)
    views=[('detail-original','original',direction),('detail-gold','gold',direction),('detail-purple','purple-clear',direction)]
    if data['id'].endswith('u173'):
        data['variants']['head-removed']=[{**p,'visible':False if p['name'] in ('refraction-bracket','refraction-visible-face') else p['visible']} for p in data['variants']['original']]
        views += [('engine-head-removed','head-removed',(0,1,.06)),('mode-side','original',(-1,0,.08))]
    if False:"""
assert s.count(a)==1;s=s.replace(a,b)
a='        point_camera(camera,review_center,direction)'
b='''        if view == 'mode-side':
            review_center=Vector((-11.8,-8,4.6))*.001
            camera_data.ortho_scale=.018
        point_camera(camera,review_center,direction)'''
assert s.count(a)==1;s=s.replace(a,b)
exec(compile(s,str(Path(__file__).with_name('render-accessory-review.py')),'exec'))
