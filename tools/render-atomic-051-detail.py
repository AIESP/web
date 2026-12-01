#!/usr/bin/env python3
"""Whole actual Atomic scene review and actual viewerfocus camera, no hidden parts."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('ports-original','original',(0,1,.08)),('ports-purple','purple-clear',(0,1,.08)),('nine-pin-detail','original',(.25,-1,.55)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n    if data['id'].endswith('a114'): views += [('included-mate-detail','original',(-.6,-1,.8))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('ports-'):
            camera_data.ortho_scale=.029
            point_camera(camera,Vector((0,.024,.001)),direction)
        elif view=='nine-pin-detail':
            camera_data.ortho_scale=.032
            point_camera(camera,Vector((0,-.015,.0015)),direction)
        elif view=='included-mate-detail':
            camera_data.ortho_scale=.030
            point_camera(camera,Vector((.032,.022,-.0015)),direction)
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
