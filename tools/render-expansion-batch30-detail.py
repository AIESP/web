#!/usr/bin/env python3
"""Batch30 source-specific CPU closeups. Camera crop changes framing only;
actual Three mesh/UV/materials remain identical to complete nine-view review.
Detached antenna closeup is chosen display layout, not installed fit evidence.
"""
from pathlib import Path
import hashlib
source=Path(__file__).with_name('render-accessory-review.py').read_bytes();assert hashlib.sha256(source).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279';s=source.decode()
a="    minimum, maximum = [Vector(v)*.001 for v in [data['boundsMm']['min'], data['boundsMm']['max']]]"
b="""    focus={'m5stack-unit-asr-u194':[[-12,-24,0],[12,24,17]],'m5stack-unit-lcd-u120':[[-12,-24,0],[12,24,8]],'m5stack-unit-lorae220-433-u170-433':[[-13,-36,0],[13,36,9]],'m5stack-unit-thermal2-u149':[[-12,-24,0],[12,24,9]],'m5stack-unit-op90-u057':[[-12,-16,0],[12,16,13]]}
    minimum, maximum = [Vector(v)*.001 for v in focus[data['id']]]"""
assert s.count(a)==1;s=s.replace(a,b)
a="    if data.get('expanded'):"
b="""    views=[('detail-original','original',(0,0,1)),('detail-gold','gold',(0,0,1)),('detail-purple','purple-clear',(0,0,1))]
    if data['id'].endswith('u194'): views += [('mic-step','original',(0,-1,.35))]
    if data['id'].endswith('u057'): views += [('open-fork','original',(0,-1,1.2))]
    if 'lorae220' in data['id']: views += [('antenna-detached','original',(0,0,1))]
    if False:"""
assert s.count(a)==1;s=s.replace(a,b)
a='        point_camera(camera,review_center,direction)'
b="""        if view=='antenna-detached':
            review_center=Vector((42,13,7.3))*.001
            camera_data.ortho_scale=.12
        if view=='mic-step':
            review_center=Vector((0,-9,10))*.001
            camera_data.ortho_scale=.025
        point_camera(camera,review_center,direction)"""
assert s.count(a)==1;s=s.replace(a,b);exec(compile(s,str(Path(__file__).with_name('render-accessory-review.py')),'exec'))
