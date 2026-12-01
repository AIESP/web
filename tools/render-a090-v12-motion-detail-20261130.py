#!/usr/bin/env python3
"""Whole actual Atomic scene review and actual viewerfocus camera, no hidden parts."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('ports-b-original','original',(1,0,.05)),('ports-c-original','original',(-1,0,.05)),('ports-b-purple','purple-clear',(1,0,.05)),('nine-pin-detail','original',(.25,-1,.65)),('battery-end-detail','original',(0,1,.1)),('viewer-unknown-expanded','viewer-focus',(0,0,1)),('tray-window-expanded-detail','expanded',(-1,.1,.65))]\n\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('ports-'):
            camera_data.ortho_scale=.066
            point_camera(camera,Vector((0,.010,-.004)),direction)
        elif view=='nine-pin-detail':
            camera_data.ortho_scale=.031
            point_camera(camera,Vector((0,-.026,-.001)),direction)
        elif view=='battery-end-detail':
            camera_data.ortho_scale=.029
            point_camera(camera,Vector((0,.028,0)),direction)
        elif view=='tray-window-expanded-detail':
            camera_data.ortho_scale=.053
            point_camera(camera,Vector((0,.0095,-.008)),direction)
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
