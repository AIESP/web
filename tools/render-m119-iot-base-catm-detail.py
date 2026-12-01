#!/usr/bin/env python3
"""Actual full M119 scene CPU views, includingallparkedfunctionalresourcesandUNKNOWNspace."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-original','original',(.5,-.7,1)),('main-gold','gold',(.5,-.7,1)),('main-purple','purple-clear',(.5,-.7,1)),('main-back','original',(0,0,-1)),('hy-original','original',(-1,0,2.1)),('hy-purple','purple-clear',(-1,0,2.1)),('terminals-original','original',(0,-1,.1)),('terminals-purple','purple-clear',(0,-1,.1)),('dc-sma-original','original',(0,1,.15)),('dc-sma-purple','purple-clear',(0,1,.15)),('catm-paper-original','original',(1,0,2.1)),('catm-paper-purple','purple-clear',(1,0,2.1)),('kit-original','original',(.5,-.7,1)),('mates-original','original',(.4,-.6,1)),('psu-original','original',(.3,-.7,.8)),('antenna-original','original',(.6,-.4,1)),('psu-metal-stubs','original',(.4,.6,1)),('internal-unknown-expanded','expanded',(0,0,1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        lamp_data.energy = strength","        lamp_data.energy = strength*max(1,(max(size)/.08)**2)")
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.083
            point_camera(camera,Vector((0,.004,.01)),direction)
        elif view.startswith('hy-'):
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((-.027,0,.007)),direction)
        elif view.startswith('terminals-'):
            camera_data.ortho_scale=.051
            point_camera(camera,Vector((-.001,-.027,.008)),direction)
        elif view.startswith('dc-sma-'):
            camera_data.ortho_scale=.050
            point_camera(camera,Vector((0,.029,.008)),direction)
        elif view.startswith('catm-paper-'):
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.027,0,.0075)),direction)
        elif view=='mates-original':
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.048,.046,.004)),direction)
        elif view=='psu-original':
            camera_data.ortho_scale=.105
            point_camera(camera,Vector((-.068,-.015,.015)),direction)
        elif view=='antenna-original':
            camera_data.ortho_scale=.126
            point_camera(camera,Vector((.072,-.006,.005)),direction)
        elif view=='psu-metal-stubs':
            camera_data.ortho_scale=.043
            point_camera(camera,Vector((-.072,.015,.028)),direction)
        elif view=='internal-unknown-expanded':
            camera_data.ortho_scale=.077
            point_camera(camera,Vector((0,0,.014)),direction)
        elif view=='viewer-unknown-expanded':
            record=data['viewerFocusCamera']
            camera_data.type='PERSP'
            camera_data.sensor_fit='VERTICAL'
            camera_data.sensor_height=32
            camera_data.lens=32/(2*math.tan(math.radians(record['fov']/2)))
            camera_data.clip_start=record['near']*.001
            camera_data.clip_end=record['far']*.001
            scene.render.resolution_y=round(args.size/record['aspect'])
            camera.location=tuple(v*.001 for v in record['position'])
            x,y,z,w=record['quaternion']
            camera.rotation_mode='QUATERNION'
            camera.rotation_quaternion=(w,x,y,z)
"""+marker)
exec(compile(source,str(path),'exec'))
