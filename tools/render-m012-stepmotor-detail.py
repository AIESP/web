#!/usr/bin/env python3
"""Actual complete-scene M012 shell/port/resource/focus CPU review."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('opposite-original','original',(-.5,.7,1)),('opposite-gold','gold',(-.5,.7,1)),('opposite-purple','purple-clear',(-.5,.7,1)),('motor-original','original',(-1,0,-.25)),('motor-purple','purple-clear',(-1,0,-.25)),('power-original','original',(0,-1,.1)),('power-purple','purple-clear',(0,-1,.1)),('mate-original','original',(.1,-1,.2)),('mate-purple','purple-clear',(.1,-1,.2)),('bus-original','original',(.3,0,-1)),('bus-purple','purple-clear',(.3,0,-1)),('components-back','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('motor-'):
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((-.023,-.0016,.0049)),direction)
        elif view.startswith('power-'):
            camera_data.ortho_scale=.020
            point_camera(camera,Vector((.0093,-.024,.0053)),direction)
        elif view.startswith('mate-'):
            camera_data.ortho_scale=.021
            point_camera(camera,Vector((.036,-.010,.0043)),direction)
        elif view.startswith('bus-'):
            camera_data.ortho_scale=.049
            point_camera(camera,Vector((.0203,0,.005)),direction)
        elif view=='components-back':
            camera_data.ortho_scale=.060
            point_camera(camera,Vector((0,0,.005)),direction)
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
