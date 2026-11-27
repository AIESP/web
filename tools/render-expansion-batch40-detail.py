#!/usr/bin/env python3
"""Camera and declared visibility-group closeups of actual Three scene data; not geometry replacement,
mechanical fit, calibrated photo acceptance or guest execution.
"""
from pathlib import Path
import hashlib
source=Path(__file__).with_name('render-accessory-review.py').read_bytes();assert hashlib.sha256(source).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279';s=source.decode()
a="    if data.get('expanded'):"
b="""    views=[('detail-original','original',(0,0,1)),('detail-gold','gold',(0,0,1)),('detail-purple','purple-clear',(0,0,1)),('detail-back','original',(0,0,-1))]
    if 'atomic-dtu' in data['id']:views += [('field-ports','original',(0,1,.1)),('RS485-mouth','original',(0,-1,.1)),('antenna-resource','original',(0,0,1))]
    elif 'display-in' in data['id']:views += [('USB-mouth','original',(0,1,.1)),('HDMI-mouth','original',(0,-1,.1)),('microSD-mouth','original',(1,0,-.1))]
    elif '8servos2' in data['id']:views += [('servo-pins','original',(1,1,1)),('DC-mouth','original',(1,0,0))]
    else:views += [('load-cell-side','original',(0,-1,.1))]
    if False:"""
assert s.count(a)==1;s=s.replace(a,b)
a='        point_camera(camera,review_center,direction)'
b="""        id=data['id'];isdt='atomic-dtu'in id;isnb='nbiot2'in id
        center,scale=([0,0,15],.085)if isdt else([0,0,8],.078)if'display-in'in id else([0,0,20.5],.074)if'scales'in id else([0,0,6],.068)
        specific={'field-ports':([0,30,23],.043),'RS485-mouth':([0,-30,13],.038),'servo-pins':([5,5,8],.039),'DC-mouth':([12,-7.19,3.5],.022),'USB-mouth':([0,31.57,12],.027),'HDMI-mouth':([0,-31.57,12],.029),'microSD-mouth':([10,-7.4,7.7],.026),'load-cell-side':([0,-8,22],.043),'antenna-resource':([30,24 if isnb else 67.5,7],.13 if isnb else.22)}
        center,scale=specific.get(view,(center,scale))
        if isdt:
            for obj in objects.values():
                antenna=obj.name.startswith('antenna-')
                obj.hide_render=obj.hide_render or (not antenna if view=='antenna-resource' else antenna)
            if view=='antenna-resource':center=[43,24 if isnb else 67.5,7]
        review_center=Vector(center)*.001;camera_data.ortho_scale=scale
        point_camera(camera,review_center,direction)"""
assert s.count(a)==1;s=s.replace(a,b);exec(compile(s,str(Path(__file__).with_name('render-accessory-review.py')),'exec'))
