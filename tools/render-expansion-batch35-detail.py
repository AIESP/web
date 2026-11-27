#!/usr/bin/env python3
"""Batch035 camera-only closeups on actualThree geometry/UV. No geometry replacement,
contact/signal fitting, rendering of hiddeninternals or guestbehavior acceptance.
"""
from pathlib import Path
import hashlib
source=Path(__file__).with_name('render-accessory-review.py').read_bytes();assert hashlib.sha256(source).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279';s=source.decode()
a="    if data.get('expanded'):"
b="""    views=[('detail-original','original',(0,0,1)),('detail-gold','gold',(0,0,1)),('detail-purple','purple-clear',(0,0,1))]
    if 'dmx' in data['id']: views += [('field-socket','original',(0,1,.1)),('rear-cap','gold',(1,-1,1))]
    if 'hbridge' in data['id']: views += [('field-header','original',(0,1,1))]
    if 'dds' in data['id']: views += [('SMA-mouth','original',(0,1,.1))]
    if 'mqtt-poe' in data['id']: views += [('RJ45-mouth','original',(0,1,.08)),('rear-shield','original',(0,0,-1))]
    if False:"""
assert s.count(a)==1;s=s.replace(a,b)
a='        point_camera(camera,review_center,direction)'
b="""        cameras={'field-socket':([0,15,16],.047),'rear-cap':([0,0,18],.05),'field-header':([0,24,6.8],.028),'SMA-mouth':([0,33,4],.021),'RJ45-mouth':([0,33,8],.034),'rear-shield':([0,30,.3],.034)}
        if view in cameras:
            center,scale=cameras[view];review_center=Vector(center)*.001;camera_data.ortho_scale=scale
        point_camera(camera,review_center,direction)"""
assert s.count(a)==1;s=s.replace(a,b);exec(compile(s,str(Path(__file__).with_name('render-accessory-review.py')),'exec'))
