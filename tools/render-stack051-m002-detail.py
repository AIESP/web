#!/usr/bin/env python3
"""Whole actual scene; close views and actual viewer focus, no hidden meshes."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text()
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('upper-header-detail','original',(.6,-.4,1)),('rear-header-detail','original',(.1,0,-1)),('white-lead-detail','original',(-.3,-.3,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view=='upper-header-detail':
            camera_data.ortho_scale=.045
            point_camera(camera,Vector((.0197,0,.0035)),direction)
        elif view=='rear-header-detail':
            camera_data.ortho_scale=.044
            point_camera(camera,Vector((.01987,0,-.003)),direction)
        elif view=='white-lead-detail':
            camera_data.ortho_scale=.019
            point_camera(camera,Vector((-.0183,-.0166,-.004)),direction)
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
