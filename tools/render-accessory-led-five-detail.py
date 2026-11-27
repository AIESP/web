#!/usr/bin/env python3
"""Exact-scene endpoint cameras and local review lights; no substitute meshes."""
from pathlib import Path
import hashlib
src=Path(__file__).with_name('render-accessory-review.py').read_bytes()
assert hashlib.sha256(src).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279','Audit restoredrenderer beforechanging guard'
s=src.decode();a="    if data.get('expanded'):";b="""    views=[('input-front','original',(0,0,1)),('input-back','original',(0,0,-1)),('output-back','original',(0,0,-1)),('output-front','original',(0,0,1)),('input-mouth','original',(0,-1,-.1)),('output-mouth','original',(0,1,-.1)),('LED-section','original',(.4,.3,1)),('LED-gold','gold',(.4,.3,1)),('LED-purple','purple-clear',(.4,.3,1)),('unknown-back','original',(0,0,-1)),('expanded-input','expanded',(.3,-.4,-1)),('estimated-edge','original',(1,0,.1))]
    if False:"""
assert s.count(a)==1;s=s.replace(a,b);a='        point_camera(camera,review_center,direction)'
b="""        lengths={'m5stack-led-strip-a035':100,'m5stack-led-strip-a035b':200,'m5stack-led-strip-a035c':500,'m5stack-led-strip-a035d':1000,'m5stack-led-strip-a035e':2000}
        L=lengths[data['id']];center,scale=[0,0,.8],.045
        specific={'input-front':([0,-L/2-5,-1],.045),'input-back':([0,-L/2-6,-1],.045),'output-back':([0,L/2+6,-1],.045),'output-front':([0,L/2+5,-1],.045),'input-mouth':([0,-L/2-17,-3.4],.024),'output-mouth':([0,L/2+17,-3.4],.024),'unknown-back':([0,0,-.04],.035),'expanded-input':([0,-L/2-10,-1],.065),'estimated-edge':([0,0,.8],.022)}
        center,scale=specific.get(view,(center,scale));review_center=Vector(center)*.001;camera_data.ortho_scale=scale
        for lightName,lightDirection in [('Key',(-1,1,2)),('Fill',(1,-.5,1)),('Rim',(1,1,-1))]:
            lamp=bpy.data.objects[lightName];lamp.location=review_center+Vector(lightDirection)*.054*2.5;lamp.rotation_euler=(review_center-lamp.location).to_track_quat('-Z','Y').to_euler()
        point_camera(camera,review_center,direction)"""
assert s.count(a)==1;s=s.replace(a,b)
exec(compile(s,str(Path(__file__).with_name('render-accessory-review.py')),'exec'))
