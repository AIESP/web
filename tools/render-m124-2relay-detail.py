#!/usr/bin/env python3
"""Actual complete-scene M124 shell/port/resource/focus CPU review."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('opposite-original','original',(-.5,.7,1)),('opposite-gold','gold',(-.5,.7,1)),('opposite-purple','purple-clear',(-.5,.7,1)),('output-original','original',(-1,0,-.15)),('output-purple','purple-clear',(-1,0,-.15)),('paper-original','original',(1,0,2.1)),('paper-purple','purple-clear',(1,0,2.1)),('mates-original','original',(1,-1,.9)),('mates-purple','purple-clear',(1,-1,.9)),('bus-original','original',(.3,0,-1)),('bus-purple','purple-clear',(.3,0,-1)),('components-back','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('output-'):
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((-.024,0,.0095)),direction)
        elif view.startswith('paper-'):
            camera_data.ortho_scale=.041
            point_camera(camera,Vector((.027,-.0052,.006)),direction)
        elif view.startswith('mates-'):
            camera_data.ortho_scale=.040
            point_camera(camera,Vector((.036,0,.0048)),direction)
        elif view.startswith('bus-'):
            camera_data.ortho_scale=.049
            point_camera(camera,Vector((.019,0,.008)),direction)
        elif view=='components-back':
            camera_data.ortho_scale=.060
            point_camera(camera,Vector((0,0,.008)),direction)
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
